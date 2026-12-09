/**
 * 构建三段虚构课件夹具到 fixtures/fictional/<dir>/（可直接用静态服务器打开）。
 * 每个夹具都是完整可播放的小包：独立构建带自身课件标识的运行时脚本，
 * source map 写入 internal/diagnostics/<coursewareId>-<version>/。
 */
import { rmSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FABLES } from './fictional-content.mjs';
import { bundleRuntime, writeIndexHtml, sha256 } from './bundle-app.mjs';
import { renderVideo, renderPractice, STORE_DIR } from './media-draw.mjs';
import { buildVtt } from './content.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX_ROOT = path.join(REPO_ROOT, 'fixtures', 'fictional');
const DIAG_ROOT = path.join(REPO_ROOT, 'internal', 'diagnostics');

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

function buildFableCourseData(f) {
  const seg = {
    id: `${f.dir}-seg1`,
    index: 1,
    code: f.badge.split(' ')[0],
    title: f.title.replace(/^虚构课件 [ABC] · /, ''),
    short: f.summary,
    durationSec: f.mediaSpec.frames / f.mediaSpec.fps,
    video: 'media/seg1.mp4',
    subtitles: 'subtitles/seg1.vtt',
    practiceImage: 'practice/seg1.png',
    cues: f.cues,
    prompts: f.prompts,
    practiceCaption: f.practice.caption,
  };
  return {
    schema: 'slc-course-data/1',
    coursewareId: f.coursewareId,
    version: f.version,
    releaseTag: f.releaseTag,
    builtAt: '2026-12-01T00:00:00.000Z',
    course: {
      courseId: f.coursewareId,
      series: '虚构课件（测试夹具）',
      lessonNo: 0,
      title: f.title,
      subtitle: f.summary,
      summary: f.summary,
      audience: '自动化核对 / 排障换包测试',
      durationMinutes: 1,
      segmentCount: 1,
      segments: [seg],
    },
  };
}

for (const f of FABLES) {
  const dir = path.join(FIX_ROOT, f.dir);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, 'data'), { recursive: true });
  mkdirSync(path.join(dir, 'subtitles'), { recursive: true });
  mkdirSync(path.join(dir, 'media'), { recursive: true });
  mkdirSync(path.join(dir, 'practice'), { recursive: true });

  const bundleName = `${f.coursewareId}-${f.version}`;
  const mapOut = path.join(DIAG_ROOT, bundleName, 'app.js.map');
  const { jsFile, cssFile, jsSha256, cssSha256 } = await bundleRuntime({
    outDir: dir,
    coursewareId: f.coursewareId,
    version: f.version,
    theme: f.theme,
    buildId: bundleName,
    mapOut,
  });
  writeIndexHtml(dir, { jsFile, cssFile, title: f.title });

  const courseData = buildFableCourseData(f);
  writeFileSync(path.join(dir, 'data', 'courses.json'), JSON.stringify(courseData, null, 2) + '\n');
  writeFileSync(path.join(dir, 'subtitles', 'seg1.vtt'), buildVtt(f.cues));

  const videoStoreKey = `${f.dir}-seg1`;
  const videoStore = await renderVideo({ key: videoStoreKey, spec: f.mediaSpec });
  copyFileSync(videoStore, path.join(dir, 'media', 'seg1.mp4'));

  const practiceStore = renderPractice({
    key: videoStoreKey,
    practice: f.practice,
    segmentTitle: courseData.course.segments[0].title,
    badgeText: f.version,
    coursewareId: f.coursewareId,
  });
  copyFileSync(practiceStore, path.join(dir, 'practice', 'seg1.png'));

  const files = walkFiles(dir).map((full) => {
    const rel = path.relative(dir, full).split(path.sep).join('/');
    const buf = readFileSync(full);
    return { path: rel, size: buf.length, sha256: sha256(buf) };
  }).sort((a, b) => a.path.localeCompare(b.path));
  const packageDigest = sha256(files.map((x) => `${x.path}:${x.sha256}`).sort().join('\n'));
  const mediaBytes = files.filter((x) => x.path.startsWith('media/') || x.path.startsWith('practice/')).reduce((s, x) => s + x.size, 0);

  const manifest = {
    schema: 'slc-package-manifest/1',
    coursewareId: f.coursewareId,
    courseId: f.coursewareId,
    version: f.version,
    releaseTag: f.releaseTag,
    channel: 'fixture',
    theme: f.theme,
    builtAt: '2026-12-01T00:00:00.000Z',
    buildId: bundleName,
    packageDigest,
    app: { script: `assets/${jsFile}`, style: `assets/${cssFile}`, jsSha256, cssSha256 },
    mediaBytes,
    fileCount: files.length,
    files,
    fictional: true,
  };
  writeFileSync(path.join(dir, 'course-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`[fictional] ${f.dir} -> ${dir} (media ${mediaBytes}B, js ${jsFile})`);
}

console.log('[build-fictional] OK');
