/**
 * 手语公开课运行时入口（原工程源码）。
 * 构建时由 esbuild 打包压缩为单个 assets/app.<hash>.js；
 * source map 只生成到内部排障材料目录，不随公开站点/教学包发布。
 */
import { h, clear } from './dom.js';
import { loadPackageData } from './data.js';
import { renderCatalog } from './views/catalog.js';
import { renderSegmentList } from './views/segment-list.js';
import { renderLesson } from './views/lesson.js';
import { renderOffline } from './views/offline.js';
import { runtime } from './runtime.js';
import { recordScriptBytes } from './metrics.js';

const PROGRESS_KEY = (id, version) => `slc.progress.${id}@${version}`;

function loadProgress(manifest) {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY(manifest.coursewareId, manifest.version)) || '{}');
  } catch {
    return {};
  }
}
function saveProgress(manifest, progress) {
  try {
    localStorage.setItem(PROGRESS_KEY(manifest.coursewareId, manifest.version), JSON.stringify(progress));
  } catch { /* 会话存储不可用时仅内存生效 */ }
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const parts = raw.split('?')[0].split('/').filter(Boolean);
  // #/                         -> []
  // #/course/:id              -> ['course', id]
  // #/course/:id/segment/:sid -> ['course', id, 'segment', sid]
  if (parts.length === 0) return { name: 'catalog' };
  if (parts[0] === 'offline' && parts.length === 1) return { name: 'offline' };
  if (parts[0] === 'course' && parts.length === 2) return { name: 'segments', courseId: parts[1] };
  if (parts[0] === 'course' && parts[2] === 'segment' && parts.length === 4) {
    return { name: 'lesson', courseId: parts[1], segmentId: parts[3] };
  }
  return { name: 'notfound', path: raw };
}

function toast(message) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = h('div', { class: 'toast', role: 'status' });
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

async function boot() {
  const appRoot = document.getElementById('app');
  appRoot.appendChild(h('div', { class: 'loading', 'data-role': 'boot-loading' }, [
    h('div', { class: 'spin' }),
    h('div', {}, '正在打开手语公开课…'),
  ]));

  let bundle;
  try {
    bundle = await loadPackageData();
  } catch (err) {
    clear(appRoot);
    appRoot.appendChild(h('div', { class: 'card', 'data-role': 'boot-error' }, [
      h('h2', {}, '课程数据无法加载'),
      h('p', {}, String(err.message || err)),
      h('p', { class: 'lock-note' }, '若你是解包后直接双击 index.html，请改用本机静态地址打开（例如在包目录运行 python3 -m http.server）。'),
      h('button', { class: 'primary', onclick: () => location.reload() }, '重新加载'),
    ]));
    return;
  }

  const { manifest, courseData, course } = bundle;
  runtime.manifest = manifest;
  runtime.course = course;
  const progress = loadProgress(manifest);

  // 顶栏（含课件标识徽标）
  const badge = h('span', {
    class: 'slc-pkg-badge' + (manifest.theme ? ' is-' + manifest.theme : ''),
    'data-role': 'top-package-badge',
    title: `buildId=${manifest.buildId} packageDigest=${manifest.packageDigest}`,
  }, `${manifest.coursewareId} · ${manifest.version}`);
  const topbar = h('header', { class: 'slc-topbar' }, [
    h('div', { class: 'slc-topbar-inner' }, [
      h('a', { class: 'slc-brand', href: '#/', onclick: (e) => { e.preventDefault(); navigate('#/'); } }, [
        h('span', { class: 'slc-brand-mark', 'aria-hidden': 'true' }, '🤟'),
        h('span', {}, '手语公开课'),
      ]),
      h('span', { class: 'slc-topbar-spacer' }),
      badge,
    ]),
  ]);
  document.body.prepend(topbar);

  const viewHost = h('main', { class: 'slc-wrap', id: 'view-host', 'data-role': 'view-host' });
  appRoot.replaceWith(viewHost);

  const navigate = (hash) => {
    if (location.hash === hash) route();
    else location.hash = hash;
  };

  let currentView = null;
  function route() {
    currentView?.destroy?.();
    currentView = null;
    clear(viewHost);
    const route = parseHash();
    recordScriptBytes();

    const mountView = (view) => {
      currentView = view;
      viewHost.appendChild(view.el);
      window.scrollTo({ top: 0 });
      recordScriptBytes();
    };

    if (route.name === 'catalog') {
      mountView({ el: renderCatalog({ courseData, manifest, navigate }) });
    } else if (route.name === 'offline') {
      const loading = h('div', { class: 'loading' }, [h('div', { class: 'spin' }), h('div', {}, '正在打开离线下载页…')]);
      mountView({ el: loading });
      Promise.resolve(renderOffline({ navigate })).then((el) => {
        if (currentView?.el === loading) {
          clear(viewHost);
          mountView({ el });
        }
      }).catch((err) => {
        clear(viewHost);
        mountView({ el: h('div', { class: 'card' }, [h('h2', {}, '离线页打开失败'), h('p', {}, String(err?.message || err))]) });
      });
    } else if (route.name === 'segments') {
      if (route.courseId !== course.courseId) {
        mountView({ el: renderCatalog({ courseData, manifest, navigate }) });
      } else {
        mountView({ el: renderSegmentList({ courseData, manifest, progress, navigate }) });
      }
    } else if (route.name === 'lesson') {
      if (route.courseId !== course.courseId) {
        mountView({ el: renderCatalog({ courseData, manifest, navigate }) });
      } else {
        const result = renderLesson({
          courseData,
          manifest,
          segmentId: route.segmentId,
          progress,
          saveProgress: (p) => saveProgress(manifest, p),
          navigate,
        });
        mountView(result);
      }
    } else {
      mountView({
        el: h('div', { class: 'card' }, [
          h('h2', {}, '页面不存在'),
          h('p', {}, `没有这个课程地址：${route.path}`),
          h('button', { class: 'primary', onclick: () => navigate('#/') }, '回到选课'),
        ]),
      });
    }
  }

  window.addEventListener('hashchange', route);
  route();

  // 供验证脚本与教师控制台使用的小工具
  window.__SLC__.navigate = navigate;
  window.__SLC__.toast = toast;
  window.__SLC__.getProgress = () => progress;
}

boot();
