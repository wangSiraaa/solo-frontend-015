/**
 * 播放失败记录生成器。
 *
 * 运行时只负责产出“真实的失败记录”（含浏览器原生错误、真实堆栈、
 * 课件标识与媒体地址）。堆栈到原工程源码位置的映射在【内部排障工具】
 * 中用不随包发布的 source map 完成，公开产物里不含任何映射材料。
 */

const STORAGE_KEY = 'slc.playback-incidents.v1';
const MAX_KEEP = 20;

export function loadStoredIncidents() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function persistIncidents(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_KEEP)));
  } catch {
    /* 隐私模式或配额不足时仅保留内存记录 */
  }
}

function stackNow() {
  // 捕获错误处理处的真实堆栈；打包后帧位置指向带 hash 的脚本，
  // 由内部 diagnose 工具配合 source map 还原到 src/ 原工程。
  const err = new Error('slc-playback-failure');
  return err.stack || '';
}

/**
 * 构造并登记一条播放失败记录。
 * @param {object} ctx { manifest, course, segment, videoEl, probe, lifecycle }
 */
export function capturePlaybackFailure(ctx) {
  const { manifest, segment, videoEl, probe = null, lifecycle = [] } = ctx;
  const mediaError = videoEl?.error || null;
  const record = {
    recordSchema: 'slc-incident/1',
    recordId: `inc-${new Date().toISOString().replace(/[-:.;Z]/g, '').slice(0, 14)}-${Math.random().toString(16).slice(2, 8)}`,
    kind: 'segment-playback-failure',
    capturedAt: new Date().toISOString(),
    // 课件标识（维护人员据此选择排障材料）
    courseware: {
      coursewareId: manifest?.coursewareId ?? null,
      version: manifest?.version ?? null,
      buildId: manifest?.buildId ?? null,
      packageDigest: manifest?.packageDigest ?? null,
      jsFile: manifest?.app?.script ?? null,
    },
    courseId: ctx.course?.courseId ?? null,
    segment: {
      segmentId: segment?.id ?? null,
      index: segment?.index ?? null,
      title: segment?.title ?? null,
      mediaPath: segment?.video ?? null,
    },
    mediaUrl: videoEl?.currentSrc || videoEl?.src || null,
    httpProbe: probe,
    mediaError: mediaError
      ? {
          code: mediaError.code,
          name: ['', 'MEDIA_ERR_ABORTED', 'MEDIA_ERR_NETWORK', 'MEDIA_ERR_DECODE', 'MEDIA_ERR_SRC_NOT_SUPPORTED'][mediaError.code] || 'MEDIA_ERR_UNKNOWN',
          message: mediaError.message || null,
        }
      : null,
    href: location.href,
    userAgent: navigator.userAgent,
    language: navigator.language,
    lifecycle: lifecycle.slice(-12),
    stack: stackNow(),
    buildStamp: {
      buildId: typeof __SL_BUILD_ID__ !== 'undefined' ? __SL_BUILD_ID__ : 'dev',
      coursewareId: typeof __SL_COURSEWARE_ID__ !== 'undefined' ? __SL_COURSEWARE_ID__ : 'dev',
      version: typeof __SL_VERSION__ !== 'undefined' ? __SL_VERSION__ : 'dev',
    },
  };

  const list = loadStoredIncidents();
  list.unshift(record);
  persistIncidents(list);
  if (Array.isArray(window.__SLC__?.incidents)) {
    window.__SLC__.incidents.unshift(record);
  }
  return record;
}

/** 对媒体地址做一次探测，拿到真实 HTTP 状态（404/200/206 等）。 */
export async function probeMedia(url) {
  const started = performance.now();
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return { ok: res.ok, status: res.status, statusText: res.statusText, ms: Math.round(performance.now() - started) };
  } catch (err) {
    return { ok: false, status: null, error: String(err && err.message ? err.message : err), ms: Math.round(performance.now() - started) };
  }
}
