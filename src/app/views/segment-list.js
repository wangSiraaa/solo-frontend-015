/** 分段列表页：选课之后进入指定分段的入口。 */
import { h } from '../dom.js';
import { metrics, mark } from '../metrics.js';

export function renderSegmentList({ courseData, manifest, progress, navigate }) {
  const { course } = courseData;
  const doneCount = course.segments.filter((s) => progress[s.id]?.done).length;

  const rows = course.segments.map((seg) => {
    const done = !!progress[seg.id]?.done;
    return h('div', {
      class: 'seg-row' + (done ? ' done' : ''),
      dataset: { segmentId: seg.id, role: 'segment-row' },
    }, [
      h('div', { class: 'seg-num' }, done ? '✓' : String(seg.index)),
      h('div', {}, [
        h('h3', {}, `${seg.code} · ${seg.title}`),
        h('div', { class: 'meta' }, [
          h('span', {}, `视频 ${seg.durationSec.toFixed(1)}s`),
          h('span', {}, ' · 字幕'),
          h('span', {}, ` · ${seg.prompts.length} 条文字提示`),
          h('span', {}, ' · 练习图'),
          h('span', { class: 'file-meta', style: { marginLeft: '0.6rem' } }, seg.video),
        ]),
      ]),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: '0.4rem', alignItems: 'flex-end' } }, [
        h('span', { class: 'status ' + (done ? 'done' : 'todo'), 'data-role': 'seg-status' }, done ? '已完成' : '未学习'),
        h('button', {
          class: 'primary',
          'data-role': 'enter-segment',
          dataset: { segmentId: seg.id },
          onclick: () => navigate(`#/course/${course.courseId}/segment/${seg.id}`),
        }, done ? '再次学习' : '进入分段'),
      ]),
    ]);
  });

  const page = h('div', { dataset: { view: 'segment-list' } }, [
    h('nav', { class: 'crumbs' }, [
      h('a', { href: '#/', onclick: (e) => { e.preventDefault(); navigate('#/'); } }, '选课'),
      h('span', {}, ' / '),
      h('span', {}, course.title),
    ]),
    h('section', { class: 'card' }, [
      h('h2', {}, [
        `${course.series} · ${course.title}`,
        h('span', { class: 'hint' }, `已完成 ${doneCount}/${course.segments.length} 个分段`),
      ]),
      h('p', { class: 'lock-note' }, '按顺序观看分段视频、阅读文字提示、对照练习图练习；也可以直接进入任意指定分段。'),
    ]),
    h('div', { class: 'seg-list', 'data-role': 'segment-list' }, rows),
  ]);

  metrics.segmentListReadyAt = performance.now();
  mark('slc:segment-list-ready');
  return page;
}
