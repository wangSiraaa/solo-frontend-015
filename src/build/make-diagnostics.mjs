/**
 * 生成【内部排障材料】（绝不发布）：
 *   internal/diagnostics/<coursewareId>-<version>/
 *     - app.js.map                 与该课件运行时脚本严格对应的 source map
 *     - package-manifest.json       该课件产物的完整文件清单/哈希
 *     - diagnostic-manifest.json   材料绑定清单（课件标识/构建号/脚本/map 哈希 + 签名摘要）
 *   internal/registry.json         课件标识 -> 产物/分段/排障材料 的内部索引
 *
 * 绑定校验用于“换上别包排障材料 -> 无法核实；换回正确材料 -> 仍可查”。
 */
import { rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { RELEASES, COURSEWARE_ID, SEGMENTS } from './content.mjs';
import { FABLES } from './fictional-content.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIAG_ROOT = path.join(REPO_ROOT, 'internal', 'diagnostics');
const RELEASE_DIR = path.join(REPO_ROOT, 'release');
const FIX_ROOT = path.join(REPO_ROOT, 'fixtures', 'fictional');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

mkdirSync(DIAG_ROOT, { recursive: true });

const registry = {
  schema: 'slc-course-registry/1',
  generatedAt: new Date().toISOString(),
  note: '内部维护资料：将真实播放失败记录中的课件标识映射到产物、分段文件与排障材料。',
  courseware: {},
};

function registerBundle({ coursewareId, version, buildId, theme, packageDir, zipPath, diagnosticsDir, segments, fictional }) {
  const diagManifestPath = path.join(diagnosticsDir, 'diagnostic-manifest.json');
  const mapPath = path.join(diagnosticsDir, 'app.js.map');
  const pkgManifestPath = path.join(packageDir, 'course-manifest.json');
  if (!existsSync(pkgManifestPath)) throw new Error(`缺少课件清单: ${pkgManifestPath}`);
  const pkgManifest = JSON.parse(readFileSync(pkgManifestPath, 'utf8'));
  if (!existsSync(mapPath)) throw new Error(`缺少 source map: ${mapPath}（请先运行构建）`);

  const mapBuf = readFileSync(mapPath);
  const mapSha = sha256(mapBuf);
  const zipInfo = zipPath && existsSync(zipPath)
    ? { zip: path.relative(REPO_ROOT, zipPath), zipBytes: readFileSync(zipPath).length, zipSha256: sha256(readFileSync(zipPath)) }
    : null;

  // 绑定签名：把关键绑定字段与 map/清单哈希做 HMAC 风格摘要（本地排障材料完整性校验）
  const bindingBase = [coursewareId, version, buildId, pkgManifest.app.script, pkgManifest.app.jsSha256, mapSha].join('|');
  const bindingSig = createHash('sha256').update('slc-diag-binding::' + bindingBase).digest('hex');

  const diagnosticManifest = {
    schema: 'slc-diagnostic-materials/1',
    coursewareId,
    version,
    buildId,
    theme,
    fictional: !!fictional,
    jsFile: pkgManifest.app.script,
    jsSha256: pkgManifest.app.jsSha256,
    map: { file: 'app.js.map', sha256: mapSha, bytes: mapBuf.length },
    packageManifest: 'package-manifest.json',
    packageDigest: pkgManifest.packageDigest,
    package: {
      dir: path.relative(REPO_ROOT, packageDir),
      ...(zipInfo || {}),
    },
    segments,
    bindingSig,
    boundAt: new Date().toISOString(),
    verifyHint: 'diagnose.mjs 会核对记录中的 coursewareId/version/buildId/脚本名与本清单；不一致即判定“无法核实”。',
  };
  writeFileSync(diagManifestPath, JSON.stringify(diagnosticManifest, null, 2) + '\n');
  writeFileSync(path.join(diagnosticsDir, 'package-manifest.json'), JSON.stringify(pkgManifest, null, 2) + '\n');

  registry.courseware[coursewareId] ??= { coursewareId, releases: {} };
  registry.courseware[coursewareId].releases[version] = {
    buildId,
    theme,
    fictional: !!fictional,
    packageDir: path.relative(REPO_ROOT, packageDir),
    ...(zipInfo || {}),
    packageDigest: pkgManifest.packageDigest,
    diagnosticsDir: path.relative(REPO_ROOT, diagnosticsDir),
    bindingSig,
    segments,
  };
  console.log(`[diagnostics] ${coursewareId}@${version} -> ${path.relative(REPO_ROOT, diagnosticsDir)} (map ${mapBuf.length}B)`);
}

// 两次真实发布
for (const release of RELEASES) {
  const bundleName = `${COURSEWARE_ID}-${release.version}`;
  const pkgDir = path.join(RELEASE_DIR, bundleName);
  const zipPath = path.join(RELEASE_DIR, `${bundleName}.zip`);
  const diagnosticsDir = path.join(DIAG_ROOT, bundleName);
  const segments = SEGMENTS.map((s) => ({
    segmentId: s.id,
    index: s.index,
    title: s.title,
    mediaPath: s.videoFile,
    subtitlePath: s.vttFile,
    practicePath: s.practiceFile,
  }));
  registerBundle({
    coursewareId: COURSEWARE_ID,
    version: release.version,
    buildId: bundleName,
    theme: release.version === '1.0.0' ? 'v1' : 'v2',
    packageDir: pkgDir,
    zipPath,
    diagnosticsDir,
    segments,
    fictional: false,
  });
}

// 三段虚构课件
for (const f of FABLES) {
  const bundleName = `${f.coursewareId}-${f.version}`;
  registerBundle({
    coursewareId: f.coursewareId,
    version: f.version,
    buildId: bundleName,
    theme: 'fable',
    packageDir: path.join(FIX_ROOT, f.dir),
    zipPath: null,
    diagnosticsDir: path.join(DIAG_ROOT, bundleName),
    segments: [{ segmentId: `${f.dir}-seg1`, index: 1, title: f.title, mediaPath: 'media/seg1.mp4', subtitlePath: 'subtitles/seg1.vtt', practicePath: 'practice/seg1.png' }],
    fictional: true,
  });
}

writeFileSync(path.join(REPO_ROOT, 'internal', 'registry.json'), JSON.stringify(registry, null, 2) + '\n');
console.log('[make-diagnostics] registry -> internal/registry.json');
