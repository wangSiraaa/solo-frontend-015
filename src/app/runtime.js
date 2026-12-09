/** 全局运行时句柄（验证脚本通过 window.__SLC__ 读取真实运行状态）。 */
import { metrics } from './metrics.js';

export const runtime = {
  metrics,
  incidents: [],
  manifest: null,
  course: null,
  currentLesson: null,
};

if (typeof window !== 'undefined') {
  window.__SLC__ = runtime;
}
