/** 运行时性能与可核对指标（供自动化验证读取，不依赖任何外部服务）。 */

export const metrics = {
  bootAt: performance.now(),
  catalogReadyAt: null,
  segmentListReadyAt: null,
  firstCanPlayAt: null,
  firstPlayingAt: null,
  firstSegmentId: null,
  scriptBytes: 0,
  resourceTimings: [],
};

export function mark(name) {
  try {
    performance.mark(name);
  } catch {
    /* 某些环境不支持 mark 时忽略 */
  }
}

export function recordScriptBytes() {
  // 统计从本站读来的脚本正文传输量（Resource Timing，transferSize 含响应头时取 decodedBodySize 兜底）
  const entries = performance.getEntriesByType('resource').filter((e) => e.initiatorType === 'script');
  let bytes = 0;
  for (const e of entries) {
    bytes += e.decodedBodySize || e.transferSize || 0;
    metrics.resourceTimings.push({
      name: e.name,
      initiatorType: e.initiatorType,
      transferSize: e.transferSize,
      encodedBodySize: e.encodedBodySize,
      decodedBodySize: e.decodedBodySize,
      durationMs: Math.round(e.duration * 100) / 100,
    });
  }
  metrics.scriptBytes = bytes;
  return bytes;
}

/** 页面向验证脚本暴露的全局句柄。 */
export function exposeRuntime(state) {
  window.__SLC__ = {
    ...(window.__SLC__ || {}),
    metrics,
    get state() {
      return state;
    },
    incidents: state.incidents,
  };
}
