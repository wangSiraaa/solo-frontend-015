/**
 * 三段虚构课件（仅用于 Chrome 核对与排障换包测试的夹具）。
 * 它们【不会】进入公开 site/，也不会发布为教学包；
 * 只存在于 fixtures/fictional/ 与 internal/diagnostics/ 中。
 */
export const FABLES = [
  {
    dir: 'fable-a',
    coursewareId: 'fable-sign-alpha',
    version: '0.1.0',
    releaseTag: 'fable-a',
    theme: 'fable',
    title: '虚构课件 A · 社区菜单手语',
    summary: '用于核对播放器通用性与排障换包的虚构课件 A。',
    badge: 'FABLE-A',
    mediaSpec: {
      kind: 'intro', bg: '#0f766e', panel: '#115e59', accent: '#5eead4', text: '#ffffff',
      badge: 'FABLE-A · 0.1', badgeExtra: '', title: '菜单手语', frames: 16, fps: 10,
    },
    cues: [
      { start: 0.1, end: 0.9, text: '虚构课件 A：点菜时的手语' },
      { start: 0.95, end: 1.55, text: '这是一段仅用于测试的合成画面与字幕' },
    ],
    prompts: ['虚构提示 A1：请确认这是 FABLE-A 课件', '虚构提示 A2：核对画面角标为 FABLE-A · 0.1'],
    practice: {
      title: '虚构练习图 A',
      caption: '虚构课件 A 的练习图，配色为青绿色。',
      draw: { kind: 'hand-open', bg: '#f0fdfa', band: '#0f766e', accent: '#0f766e', diagram: '#0f766e' },
      steps: ['辨认 A', '手型练习', '对照图', '重复'],
    },
  },
  {
    dir: 'fable-b',
    coursewareId: 'fable-sign-beta',
    version: '0.2.0',
    releaseTag: 'fable-b',
    theme: 'fable',
    title: '虚构课件 B · 路口通行手势',
    summary: '用于核对播放器通用性与排障换包的虚构课件 B。',
    badge: 'FABLE-B',
    mediaSpec: {
      kind: 'wave', waveStyle: 'forward', bg: '#b45309', panel: '#92400e', accent: '#fde68a', text: '#ffffff',
      badge: 'FABLE-B · 0.2', badgeExtra: '', title: '路口通行', frames: 18, fps: 10,
    },
    cues: [
      { start: 0.1, end: 1.0, text: '虚构课件 B：路口通行手势' },
      { start: 1.05, end: 1.75, text: '画面为琥珀色，角标 FABLE-B · 0.2' },
    ],
    prompts: ['虚构提示 B1：请确认这是 FABLE-B 课件', '虚构提示 B2：观察摆动轨迹与 A 不同'],
    practice: {
      title: '虚构练习图 B',
      caption: '虚构课件 B 的练习图，配色为琥珀色。',
      draw: { kind: 'wave', waveStyle: 'forward', bg: '#fffbeb', band: '#b45309', accent: '#b45309', diagram: '#b45309' },
      steps: ['辨认 B', '抬手', '摆动', '对照'],
    },
  },
  {
    dir: 'fable-c',
    coursewareId: 'fable-sign-gamma',
    version: '0.3.0',
    releaseTag: 'fable-c',
    theme: 'fable',
    title: '虚构课件 C · 天气表达',
    summary: '用于核对播放器通用性与排障换包的虚构课件 C。',
    badge: 'FABLE-C',
    mediaSpec: {
      kind: 'thanks', bg: '#4c1d95', panel: '#3b0764', accent: '#d8b4fe', text: '#ffffff',
      badge: 'FABLE-C · 0.3', badgeExtra: '', title: '天气表达', frames: 18, fps: 10,
    },
    cues: [
      { start: 0.1, end: 1.0, text: '虚构课件 C：晴天与下雨的手语' },
      { start: 1.05, end: 1.75, text: '画面为紫色，角标 FABLE-C · 0.3' },
    ],
    prompts: ['虚构提示 C1：请确认这是 FABLE-C 课件', '虚构提示 C2：这是第三个别包排障材料来源'],
    practice: {
      title: '虚构练习图 C',
      caption: '虚构课件 C 的练习图，配色为紫色。',
      draw: { kind: 'thanks', bg: '#f5f3ff', band: '#4c1d95', accent: '#4c1d95', diagram: '#4c1d95' },
      steps: ['辨认 C', '晴天', '下雨', '连贯'],
    },
  },
];
