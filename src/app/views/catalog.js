/** 选课页（课程目录）。 */
import { h } from '../dom.js';
import { metrics, mark } from '../metrics.js';

export function renderCatalog({ courseData, manifest, navigate }) {
  const { course } = courseData;
  const page = h('div', { dataset: { view: 'catalog' } }, [
    h('section', { class: 'hero' }, [
      h('span', { class: 'kicker' }, `${course.series} · 第 ${course.lessonNo} 课`),
      h('h1', {}, course.title),
      h('p', {}, course.subtitle + '。' + course.summary),
      h('div', { class: 'hero-meta' }, [
        h('span', {}, `共 ${course.segments.length} 个分段`),
        h('span', {}, `约 ${course.durationMinutes} 分钟`),
        h('span', {}, `适合：${course.audience}`),
        h('span', { 'data-role': 'catalog-package' }, `课件版本 ${manifest.version}`),
      ]),
    ]),
    h('h2', { class: 'section-title' }, [
      '选择课程',
      h('span', { class: 'hint' }, '点击课程卡片进入分段列表'),
    ]),
    h('div', { class: 'course-grid', 'data-role': 'course-grid' }, [
      h('article', { class: 'course-card', 'data-role': 'course-card', dataset: { courseId: course.courseId } }, [
        h('h3', {}, `${course.series} · ${course.title}`),
        h('p', { class: 'desc' }, course.summary),
        h('div', { class: 'facts' }, course.segments.map((s) => h('span', { class: 'chip' }, `${s.code} ${s.title}`))),
        h('div', { class: 'actions' }, [
          h('button', {
            class: 'primary',
            'data-role': 'enter-course',
            onclick: () => navigate(`#/course/${course.courseId}`),
          }, '进入课程，选择分段'),
          h('button', {
            class: 'ghost',
            'data-role': 'open-offline',
            onclick: () => navigate('#/offline'),
          }, '离线包下载'),
          h('span', { class: 'chip' }, `课件 ${manifest.coursewareId}@${manifest.version}`),
        ]),
      ]),
    ]),
    h('p', { class: 'footer-note' }, '本页面为静态教学产物：视频、字幕与练习图均随课件包发布，可在无网络教室经本机地址使用。'),
  ]);

  metrics.catalogReadyAt = performance.now();
  mark('slc:catalog-ready');
  return page;
}
