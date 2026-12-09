/**
 * 构建两次真实公开发布产物：
 *   release/slc-course-greetings-<version>/   解包形态教学包
 *   release/slc-course-greetings-<version>.zip 完整教学包（下载响应就是它）
 * 并把最新版（1.1.0）组装为公开网站根目录 site/，附带 downloads/ 与 update/ 增量更新通道。
 *
 * 公开范围铁律：site/ 与 zip 内只含运行时材料（html/js/css/json/vtt/媒体/练习图），
 * 不含 src/、*.map、internal/、排障记录或构建脚本。source map 只写入 internal/diagnostics。
 */
import { execFileSync } from 'node:child_process';
import {
  rmSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, cpSync,
  readdirSync, statSync, existsSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import {
  SEGMENTS, RELEASES, COURSEWARE_ID, buildCourseData, buildVtt, resolveSegment,
} from './content.mjs';
import { bundleRuntime, writeIndexHtml, sha256 } from './bundle-app.mjs';
import { mediaPlan } from './media-keys.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RELEASE_DIR = path.join(REPO_ROOT, 'release');
const SITE_DIR = path.join(REPO_ROOT, 'site');
const STORE_DIR = path.join(REPO_ROOT, 'media-build', 'store');
const DIAG_DIR = path.join(REPO_ROOT, 'internal', 'diagnostics');
const ZIP_PY = path.join(import.meta.dirname, 'zipdir.py');

const ASSET_INDEX = JSON.parse(readFileSync(path.join(STORE_DIR, 'asset-index.json'), 'utf8'));

function walkFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function relPosix(base, full) {
  return path.relative(base, full).split(path.sep).join('/');
}

function copyStore(storeRel, destAbs) {
  const src = path.join(STORE_DIR, path.basename(storeRel)); // store 内平铺
  if (!existsSync(src)) throw new Error(`缺少合成媒体产物: ${storeRel}（请先运行 gen-media）`);
  mkdirSync(path.dirname(destAbs), { recursive: true });
  copyFileSync(src, destAbs);
}

/** 构建单个版本的解包目录 + zip，返回清单与产物信息。 */
async function buildRelease(release) {
  const version = release.version;
  const bundleName = `${COURSEWARE_ID}-${version}`;
  const pkgDir = path.join(RELEASE_DIR, bundleName);
  const zipPath = path.join(RELEASE_DIR, `${bundleName}.zip`);
  rmSync(pkgDir, { recursive: true, force: true });
  rmSync(zipPath, { force: true });
  mkdirSync(pkgDir, { recursive: true });
  for (const d of ['data', 'subtitles', 'media', 'practice', 'assets']) {
    mkdirSync(path.join(pkgDir, d), { recursive: true });
  }

  const buildId = `${COURSEWARE_ID}-${version}`;
  const theme = version === '1.0.0' ? 'v1' : version === '1.1.0' ? 'v2' : 'fable';
  const mapOut = path.join(DIAG_DIR, bundleName, 'app.js.map');
  const { jsFile, cssFile, jsSha256, cssSha256 } = await bundleRuntime({
    outDir: pkgDir,
    coursewareId: COURSEWARE_ID,
    version,
    theme,
    buildId,
    mapOut,
  });

  writeIndexHtml(pkgDir, {
    jsFile, cssFile,
    title: `手语公开课 · 你好，手语（${version}）`,
  });

  // 课程数据（该版本解析后的内容）
  mkdirSync(path.join(pkgDir, 'data'), { recursive: true });
  const courseData = buildCourseData(version, { builtAt: release.builtAt });
  writeFileSync(path.join(pkgDir, 'data', 'courses.json'), JSON.stringify(courseData, null, 2) + '\n');

  // 字幕 + 媒体 + 练习图
  const plan = mediaPlan(SEGMENTS, RELEASES, resolveSegment, version);
  for (const item of plan) {
    const segDef = SEGMENTS.find((s) => s.id === item.segmentId);
    const seg = resolveSegment(segDef, version);
    writeFileSync(path.join(pkgDir, item.vttLogical), buildVtt(seg.cues));
    copyStore(item.videoStore, path.join(pkgDir, item.videoLogical));
    copyStore(item.practiceStore, path.join(pkgDir, item.practiceLogical));
  }

  // 还要放一份离线使用说明（运行时文档，不是源码/排障材料）
  writeFileSync(path.join(pkgDir, '离线使用说明.txt'), [
    '手语公开课 · 你好，手语',
    `课件标识：${COURSEWARE_ID}`,
    `版本：${version}（${release.tag}）`,
    '',
    '使用方法：',
    '1. 将本文件夹整体解压/保留在本地；',
    '2. 在本文件夹内启动任意静态服务器，例如：python3 -m http.server 8080；',
    '3. 用 Chrome 打开 http://127.0.0.1:8080/ 即可选课、进入分段、观看视频/提示/练习；',
    '4. 所有材料均在本文件夹内，无需网络；请勿删除或替换 media、subtitles、practice、assets、data 目录。',
    '',
    '本包只包含本节课所需的运行时材料，不含构建源码与排障材料。',
  ].join('\n') + '\n');

  // 生成文件清单 + 包指纹（course-manifest.json 自身不计入）
  const files = walkFiles(pkgDir)
    .map((full) => {
      const rel = relPosix(pkgDir, full);
      const buf = readFileSync(full);
      return { path: rel, size: buf.length, sha256: sha256(buf) };
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  const digestBase = files.map((f) => `${f.path}:${f.sha256}`).sort().join('\n');
  const packageDigest = createHash('sha256').update(digestBase).digest('hex');
  const mediaBytes = files
    .filter((f) => f.path.startsWith('media/') || f.path.startsWith('practice/'))
    .reduce((sum, f) => sum + f.size, 0);

  const manifest = {
    schema: 'slc-package-manifest/1',
    coursewareId: COURSEWARE_ID,
    courseId: courseData.course.courseId,
    version,
    releaseTag: release.tag,
    channel: release.channel,
    theme,
    builtAt: release.builtAt,
    buildId,
    packageDigest,
    app: { script: `assets/${jsFile}`, style: `assets/${cssFile}`, jsSha256, cssSha256 },
    mediaBytes,
    fileCount: files.length,
    files,
    change: release.change || null,
  };
  writeFileSync(path.join(pkgDir, 'course-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // 打 zip
  const zipOut = execFileSync('python3', [ZIP_PY, pkgDir, zipPath, release.builtAt], { encoding: 'utf8' });
  const zipBuf = readFileSync(zipPath);
  const zipSha = sha256(zipBuf);
  console.log(`[package] ${bundleName} zip=${zipBuf.length}B media=${mediaBytes}B files=${files.length}`);
  console.log(`          ${zipOut.trim()}`);

  return { release, bundleName, pkgDir, zipPath, zipBytes: zipBuf.length, zipSha256: zipSha, manifest };
}

// ---------- 构建两版 ----------
const built = [];
for (const release of RELEASES) {
  built.push(await buildRelease(release));
}
const v1 = built.find((b) => b.release.version === '1.0.0');
const v2 = built.find((b) => b.release.version === '1.1.0');

// ---------- 组装公开网站 site/（= 最新 1.1.0 教学包 + 下载 + 更新通道） ----------
rmSync(SITE_DIR, { recursive: true, force: true });
mkdirSync(SITE_DIR, { recursive: true });
cpSync(v2.pkgDir, SITE_DIR, { recursive: true });

const downloadsDir = path.join(SITE_DIR, 'downloads');
mkdirSync(downloadsDir, { recursive: true });
for (const b of built) {
  copyFileSync(b.zipPath, path.join(downloadsDir, `${b.bundleName}.zip`));
}

// 更新通道：channel.json + 每版清单 + 逐文件载荷（供文件级增量更新器）
const updateDir = path.join(SITE_DIR, 'update');
const manifestDir = path.join(updateDir, 'manifests');
mkdirSync(manifestDir, { recursive: true });
const channel = {
  schema: 'slc-update-channel/1',
  coursewareId: COURSEWARE_ID,
  latest: v2.release.version,
  generatedAt: new Date().toISOString(),
  releases: built.map((b) => ({
    version: b.release.version,
    tag: b.release.tag,
    builtAt: b.release.builtAt,
    zip: `downloads/${b.bundleName}.zip`,
    zipBytes: b.zipBytes,
    zipSha256: b.zipSha256,
    manifest: `update/manifests/${b.bundleName}.json`,
    filesRoot: `update/files/${b.bundleName}`,
    change: b.release.change,
  })),
};
writeFileSync(path.join(updateDir, 'channel.json'), JSON.stringify(channel, null, 2) + '\n');

for (const b of built) {
  writeFileSync(path.join(manifestDir, `${b.bundleName}.json`), JSON.stringify(b.manifest, null, 2) + '\n');
  cpSync(b.pkgDir, path.join(updateDir, 'files', b.bundleName), { recursive: true });
}

// 站点根放一份发布信息（供离线页展示），不引入任何内部材料
writeFileSync(path.join(SITE_DIR, 'release-info.json'), JSON.stringify({
  coursewareId: COURSEWARE_ID,
  latest: v2.release.version,
  releases: channel.releases.map((r) => ({ version: r.version, tag: r.tag, zip: r.zip, zipBytes: r.zipBytes, zipSha256: r.zipSha256 })),
}, null, 2) + '\n');

console.log(`[site] assembled ${SITE_DIR} (latest ${v2.release.version})`);
console.log('[build-packages] OK');
