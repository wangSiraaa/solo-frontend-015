/** 数据加载：课件包清单 + 课程数据，全部走相对路径，根目录/前缀/本机地址均可。 */
import { pkgUrl } from './dom.js';

async function fetchJson(rel, label) {
  const res = await fetch(pkgUrl(rel), { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`${label} 加载失败：HTTP ${res.status}（${rel}）`);
  }
  return res.json();
}

export async function loadPackageData() {
  const manifest = await fetchJson('course-manifest.json', '课件清单');
  const data = await fetchJson('data/courses.json', '课程数据');
  if (!data?.course?.segments?.length) {
    throw new Error('课程数据中没有分段');
  }
  return { manifest, courseData: data, course: data.course };
}
