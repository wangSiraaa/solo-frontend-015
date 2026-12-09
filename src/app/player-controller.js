/**
 * 分段视频控制器：加载 MP4 + 解析 WebVTT 字幕并自渲染可见字幕，
 * 计算画面指纹供教师核对“实际画面”，捕获真实播放失败并生成记录。
 */
import { h, pkgUrl, shortHash } from './dom.js';
import { capturePlaybackFailure, probeMedia } from './report.js';
import { metrics, mark } from './metrics.js';

function parseVtt(text) {
  const cues = [];
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const toSec = (ts) => {
    const m = ts.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/);
    if (!m) return 0;
    const h = Number(m[1] || 0);
    const min = Number(m[2]);
    const s = Number(m[3]);
    const ms = Number((m[4] || '0').padEnd(3, '0'));
    return h * 3600 + min * 60 + s + ms / 1000;
  };
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() && !l.startsWith('WEBVTT') && !l.startsWith('NOTE'));
    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;
    const [startRaw, endRaw] = lines[timingIdx].split('-->');
    const textLines = lines.slice(timingIdx + 1);
    cues.push({ start: toSec(startRaw), end: toSec(endRaw.trim().split(/\s+/)[0]), text: textLines.join('\n') });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/** 从当前视频帧计算稳定的画面指纹（降采样灰度 + 主色），用于跨包核对画面。 */
function computeFrameFingerprint(video) {
  try {
    const w = 48;
    const hgt = 36;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hgt;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, w, hgt);
    const data = ctx.getImageData(0, 0, w, hgt).data;
    let hash = 2166136261;
    let r = 0; let g = 0; let b = 0; let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const gray = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) | 0;
      hash ^= gray;
      hash = Math.imul(hash, 16777619) >>> 0;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
    }
    const avg = [r / n | 0, g / n | 0, b / n | 0];
    return { fp: shortHash(String(hash).padStart(10, '0'), 8), avgColor: `#${avg.map((v) => v.toString(16).padStart(2, '0')).join('')}` };
  } catch {
    return { fp: 'unavailable', avgColor: null };
  }
}

export class SegmentPlayer {
  /**
   * @param {object} opts { mount, manifest, course, segment, onCue, onFrame, onError, onEnded }
   */
  constructor(opts) {
    this.opts = opts;
    this.segment = opts.segment;
    this.manifest = opts.manifest;
    this.cues = [];
    this.activeCue = null;
    this.lifecycle = [];
    this.incident = null;
    this.fpTimer = null;
    this._fpLastMs = 0;
    this._build();
  }

  log(event, extra = {}) {
    const entry = { t: Math.round(performance.now() - metrics.bootAt), event, ...extra };
    this.lifecycle.push(entry);
  }

  _build() {
    const { mount } = this.opts;
    this.shell = h('div', { class: 'video-shell', dataset: { role: 'video-shell' } });
    this.video = h('video', {
      controls: true,
      playsinline: true,
      preload: 'metadata',
      'data-role': 'segment-video',
      'aria-label': `${this.segment.title} 分段视频`,
    });
    this.caption = h('div', { class: 'caption-overlay', 'data-role': 'caption-overlay' }, [
      h('span', { class: 'cue', 'data-role': 'caption-line' }),
    ]);
    this.shell.append(this.video, this.caption);

    this.errorBox = h('div', { class: 'video-error', hidden: true, 'data-role': 'video-error' });
    this.toolbar = h('div', { class: 'video-toolbar' }, [
      h('span', { class: 'file-meta', 'data-role': 'video-file' }, this.segment.video),
      h('span', { class: 'fp-row' }, [
        h('span', {}, '画面指纹 '),
        h('span', { class: 'fp-value', 'data-role': 'frame-fingerprint' }, '——'),
        h('span', { class: 'id-swatch', 'data-role': 'frame-swatch', style: { background: 'transparent' } }),
      ]),
    ]);

    mount.append(this.shell, this.errorBox, this.toolbar);
    this._bindEvents();
    this._load();
  }

