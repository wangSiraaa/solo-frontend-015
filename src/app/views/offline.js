/** 离线包下载页：公开网站只提供本节课的两个发布包与更新通道信息。 */
import { h, pkgUrl } from '../dom.js';
import { runtime } from '../runtime.js';

export async function renderOffline({ navigate }) {
  const host = h('div', { dataset: { view: 'offline' } }, [
    h('nav', { class: 'crumbs' }, [
      h('a', { href: '#/', onclick: (e) => { e.preventDefault(); navigate('#/'); } }, '选课'),
      h('span', {}, ' / '),
      h('span', {}, '离线下载'),
    ]),
    h('section', { class: 'card' }, [
      h('h2', {}, '下载完整教学包，无网络也能上完这节课'),
      h('p', {}, '每个压缩包都是自包含的课件产物：网页脚本、课程数据、分段视频、字幕与练习图全部在包内。解压后在包目录启动静态服务器，用 Chrome 打开本机地址即可。'),
      h('div', { class: 'loading', 'data-role': 'offline-loading' }, [h('div', { class: 'spin' }), h('div', {}, '正在读取发布信息…')]),
    ]),
  ]);

  let info;
  try {
    const res = await fetch(pkgUrl('release-info.json'), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    info = await res.json();
  } catch (err) {
    host.querySelector('[data-role="offline-loading"]')?.replaceWith(
      h('div', { class: 'video-error' }, `发布信息读取失败：${String(err.message || err)}`),
    );
    return host;
  }

  const cards = h('div', { class: 'course-grid', 'data-role': 'release-grid' }, info.releases.map((r) => {
    const isLatest = r.version === info.latest;
    return h('article', { class: 'course-card', dataset: { releaseVersion: r.version } }, [
      h('h3', {}, `教学包 ${r.tag}`),
      h('div', { class: 'facts' }, [
        h('span', { class: 'chip' }, `版本 ${r.version}`),
        h('span', { class: 'chip', 'data-role': 'zip-bytes' }, `${(r.zipBytes / 1024).toFixed(1)} KiB`),
        isLatest ? h('span', { class: 'chip', style: { background: 'var(--ok-soft)', color: 'var(--ok)', borderColor: '#bfe3cb' } }, '最新版') : h('span', { class: 'chip' }, '旧版（仍可完整上课）'),
      ]),
      h('p', { class: 'desc' }, r.version === '1.1.0'
        ? '第 2 小节「挥手问好」动作修订版：同名视频画面角标为 S02 · V1.1，字幕与练习图同步更新。'
        : '首次公开发布版：第 2 小节为旧动作要领（画面角标 S02 · V1.0）。已下载的教师在新版下载中断时仍可使用本包完整授课。'),
      h('div', { class: 'actions' }, [
        h('a', {
          class: 'primary',
          href: pkgUrl(r.zip),
          download: `${info.coursewareId}-${r.version}.zip`,
          'data-role': 'download-zip',
          dataset: { zip: r.zip, version: r.version },
        }, '下载 ZIP 教学包'),
        h('span', { class: 'file-meta' }, r.zip),
      ]),
    ]);
  }));

  const guide = h('section', { class: 'card' }, [
    h('h2', {}, '教室离线使用三步'),
    h('ul', { class: 'prompt-list' }, [
      h('li', {}, [h('span', { class: 'tick' }, '1'), h('span', {}, '下载 ZIP 并解压到教师电脑（下载中断时请重新下载；未完整解压的包不能开课）。')]),
      h('li', {}, [h('span', { class: 'tick' }, '2'), h('span', {}, '在解压目录运行：python3 -m http.server 8080（或任意静态服务器）。')]),
      h('li', {}, [h('span', { class: 'tick' }, '3'), h('span', {}, '用 Chrome 打开 http://127.0.0.1:8080/ ，按 选课 → 分段 → 视频/提示/练习 顺序上完一课。')]),
    ]),
    h('p', { class: 'lock-note', style: { marginTop: '0.8rem' } },
      '提示：打开分段后，右侧「课件核对」卡会显示正在使用的课件标识、画面指纹、可见字幕与练习图指纹；同名视频在新旧两版中内容不同，可据此核对。'),
  ]);

  const loading = host.querySelector('[data-role="offline-loading"]');
  loading?.remove();
  host.append(cards, guide);
  runtime; // 保持运行时引用（未来可在此上报下载事件）
  return host;
}
