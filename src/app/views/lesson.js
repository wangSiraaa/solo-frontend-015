/**
 * 分段学习页：严格按 视频 → 文字提示 → 练习图 的顺序推进，
 * 右侧常驻课件身份核对卡与分段导航。
 */
import { h, pkgUrl, shortHash } from '../dom.js';
import { SegmentPlayer } from '../player-controller.js';
import { createIdentityCard } from './identity-card.js';
import { runtime } from '../runtime.js';

function imageFingerprint(img) {
  try {
    const w = 48;
    const hgt = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hgt;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, hgt);
    const data = ctx.getImageData(0, 0, w, hgt).data;
    let hash = 2166136261;
    for (let i = 0; i < data.length; i += 4) {
      const gray = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) | 0;
      hash ^= gray;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return shortHash(String(hash).padStart(10, '0'), 8);
  } catch {
    return 'unavailable';
  }
}

export function renderLesson({ courseData, manifest, segmentId, progress, saveProgress, navigate }) {
  const { course } = courseData;
  const segIndex = course.segments.findIndex((s) => s.id === segmentId);
  if (segIndex === -1) {
    return h('div', { class: 'card' }, [
      h('h2', {}, `未找到分段：${segmentId}`),
      h('p', {}, '该分段不属于当前课件，请返回分段列表重新进入。'),
      h('button', { class: 'primary', onclick: () => navigate(`#/course/${course.courseId}`) }, '返回分段列表'),
    ]);
  }
  const segment = course.segments[segIndex];
  const nextSeg = course.segments[segIndex + 1] || null;

  const identity = createIdentityCard({ manifest, segment });

  // ---- 阶段状态 ----
  let videoWatched = false;
  const acked = new Set();
  let practiceUnlocked = false;
  let practiceFp = null;
  let finished = false;
  let player = null;

  // ---- 分段导航（右栏） ----
  const rail = h('div', { class: 'card' }, [
    h('h2', {}, '本课文分段'),
    h('div', { class: 'seg-list', style: { gap: '0.5rem' } }, course.segments.map((s) => {
      const active = s.id === segment.id;
      const done = !!progress[s.id]?.done;
      return h('a', {
        href: `#/course/${course.courseId}/segment/${s.id}`,
        class: 'seg-row' + (active ? ' done' : '') + (done ? '' : ''),
        style: { gridTemplateColumns: '40px 1fr', padding: '0.55rem 0.8rem', boxShadow: active ? '0 0 0 2px var(--brand)' : undefined },
        dataset: { railSegment: s.id, role: 'rail-segment' },
        onclick: (e) => { e.preventDefault(); navigate(`#/course/${course.courseId}/segment/${s.id}`); },
      }, [
        h('div', { class: 'seg-num', style: { width: '34px', height: '34px', fontSize: '0.95rem' } }, done ? '✓' : String(s.index)),
        h('div', {}, [
          h('h3', { style: { fontSize: '0.95rem', margin: 0 } }, `${s.code} ${s.title}`),
          h('div', { class: 'meta' }, active ? '正在学习' : (done ? '已完成' : '未学习')),
        ]),
      ]);
    })),
  ]);

  // ---- 第 2 步：文字提示 ----
  const ackCount = h('span', { class: 'ack-count', 'data-role': 'ack-count' }, `已确认 0/${segment.prompts.length} 条`);
  const promptItems = segment.prompts.map((text, i) => {
    const li = h('li', { dataset: { promptIndex: String(i), role: 'prompt-item' } }, [
      h('span', { class: 'tick' }, '✓'),
      h('span', {}, text),
    ]);
    li.addEventListener('click', () => {
      if (acked.has(i)) { acked.delete(i); li.classList.remove('ack'); }
      else { acked.add(i); li.classList.add('ack'); }
      updatePromptState();
    });
    return li;
  });
  const promptList = h('ul', { class: 'prompt-list', 'data-role': 'prompt-list' }, promptItems);

  const unlockPracticeBtn = h('button', {
    class: 'primary',
    'data-role': 'unlock-practice',
    disabled: true,
    onclick: () => {
      practiceUnlocked = true;
      practiceCard.classList.remove('locked');
      practiceCard.querySelector('.lock-note').textContent = '请对照练习图反复练习，完成后进入下一分段。';
      const img = practiceImg;
      img.hidden = false;
      if (!img.src) img.src = pkgUrl(segment.practiceImage);
      practiceImgCard.hidden = false;
      updateFinishState();
      practiceCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
  }, '确认提示，查看练习图');

  const ackAllBtn = h('button', {
    ghost: true,
    'data-role': 'ack-all',
    onclick: () => {
      segment.prompts.forEach((_, i) => { acked.add(i); promptItems[i].classList.add('ack'); });
      updatePromptState();
    },
  }, '全部标记已读');

  const promptCard = h('section', { class: 'card locked', 'data-role': 'prompt-card' }, [
    h('h2', {}, [h('span', { class: 'step-no' }, '2'), '文字提示']),
    h('p', { class: 'lock-note', 'data-role': 'prompt-lock-note' }, '请先完整观看本段视频，再阅读动作提示。'),
    promptList,
    h('div', { class: 'prompt-actions' }, [ackAllBtn, unlockPracticeBtn, ackCount]),
  ]);

  function updatePromptState() {
    ackCount.textContent = `已确认 ${acked.size}/${segment.prompts.length} 条`;
    unlockPracticeBtn.disabled = acked.size !== segment.prompts.length || !videoWatched;
  }

  // ---- 第 3 步：练习图 ----
  const practiceImg = h('img', {
    'data-role': 'practice-img',
    alt: `${segment.title}练习图：${segment.practiceCaption}`,
    hidden: true,
  });
  const practiceImgCard = h('div', { class: 'practice-figure', 'data-role': 'practice-figure', hidden: true }, [
    practiceImg,
    h('div', { class: 'practice-caption' }, [h('strong', {}, `${segment.practiceTitle || segment.title + ' 练习图'}：`), segment.practiceCaption]),
  ]);
  practiceImg.addEventListener('load', () => {
    practiceFp = imageFingerprint(practiceImg);
    identity.setPracticeFp(practiceFp);
    updateFinishState();
  });

  const finishBtn = h('button', {
    class: 'primary',
    'data-role': 'finish-segment',
    disabled: true,
    onclick: () => completeSegment(),
  }, nextSeg ? `完成本段，进入 ${nextSeg.code}「${nextSeg.title}」` : '完成本课，查看总结');

  const practiceCard = h('section', { class: 'card locked', 'data-role': 'practice-card' }, [
    h('h2', {}, [h('span', { class: 'step-no' }, '3'), '练习图']),
    h('p', { class: 'lock-note' }, '阅读并确认全部文字提示后解锁练习图。'),
    practiceImgCard,
    h('div', { class: 'prompt-actions' }, [
      finishBtn,
      h('span', { class: 'ack-count', 'data-role': 'practice-hint' }, '练习图加载后可完成本段'),
    ]),
  ]);

  function updateFinishState() {
    const imgOk = practiceImg.complete && practiceImg.naturalWidth > 0;
    finishBtn.disabled = !(practiceUnlocked && imgOk);
    const hint = practiceCard.querySelector('[data-role="practice-hint"]');
    if (hint) hint.textContent = imgOk ? '练习图已就绪，可完成本段' : '练习图加载中…';
  }

  function markVideoWatched() {
    if (videoWatched) return;
    videoWatched = true;
    promptCard.classList.remove('locked');
    promptCard.querySelector('[data-role="prompt-lock-note"]').textContent = '请逐条阅读动作提示（点击条目可标记确认）。';
    updatePromptState();
  }

  // 视频下方的顺序推进辅助按钮
  const watchDoneBtn = h('button', {
    class: 'ghost',
    'data-role': 'mark-video-watched',
    onclick: () => { markVideoWatched(); },
  }, '我已看完视频，查看文字提示');

  const videoCard = h('section', { class: 'card', 'data-role': 'video-card' }, [
    h('h2', {}, [h('span', { class: 'step-no' }, '1'), `分段视频 · ${segment.code} ${segment.title}`]),
    h('div', { 'data-role': 'player-mount' }),
    h('div', { class: 'wizard-nav' }, [
      h('span', { class: 'file-meta' }, `同名文件：${segment.video}（不同课件版本内容可能不同，请核对右侧身份卡）`),
      watchDoneBtn,
    ]),
  ]);

  // ---- 完成面板 ----
  const completePanel = h('section', { class: 'card complete-panel', 'data-role': 'complete-panel', hidden: true }, [
    h('div', { class: 'big' }, '🎉'),
    h('h2', {}, '本课四个分段已全部完成'),
    h('p', {}, `你已顺序学习《${course.title}》的视频、文字提示与练习图。可返回分段列表复习任意分段，或换一台无网络设备使用本课件包。`),
    h('div', { class: 'complete-actions' }, [
      h('button', { class: 'primary', 'data-role': 'back-to-list', onclick: () => navigate(`#/course/${course.courseId}`) }, '返回分段列表'),
      h('button', { class: 'ghost', onclick: () => navigate('#/') }, '返回选课'),
    ]),
  ]);

  function completeSegment() {
    finished = true;
    progress[segment.id] = { done: true, finishedAt: new Date().toISOString(), version: manifest.version };
    saveProgress(progress);
    runtime.currentLesson?.onSegmentDone?.(segment);
    if (nextSeg) {
      navigate(`#/course/${course.courseId}/segment/${nextSeg.id}`);
    } else {
      // 最后一段：展示完成总结（所有分段均已在本次/历史进度中完成）
      completePanel.hidden = false;
      lessonGrid.hidden = true;
      completePanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  const lessonGrid = h('div', { class: 'lesson-layout', 'data-role': 'lesson-grid' }, [
    h('div', {}, [videoCard, promptCard, practiceCard]),
    h('div', {}, [identity.el, rail]),
  ]);

  const page = h('div', { dataset: { view: 'lesson', segmentId: segment.id } }, [
    h('nav', { class: 'crumbs' }, [
      h('a', { href: '#/', onclick: (e) => { e.preventDefault(); navigate('#/'); } }, '选课'),
      h('span', {}, ' / '),
      h('a', { href: `#/course/${course.courseId}`, onclick: (e) => { e.preventDefault(); navigate(`#/course/${course.courseId}`); } }, '分段列表'),
      h('span', {}, ' / '),
      h('span', { 'data-role': 'crumb-segment' }, `${segment.code} ${segment.title}`),
    ]),
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '0.8rem', flexWrap: 'wrap', marginBottom: '0.2rem' } }, [
      h('h1', { style: { margin: '0 0 0.6rem', fontSize: '1.5rem' }, 'data-role': 'lesson-title' }, `${segment.code} · ${segment.title}`),
      h('span', { class: 'slc-pkg-badge ' + (manifest.theme ? 'is-' + manifest.theme : ''), 'data-role': 'lesson-pkg-badge' },
        `${manifest.coursewareId}@${manifest.version}`),
    ]),
    lessonGrid,
    completePanel,
  ]);

  // ---- 挂载播放器并接线 ----
  const mount = videoCard.querySelector('[data-role="player-mount"]');
  player = new SegmentPlayer({
    mount,
    manifest,
    course,
    segment,
    onCue: (text) => identity.setCaption(text),
    onFrame: (fp) => identity.setFrame(fp),
    onEnded: () => markVideoWatched(),
    onError: () => { /* 记录已由控制器生成并暴露到 runtime.incidents */ },
  });

  runtime.currentLesson = {
    segmentId: segment.id,
    snapshot() {
      const cueEl = identity.el.querySelector('[data-role="id-caption"]');
      const fpEl = identity.el.querySelector('[data-role="id-frame-fp"]');
      return {
        coursewareId: manifest.coursewareId,
        version: manifest.version,
        buildId: manifest.buildId,
        packageDigest: manifest.packageDigest,
        script: manifest.app?.script,
        segmentId: segment.id,
        videoFile: segment.video,
        caption: cueEl ? cueEl.textContent : null,
        frameFp: fpEl ? fpEl.textContent : null,
        practiceFile: segment.practiceImage,
        practiceFp,
        videoCurrentTime: player?.video?.currentTime ?? null,
        videoPaused: player?.video?.paused ?? null,
        videoReadyState: player?.video?.readyState ?? null,
        incidentCount: runtime.incidents.length,
      };
    },
    async playFirst() {
      return player ? player.play() : false;
    },
  };

  return {
    el: page,
    destroy() {
      player?.destroy();
      if (runtime.currentLesson && runtime.currentLesson.segmentId === segment.id) runtime.currentLesson = null;
    },
  };
}