  _bindEvents() {
    const v = this.video;
    const on = (name, fn) => v.addEventListener(name, (...args) => { this.log(name); fn(...args); });

    on('loadstart', () => this.errorBox.hidden = true);
    on('loadedmetadata', () => {
      this.log('loadedmetadata', { duration: v.duration });
    });
    on('canplay', () => {
      if (metrics.firstCanPlayAt == null) {
        metrics.firstCanPlayAt = performance.now();
        metrics.firstSegmentId = this.segment.id;
        mark('slc:first-canplay');
      }
      this.opts.onCanPlay?.(this);
      this._updateFrameFingerprint();
    });
    on('loadeddata', () => this._updateFrameFingerprint());
    on('playing', () => {
      if (metrics.firstPlayingAt == null) {
        metrics.firstPlayingAt = performance.now();
        metrics.firstSegmentId = this.segment.id;
        mark('slc:first-playing');
      }
      this.opts.onPlaying?.(this);
      this._updateFrameFingerprint();
    });
    on('timeupdate', () => {
      this._syncCue();
      // 播放过程中节流刷新画面指纹：canplay 时刻首帧可能尚未上屏，
      // 以实际播放帧为准，保证教师核对卡上的指纹对应当前画面。
      const now = performance.now();
      if (now - this._fpLastMs > 600) {
        this._fpLastMs = now;
        this._updateFrameFingerprint();
      }
    });
    on('seeked', () => { this._fpLastMs = performance.now(); this._updateFrameFingerprint(); });
    on('ended', () => {
      this.log('ended');
      this._setCaption('');
      this._updateFrameFingerprint(); // 定格在最后一帧
      this.opts.onEnded?.(this);
    });
    on('error', async () => {
      const probe = await probeMedia(pkgUrl(this.segment.video));
      this.incident = capturePlaybackFailure({
        manifest: this.manifest,
        course: this.opts.course,
        segment: this.segment,
        videoEl: v,
        probe,
        lifecycle: this.lifecycle,
      });
      this._showError();
      this.opts.onError?.(this.incident, this);
    });
  }

  async _load() {
    const url = pkgUrl(this.segment.video);
    this.log('set-src', { url });
    this.video.src = url;
    this.video.load();
    try {
      const res = await fetch(pkgUrl(this.segment.subtitles), { cache: 'no-cache' });
      if (res.ok) {
        const text = await res.text();
        this.cues = parseVtt(text);
        this.log('vtt-loaded', { cues: this.cues.length });
      } else {
        this.log('vtt-failed', { status: res.status });
      }
    } catch (err) {
      this.log('vtt-error', { error: String(err) });
    }
  }

  _setCaption(text) {
    const line = this.caption.querySelector('[data-role="caption-line"]');
    line.textContent = text || '';
    this.opts.onCue?.(text, this.activeCue);
  }

  _syncCue() {
    const t = this.video.currentTime;
    const cue = this.cues.find((c) => t >= c.start && t <= c.end) || null;
    if (cue !== this.activeCue) {
      this.activeCue = cue;
      this._setCaption(cue ? cue.text : '');
    }
  }

  _updateFrameFingerprint() {
    if (this.video.readyState < 2) return;
    const { fp, avgColor } = computeFrameFingerprint(this.video);
    const el = this.toolbar.querySelector('[data-role="frame-fingerprint"]');
    const sw = this.toolbar.querySelector('[data-role="frame-swatch"]');
    if (el) el.textContent = fp;
    if (sw && avgColor) sw.style.background = avgColor;
    this.opts.onFrame?.( { fp, avgColor }, this);
  }

  _showError() {
    const rec = this.incident;
    this.errorBox.hidden = false;
    this.errorBox.innerHTML = '';
    this.errorBox.append(
      h('strong', {}, `分段播放失败：${this.segment.id}「${this.segment.title}」`),
      h('div', {}, [
        h('span', {}, '媒体文件：'), h('code', {}, this.segment.video),
      ]),
      h('div', {}, [
        h('span', {}, '浏览器错误：'),
        h('code', {}, rec.mediaError ? `${rec.mediaError.code} ${rec.mediaError.name}` : 'unknown'),
        h('span', {}, rec.httpProbe ? `；探测 HTTP ${rec.httpProbe.status ?? '请求失败'}` : ''),
      ]),
      h('div', {}, [
        h('span', {}, '失败记录编号：'), h('code', { 'data-role': 'incident-id' }, rec.recordId),
      ]),
      h('div', { class: 'lock-note', style: { marginTop: '0.3rem' } },
        '请把该记录与页面顶部的课件标识交给维护人员；记录已保存在本浏览器会话中。'),
    );
  }

  /** 供自动化/用户点击播放；返回是否成功进入播放。 */
  async play() {
    try {
      await this.video.play();
      return true;
    } catch (err) {
      this.log('play-rejected', { error: String(err && err.name || err) });
      return false;
    }
  }

  destroy() {
    if (this.fpTimer) clearInterval(this.fpTimer);
    this.video.pause();
    this.video.removeAttribute('src');
    this.shell.remove();
    this.errorBox.remove();
    this.toolbar.remove();
  }
}
