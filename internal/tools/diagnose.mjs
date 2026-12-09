#!/usr/bin/env node
/**
 * 内部排障核验工具（仅维护人员使用；不在公开站点/教学包中发布）。
 *
 * 输入：一条真实播放失败记录（internal/incidents/*.json）+ 一份排障材料目录
 *      （internal/diagnostics/<coursewareId>-<version>/，含与该包脚本对应的 source map）。
 * 输出：
 *   1) 校验排障材料与记录的课件标识/构建号/脚本是否绑定一致；
 *      换上别包材料 -> 明确提示“无法核实”并以退出码 2 结束；
 *   2) 一致时查出是哪份课件的哪一段、哪个媒体文件缺失/不符；
 *   3) 用 source map 把浏览器压缩堆栈还原到原工程 src/ 的具体位置。
 *
 * 用法：
 *   node internal/tools/diagnose.mjs --record internal/incidents/xxx.json \
 *        --materials internal/diagnostics/slc-course-greetings-1.0.0 \
 *        [--artifact verify/tmp/incident-v1] [--json]
 */
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { SourceMapConsumer } from 'source-map';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function parseArgs(argv) {
  const a = { json: false, record: null, materials: null, artifact: null };
  for (let i = 2; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--json') a.json = true;
    else if (t === '--record') a.record = argv[++i];
    else if (t.startsWith('--record=')) a.record = t.slice(9);
    else if (t === '--materials') a.materials = argv[++i];
    else if (t.startsWith('--materials=')) a.materials = t.slice(12);
    else if (t === '--artifact') a.artifact = argv[++i];
    else if (t.startsWith('--artifact=')) a.artifact = t.slice(11);
  }
  return a;
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function resolveRepo(p) {
  if (!p) return null;
  return path.isAbsolute(p) ? p : path.join(REPO_ROOT, p);
}

function newestIncident() {
  const dir = path.join(REPO_ROOT, 'internal', 'incidents');
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({
    f, m: statSync(path.join(dir, f)).mtimeMs,
  })).sort((x, y) => y.m - x.m);
  return files.length ? path.join(dir, files[0].f) : null;
}

/** 解析 Chrome/V8 堆栈帧。 */
function parseStack(stack) {
  const frames = [];
  for (const line of String(stack || '').split('\n')) {
    const m = line.match(/^\s*at\s+(?:(.+?)\s+\()?((?:https?:|file:)?[^\s()]+?):(\d+):(\d+)\)?\s*$/);
    if (!m) continue;
    let url = m[2];
    const name = m[1] || null;
    // 去掉可能的行尾括号/查询
    url = url.replace(/\)$/, '');
    frames.push({ name, url, file: url.split('/').pop().split('?')[0], line: Number(m[3]), column: Number(m[4]) });
  }
  return frames;
}

function failBinding(reasons, record, mat) {
  const result = {
    verified: false,
    code: 'BINDING_MISMATCH',
    message: '无法核实：排障材料与播放失败记录的课件标识不一致，已拒绝使用该材料解析。',
    reasons,
    recordBinding: record?.courseware || null,
    materialsBinding: mat ? {
      coursewareId: mat.coursewareId, version: mat.version, buildId: mat.buildId, jsFile: mat.jsFile,
    } : null,
  };
  return result;
}

async function main() {
  const args = parseArgs(process.argv);
  let recordPath = resolveRepo(args.record) || newestIncident();
  if (!recordPath || !existsSync(recordPath)) {
    console.error('未找到失败记录：请用 --record 指定 internal/incidents/*.json（或先运行 npm run verify 生成真实记录）。');
    process.exit(4);
  }
  const record = JSON.parse(readFileSync(recordPath, 'utf8'));
  const cw = record.courseware || {};

  const materialsArg = args.materials
    ? resolveRepo(args.materials)
    : path.join(REPO_ROOT, 'internal', 'diagnostics', `${cw.coursewareId}-${cw.version}`);

  const diagManifestPath = path.join(materialsArg, 'diagnostic-manifest.json');
  if (!existsSync(diagManifestPath)) {
    console.error(`排障材料目录缺少 diagnostic-manifest.json: ${materialsArg}`);
    process.exit(3);
  }
  const mat = JSON.parse(readFileSync(diagManifestPath, 'utf8'));
  const matJsBase = path.basename(mat.jsFile || '');

  // ---- 绑定核对（换包检测的核心） ----
  const reasons = [];
  if (mat.coursewareId !== cw.coursewareId) {
    reasons.push(`课件标识不一致：记录=${cw.coursewareId}，材料=${mat.coursewareId}`);
  }
  if (mat.version !== cw.version) {
    reasons.push(`版本不一致：记录=${cw.version}，材料=${mat.version}`);
  }
  if (mat.buildId !== cw.buildId) {
    reasons.push(`构建号不一致：记录=${cw.buildId}，材料=${mat.buildId}`);
  }
  const stackFrames = parseStack(record.stack);
  const bundleFrame = stackFrames.find((f) => f.file === matJsBase) || stackFrames.find((f) => /^app\.[a-z0-9]+\.js$/.test(f.file));
  const stackJs = bundleFrame?.file || (cw.jsFile ? path.basename(cw.jsFile) : null);
  const recordJsBase = cw.jsFile ? path.basename(cw.jsFile) : null;
  if (recordJsBase && matJsBase && recordJsBase !== matJsBase) {
    reasons.push(`脚本文件不一致：记录=${recordJsBase}，材料=${matJsBase}`);
  }
  if (stackJs && matJsBase && stackJs !== matJsBase) {
    reasons.push(`堆栈脚本不一致：堆栈=${stackJs}，材料=${matJsBase}`);
  }

  if (reasons.length > 0) {
    const result = failBinding(reasons, record, mat);
    if (args.json) console.log(JSON.stringify({ ...result, recordPath: path.relative(REPO_ROOT, recordPath), materialsDir: path.relative(REPO_ROOT, materialsArg) }, null, 2));
    else {
      console.log('✗ ' + result.message);
      for (const r of reasons) console.log('  - ' + r);
      console.log(`\n记录：${path.relative(REPO_ROOT, recordPath)}`);
      console.log(`材料：${path.relative(REPO_ROOT, materialsArg)}`);
      console.log('请换上与该课件标识对应的排障材料后重试。');
    }
    process.exit(2);
  }

  // ---- 材料完整性（map 哈希） ----
  const mapPath = path.join(materialsArg, mat.map.file);
  if (!existsSync(mapPath)) {
    console.error(`排障材料缺少 source map: ${mapPath}`);
    process.exit(3);
  }
  const mapBuf = readFileSync(mapPath);
  const mapSha = sha256(mapBuf);
  if (mapSha !== mat.map.sha256) {
    console.error(`排障材料完整性校验失败：${mat.map.file} 哈希不符（材料可能被替换/损坏）。`);
    process.exit(3);
  }

  // ---- 注册表：定位课件产物与分段 ----
  const registryPath = path.join(REPO_ROOT, 'internal', 'registry.json');
  const registry = existsSync(registryPath) ? JSON.parse(readFileSync(registryPath, 'utf8')) : null;
  const regRelease = registry?.courseware?.[cw.coursewareId]?.releases?.[cw.version] || null;
  const segMeta = (mat.segments || regRelease?.segments || []).find((s) => s.segmentId === record.segment?.segmentId) || null;

  // ---- 产物中缺失/不符判定（可指向出问题的教师包副本） ----
  const artifactHint = record.artifactHint ? resolveRepo(record.artifactHint) : null;
  const artifactDir = args.artifact
    ? resolveRepo(args.artifact)
    : (artifactHint && existsSync(artifactHint)
      ? artifactHint
      : path.join(REPO_ROOT, mat.package?.dir || regRelease?.packageDir || ''));
  const mediaRel = record.segment?.mediaPath || segMeta?.mediaPath || null;
  let artifactCheck = null;
  if (artifactDir && mediaRel) {
    const mediaAbs = path.join(artifactDir, mediaRel);
    const pkgManifest = JSON.parse(readFileSync(path.join(materialsArg, 'package-manifest.json'), 'utf8'));
    const expected = pkgManifest.files.find((f) => f.path === mediaRel);
    if (!existsSync(mediaAbs)) {
      artifactCheck = { status: 'missing', path: path.relative(REPO_ROOT, mediaAbs), expectedSha256: expected?.sha256 || null, expectedSize: expected?.size || null };
    } else {
      const buf = readFileSync(mediaAbs);
      const actualSha = sha256(buf);
      artifactCheck = {
        status: expected && actualSha !== expected.sha256 ? 'hash-mismatch' : 'present',
        path: path.relative(REPO_ROOT, mediaAbs),
        actualSha256: actualSha,
        expectedSha256: expected?.sha256 || null,
        size: buf.length,
      };
    }
  }

  // ---- source map 还原堆栈（source-map 0.6 同步构造） ----
  const consumer = await new SourceMapConsumer(JSON.parse(mapBuf.toString('utf8')));
  const mapped = [];
  for (const f of stackFrames) {
    if (f.file !== matJsBase && !/^app\.[a-z0-9]+\.js$/.test(f.file)) continue;
    const pos = consumer.originalPositionFor({ line: f.line, column: f.column - 1 });
    if (pos.source) {
      mapped.push({
        function: f.name,
        source: pos.source.replace(/^(\.\.\/)+/, ''),
        line: pos.line,
        column: pos.column,
        originalName: pos.name || null,
        generated: { file: f.file, line: f.line, column: f.column },
      });
    }
  }
  consumer.destroy?.();

  const result = {
    verified: true,
    code: 'OK',
    recordPath: path.relative(REPO_ROOT, recordPath),
    materialsDir: path.relative(REPO_ROOT, materialsArg),
    courseware: {
      coursewareId: cw.coursewareId, version: cw.version, buildId: cw.buildId, packageDigest: cw.packageDigest,
      artifact: regRelease ? {
        packageDir: regRelease.packageDir, zip: regRelease.zip || null, zipSha256: regRelease.zipSha256 || null,
      } : null,
    },
    incident: {
      recordId: record.recordId,
      capturedAt: record.capturedAt,
      segmentId: record.segment?.segmentId,
      segmentTitle: record.segment?.title,
      mediaPath: mediaRel,
      mediaError: record.mediaError,
      httpProbe: record.httpProbe,
    },
    artifactCheck,
    origin: mapped.slice(0, 8),
  };

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log('✅ 核验通过：排障材料与失败记录绑定一致（课件标识/版本/构建号/脚本全部匹配，map 哈希完好）。');
  console.log('');
  console.log(`课件产物：${cw.coursewareId} @ ${cw.version}（build ${cw.buildId}）`);
  if (result.courseware.artifact) {
    console.log(`  解包产物：${result.courseware.artifact.packageDir}`);
    if (result.courseware.artifact.zip) console.log(`  发布 zip：${result.courseware.artifact.zip}  sha256:${result.courseware.artifact.zipSha256?.slice(0, 24)}…`);
  }
  console.log(`故障分段：${record.segment?.segmentId}「${record.segment?.title}」`);
  console.log(`  期望媒体：${mediaRel}`);
  if (record.mediaError) console.log(`  浏览器错误：${record.mediaError.code} ${record.mediaError.name}`);
  if (record.httpProbe) console.log(`  媒体探测：HTTP ${record.httpProbe.status ?? '请求失败'} ${record.httpProbe.statusText || ''}`);
  if (artifactCheck) {
    if (artifactCheck.status === 'missing') {
      console.log(`  缺失判定：★ 文件缺失 ★ ${artifactCheck.path}`);
      if (artifactCheck.expectedSha256) console.log(`    清单期望 sha256:${artifactCheck.expectedSha256}`);
    } else if (artifactCheck.status === 'hash-mismatch') {
      console.log(`  缺失/损坏判定：文件哈希与课件清单不符 ${artifactCheck.path}`);
      console.log(`    实际 ${artifactCheck.actualSha256}`);
      console.log(`    期望 ${artifactCheck.expectedSha256}`);
    } else {
      console.log(`  产物核对：文件存在且哈希一致（${artifactCheck.path}，${artifactCheck.size}B）——故障可能来自分发/缓存或播放器其它环节。`);
    }
  }
  console.log('');
  console.log('异常在原工程中的位置（source map 还原）：');
  if (mapped.length === 0) console.log('  （未能从堆栈映射到源码）');
  for (const m of mapped) {
    const fn = m.originalName || m.function || '<anonymous>';
    console.log(`  - ${m.source}:${m.line}:${m.column}  in ${fn}   (生成位置 ${m.generated.file}:${m.generated.line}:${m.generated.column})`);
  }
  console.log('');
  console.log('处置建议：按上述分段从对应课件产物重新补齐/重发该媒体文件，并核对教师本地包的 packageDigest；');
  console.log('          若教师使用的是半途更新的暂存目录，应放弃暂存、继续使用完整旧包或等新版全部文件校验通过后再切换。');
}

main().catch((err) => {
  console.error('diagnose 执行异常：', err);
  process.exit(5);
});
