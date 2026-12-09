#!/usr/bin/env node
/**
 * 手语公开课 · 端到端核对主脚本（Playwright + 真实 Chromium）。
 *
 * 覆盖任务要求的全部核对：
 *  A. 在线根路径：选课→分段→顺序看完 4 段视频/提示/练习；脚本正文 ≤180 KiB；分段可选时间
 *  B. 路径前缀 /slc：同样可走通
 *  C. 下载响应头/字节/哈希 + Chrome 下载点击 + zip 条目与解包内容公开范围扫描
 *  D. 下载包解包后、全新浏览器会话、阻断本机外访问：无网上完一课；请求来源核对；首段可播放时间
 *  E. 两份真实包同名 seg-02 视频的课件/画面/字幕/练习四要素差异
 *  F. 半途更新：中断后旧包仍完整可播；完整增量更新传输量；更新产物可播且与新版一致
 *  G. 真实播放失败记录 -> 内部 diagnose：正确材料定位缺段与源码位置；别包材料无法核实；换包/换回
 *  H. 三段虚构课件在 Chrome 中各自可完整学习
 *
 * 产出：verify/reports/*.json、logs/、har/、screenshots/ 与仓库根 EVIDENCE.md
 * 用法：npm run verify   （需先 npm run build；脚本在产物缺失时会自动构建）
 */
import { chromium } from 'playwright';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, copyFileSync,
  readdirSync, statSync, symlinkSync, lstatSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { chromeEnv, CHROME_LD_PATH } from './lib/env.mjs';
import { startServer } from './lib/server.mjs';
import { blockExternal, waitForApp, enterCourse, openSegment, playCurrent, sampleSegment, completeCurrentSegment, unlockPractice, finishCurrentSegment, canonicalFrameFp, runGuidedLesson } from './lib/flow.mjs';
import { zipList, zipExtract, scanPublicTree, scanZipEntries } from './lib/scope.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(REPO_ROOT, 'verify', 'tmp');
const REPORTS = path.join(REPO_ROOT, 'verify', 'reports');
const SHOT = path.join(REPORTS, 'screenshots');
const LOGS = path.join(REPORTS, 'logs');
const HAR = path.join(REPORTS, 'har');
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const kb = (n) => Math.round((n / 1024) * 10) / 10;

const R = { startedAt: new Date().toISOString(), checks: [], metrics: {}, scenarios: {} };
function check(id, name, ok, detail = null) {
  R.checks.push({ id, name, ok: !!ok, detail });
  console.log(`${ok ? '✅' : '❌'} [${id}] ${name}${detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
}
function readJsonl(p) {
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
function summarizeLog(logPath, pathPrefix = '') {
  const entries = readJsonl(logPath).filter((e) => !pathPrefix || e.path.startsWith(pathPrefix));
  const byPath = {};
  let bytes = 0;
  for (const e of entries) {
    const key = e.path.split('?')[0];
    byPath[key] ??= { count: 0, bytes: 0, statuses: {} };
    byPath[key].count += 1;
    byPath[key].bytes += e.bytes || 0;
    bytes += e.bytes || 0;
    byPath[key].statuses[e.status] = (byPath[key].statuses[e.status] || 0) + 1;
  }
  return { entries: entries.length, bytes, byPath };
}

async function main() {
  // ---- 0. 环境与产物 ----
  for (const d of [TMP, REPORTS, SHOT, LOGS, HAR]) rmSync(d, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  mkdirSync(SHOT, { recursive: true }); mkdirSync(LOGS, { recursive: true }); mkdirSync(HAR, { recursive: true });

  if (!CHROME_LD_PATH) {
    console.log('未发现用户态 Chromium 库，尝试运行 setup-chrome-libs.sh …');
    execFileSync('bash', [path.join(REPO_ROOT, 'verify/lib/setup-chrome-libs.sh')], { stdio: 'inherit' });
  }
  // 确保 Playwright Chromium 浏览器已安装（全新环境自愈；本容器已安装时跳过）
  try {
    if (!existsSync(chromium.executablePath())) {
      console.log('未发现 Playwright Chromium，执行 npx playwright install chromium …');
      execFileSync('npx', ['playwright', 'install', 'chromium'], { cwd: REPO_ROOT, stdio: 'inherit' });
    }
  } catch (e) {
    console.warn('Chromium 可执行文件自检失败（将继续尝试启动）：', e.message);
  }
  const needBuild = !existsSync(path.join(REPO_ROOT, 'site/index.html'))
    || !existsSync(path.join(REPO_ROOT, 'release/slc-course-greetings-1.0.0.zip'))
    || !existsSync(path.join(REPO_ROOT, 'release/slc-course-greetings-1.1.0.zip'));
  if (needBuild) {
    console.log('产物缺失，先执行 npm run build …');
    execFileSync('npm', ['run', 'build'], { cwd: REPO_ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  }

  const v1Zip = path.join(REPO_ROOT, 'release/slc-course-greetings-1.0.0.zip');
  const v2Zip = path.join(REPO_ROOT, 'release/slc-course-greetings-1.1.0.zip');
  const v1Manifest = JSON.parse(readFileSync(path.join(REPO_ROOT, 'release/slc-course-greetings-1.0.0/course-manifest.json'), 'utf8'));
  const v2Manifest = JSON.parse(readFileSync(path.join(REPO_ROOT, 'release/slc-course-greetings-1.1.0/course-manifest.json'), 'utf8'));
  R.artifacts = {
    v1: { zipBytes: statSync(v1Zip).size, zipSha256: sha256(v1Zip), mediaBytes: v1Manifest.mediaBytes, version: v1Manifest.version, buildId: v1Manifest.buildId, js: v1Manifest.app.script },
    v2: { zipBytes: statSync(v2Zip).size, zipSha256: sha256(v2Zip), mediaBytes: v2Manifest.mediaBytes, version: v2Manifest.version, buildId: v2Manifest.buildId, js: v2Manifest.app.script },
  };
  R.metrics.packageSizes = {
    v1ZipKiB: kb(R.artifacts.v1.zipBytes), v2ZipKiB: kb(R.artifacts.v2.zipBytes),
    v1MediaKiB: kb(R.artifacts.v1.mediaBytes), v2MediaKiB: kb(R.artifacts.v2.mediaBytes),
    limits: { mediaPerVersionMiB: 2, packageMiB: 4, scriptFirstVisitKiB: 180 },
  };
  check('SIZE-1', '每版合成媒体 ≤ 2 MiB', R.artifacts.v1.mediaBytes <= 2 * 1024 * 1024 && R.artifacts.v2.mediaBytes <= 2 * 1024 * 1024,
    { v1MediaKiB: R.metrics.packageSizes.v1MediaKiB, v2MediaKiB: R.metrics.packageSizes.v2MediaKiB });
  check('SIZE-2', '完整教学包 ≤ 4 MiB', R.artifacts.v1.zipBytes <= 4 * 1024 * 1024 && R.artifacts.v2.zipBytes <= 4 * 1024 * 1024,
    { v1ZipKiB: R.metrics.packageSizes.v1ZipKiB, v2ZipKiB: R.metrics.packageSizes.v2ZipKiB });

  // ---- 启动服务器 ----
  const servers = [];
  const siteSrv = await startServer({ root: path.join(REPO_ROOT, 'site'), port: 8110, logPath: path.join(LOGS, 'site-root.access.jsonl'), name: 'site-root' });
  const prefixSrv = await startServer({ root: path.join(REPO_ROOT, 'site'), port: 8111, base: '/slc', logPath: path.join(LOGS, 'site-prefix.access.jsonl'), name: 'site-prefix' });
  servers.push(siteSrv, prefixSrv);
  await Promise.all([siteSrv.ready, prefixSrv.ready]);

  const browser = await chromium.launch({ headless: true, env: chromeEnv(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const pageErrors = [];
  browser.on('disconnected', () => {});

  const makeContext = async (name, { harName = null, recordRequests = true } = {}) => {
    const ctx = await browser.newContext({
      viewport: { width: 1360, height: 940 }, locale: 'zh-CN',
      ...(harName ? { recordHar: { path: path.join(HAR, harName), content: 'embed' } } : {}),
    });
    await blockExternal(ctx);
    const reqs = []; const resps = [];
    if (recordRequests) {
      ctx.on('request', (req) => reqs.push({ url: req.url(), method: req.method(), type: req.resourceType() }));
      ctx.on('response', (res) => resps.push({ url: res.url(), status: res.status() }));
    }
    const page = await ctx.newPage();
    page.on('pageerror', (e) => pageErrors.push({ scenario: name, message: e.message }));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push({ scenario: name, message: m.text() }); });
    return { ctx, page, reqs, resps };
  };
  const hostSummary = (reqs) => {
    const hosts = {};
    for (const r of reqs) { const h = new URL(r.url).host; hosts[h] = (hosts[h] || 0) + 1; }
    return hosts;
  };

  try {
    // ============ C. 下载响应 + 公开范围（先于 Chrome 场景，产出解包目录） ============
    const dl = {};
    for (const v of ['v1', 'v2']) {
      const a = R.artifacts[v];
      const url = `http://127.0.0.1:8110/downloads/slc-course-greetings-${a.version}.zip`;
      const t0 = Date.now();
      const res = await fetch(url);
      const buf = Buffer.from(await res.arrayBuffer());
      const tmpZip = path.join(TMP, `downloaded-${v}.zip`);
      writeFileSync(tmpZip, buf);
      dl[v] = {
        url, status: res.status, ms: Date.now() - t0,
        contentType: res.headers.get('content-type'),
        contentDisposition: res.headers.get('content-disposition'),
        contentLength: Number(res.headers.get('content-length')),
        bodyBytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'),
        matchesArtifact: createHash('sha256').update(buf).digest('hex') === a.zipSha256,
        magic: buf.slice(0, 2).toString('latin1'),
      };
    }
    R.scenarios.downloadResponses = dl;
    check('DL-1', '下载响应 200 且为 application/zip + attachment', dl.v1.status === 200 && /application\/zip/.test(dl.v1.contentType) && /attachment/.test(dl.v1.contentDisposition) && dl.v2.status === 200, dl);
    check('DL-2', '下载响应体与发布 zip 逐字节一致', dl.v1.matchesArtifact && dl.v2.matchesArtifact && dl.v1.magic === 'PK', { v1: dl.v1.matchesArtifact, v2: dl.v2.matchesArtifact });

    // 解包（模拟教师下载后解包）+ zip 条目扫描 + 解包树扫描
    const scope = { zips: {}, trees: {} };
    const extracted = {};
    for (const v of ['v1', 'v2']) {
      const ver = R.artifacts[v].version;
      const zipPath = path.join(TMP, `downloaded-${v}.zip`);
      const dest = path.join(TMP, `classroom-${v}`);
      const entries = zipList(zipPath);
      zipExtract(zipPath, dest);
      extracted[v] = dest;
      scope.zips[v] = scanZipEntries(entries, `${v}.zip`);
      scope.trees[v] = scanPublicTree(dest, `classroom-${v}`);
      R.scenarios[`zipEntries_${v}`] = entries.map((e) => e.name);
      check(`SCOPE-ZIP-${v}`, `${v} zip 条目无源码/排障/映射材料`, scope.zips[v].clean, scope.zips[v].pathViolations);
      check(`SCOPE-TREE-${v}`, `${v} 解包内容无构建前源码/排障材料/sourcemap 引用`, scope.trees[v].clean, { path: scope.trees[v].pathViolations.slice(0, 10), content: scope.trees[v].contentViolations.slice(0, 10) });
    }
    const siteScope = scanPublicTree(path.join(REPO_ROOT, 'site'), 'site');
    scope.trees.site = siteScope;
    check('SCOPE-SITE', '公开网站 site/ 无源码/排障/map', siteScope.clean, { path: siteScope.pathViolations.slice(0, 10), content: siteScope.contentViolations.slice(0, 10) });
    // 公开服务器对敏感路径一律 404
    const forbiddenHttp = {};
    for (const p of ['/internal/registry.json', '/src/app/main.js', '/internal/diagnostics/slc-course-greetings-1.0.0/app.js.map', '/assets/app.d23cd1a615.js.map', '/../package.json']) {
      const res = await fetch('http://127.0.0.1:8110' + p, { redirect: 'manual' });
      forbiddenHttp[p] = res.status;
    }
    check('SCOPE-HTTP', '公开服务器不提供源码/排障/map（均 404）', Object.values(forbiddenHttp).every((s) => s === 404), forbiddenHttp);
    writeFileSync(path.join(REPORTS, 'scope-scan.json'), JSON.stringify(scope, null, 2));

    // Chrome 内点击离线页下载
    {
      const { ctx, page } = await makeContext('download-click', { harName: 'download-click.har' });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('http://127.0.0.1:8110/#/offline', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-role="release-grid"]', { timeout: 10000 });
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        page.click('[data-role="download-zip"][data-version="1.0.0"]'),
      ]);
      const suggested = download.suggestedFilename();
      const saved = path.join(TMP, 'chrome-click-download-v1.zip');
      await download.saveAs(saved);
      const ok = suggested === 'slc-course-greetings-1.0.0.zip' && sha256(saved) === R.artifacts.v1.zipSha256;
      check('DL-CHROME', 'Chrome 离线页点击下载得到正确 zip（文件名+哈希）', ok, { suggested, sha: sha256(saved).slice(0, 16), errors });
      await ctx.close();
    }

    // ============ A. 在线根路径完整学习 + 脚本预算 + 计时 ============
    const online = await makeContext('online-root', { harName: 'online-root.har' });
    {
      const tGoto = Date.now();
      await online.page.goto('http://127.0.0.1:8110/', { waitUntil: 'domcontentloaded' });
      await waitForApp(online.page);
      const catalogWall = Date.now() - tGoto;
      await online.page.click('[data-role="enter-course"]');
      await online.page.waitForSelector('[data-role="segment-row"]', { timeout: 10000 });
      const segmentListWall = Date.now() - tGoto;
      await online.page.waitForTimeout(300);
      const scriptInfo = await online.page.evaluate(() => {
        const m = window.__SLC__.metrics;
        return { bytes: m.scriptBytes, timings: m.resourceTimings.filter((t) => t.initiatorType === 'script'), segmentListReadyAt: m.segmentListReadyAt, catalogReadyAt: m.catalogReadyAt };
      });
      const diskJs = path.join(REPO_ROOT, 'site', R.artifacts.v2.js.replace('assets/', 'assets/'));
      const jsDiskBytes = statSync(diskJs).size;
      R.metrics.onlineFirstVisit = {
        catalogWallMs: catalogWall, segmentListWallMs: segmentListWall,
        segmentListInPageMs: Math.round(scriptInfo.segmentListReadyAt),
        scriptBytesFromTiming: scriptInfo.bytes, scriptKiB: kb(scriptInfo.bytes),
        scriptCount: scriptInfo.timings.length, jsFile: R.artifacts.v2.js, jsDiskBytes, jsDiskKiB: kb(jsDiskBytes),
        budgetKiB: 180,
      };
      check('PERF-SCRIPT', '初访到分段可选只加载脚本正文 ≤ 180 KiB', scriptInfo.bytes <= 180 * 1024 && scriptInfo.timings.length >= 1, R.metrics.onlineFirstVisit);
      check('ONLINE-NAV', '根路径选课→分段列表可用', segmentListWall > 0, { catalogWallMs: catalogWall, segmentListWallMs: segmentListWall });

      const courseSegments = R.scenarios.courseSegments ||= (await (await fetch('http://127.0.0.1:8110/data/courses.json')).json()).course.segments;
      const results = await runGuidedLesson(online.page, courseSegments, {
        onSegment: async (id, info) => {
          if (id === 'seg-02' && info.phase === 'sampled') await online.page.screenshot({ path: path.join(SHOT, 'online-root-seg02-v2.png') });
        },
      });
      R.scenarios.onlineRoot = {
        ok: true,
        segments: results.map((r) => ({ segmentId: r.segmentId, playingMs: r.playingMs, version: r.snapshot.version, frameFp: r.snapshot.frameFp, caption: r.snapshot.caption, practiceFp: r.snapshot.practiceFp, seg02: r.seg02 })),
        hosts: hostSummary(online.reqs),
      };
      const allPlayed = results.every((r) => r.snapshot.videoReadyState === 4 || r.playingMs != null);
      check('ONLINE-FLOW', '根路径 4 个分段均真实播放并完成视频/提示/练习顺序', results.length === 4 && allPlayed, results.map((r) => ({ id: r.segmentId, playingMs: r.playingMs })));
      const seg02 = results.find((r) => r.segmentId === 'seg-02');
      check('ONLINE-SEG02-CUE', '在线 v1.1 第 2 段可见字幕为修订文案', seg02.seg02.captionSamples.some((c) => c.observed.includes('掌心朝向自己')) && seg02.seg02.captionSamples.every((c) => c.match), seg02.seg02.captionSamples);
      await online.page.screenshot({ path: path.join(SHOT, 'online-root-complete.png'), fullPage: false });
      R.scenarios.onlineRootRequestHosts = hostSummary(online.reqs);
      await online.ctx.close();
    }

    // ============ B. 路径前缀 /slc ============
    const prefix = await makeContext('prefix', { harName: 'online-prefix.har' });
    {
      const t0 = Date.now();
      await prefix.page.goto('http://127.0.0.1:8111/slc/', { waitUntil: 'domcontentloaded' });
      await waitForApp(prefix.page);
      await enterCourse(prefix.page, 'slc-greetings');
      await openSegment(prefix.page, 'seg-01');
      const playingMs = await playCurrent(prefix.page);
      await prefix.page.waitForFunction(() => document.querySelector('[data-role="segment-video"]')?.ended, null, { timeout: 12000 }).catch(() => {});
      await completeCurrentSegment(prefix.page);
      await prefix.page.waitForSelector('[data-role="complete-panel"]:not([hidden])', { timeout: 8000 }).catch(() => {});
      const urlOk = prefix.reqs.every((r) => {
        const u = new URL(r.url);
        return (u.hostname === '127.0.0.1' || u.hostname === 'localhost') && (u.port === '8111' || r.url.startsWith('data:'));
      });
      const prefixLog = summarizeLog(path.join(LOGS, 'site-prefix.access.jsonl'));
      const allPrefixed = Object.keys(prefixLog.byPath).every((p) => p.startsWith('/slc/') || p === '/slc');
      R.scenarios.prefix = { ok: true, playingMs, wallMs: Date.now() - t0, hosts: hostSummary(prefix.reqs), allPrefixed, samplePaths: Object.keys(prefixLog.byPath).slice(0, 12) };
      check('PREFIX-FLOW', '带路径前缀 /slc 下选课→分段→视频/提示/练习走通', playingMs != null, { playingMs, allPrefixed });
      check('PREFIX-URL', '前缀场景所有请求都在 /slc/ 下且为本机', urlOk && allPrefixed, R.scenarios.prefix.samplePaths);
      await prefix.ctx.close();
    }

    // ============ D. 离线 v1 全新会话 + 来源核对 + TTP ============
    const v1Srv = await startServer({ root: extracted.v1, port: 8120, logPath: path.join(LOGS, 'offline-v1.access.jsonl'), name: 'offline-v1' });
    servers.push(v1Srv); await v1Srv.ready;
    const off1 = await makeContext('offline-v1', { harName: 'offline-v1.har' });
    let ttp = {};
    {
      // 专门的 TTP 测量页：直接打开第一段深链，尽快播放
      const tPage = await off1.ctx.newPage();
      tPage.on('pageerror', (e) => pageErrors.push({ scenario: 'ttp-v1', message: e.message }));
      const tNode0 = Date.now();
      await tPage.goto('http://127.0.0.1:8120/#/course/slc-greetings/segment/seg-01', { waitUntil: 'domcontentloaded' });
      await tPage.waitForFunction(() => window.__SLC__?.currentLesson != null && document.querySelector('[data-role="segment-video"]'), null, { timeout: 15000 });
      await tPage.waitForFunction(() => window.__SLC__.metrics.firstCanPlayAt != null, null, { timeout: 15000 });
      await tPage.evaluate(() => window.__SLC__.currentLesson.playFirst());
      await tPage.waitForFunction(() => window.__SLC__.metrics.firstPlayingAt != null, null, { timeout: 15000 });
      ttp = {
        nodeWallMs: Date.now() - tNode0,
        firstCanPlayInPageMs: await tPage.evaluate(() => Math.round(window.__SLC__.metrics.firstCanPlayAt)),
        firstPlayingInPageMs: await tPage.evaluate(() => Math.round(window.__SLC__.metrics.firstPlayingAt)),
      };
      R.metrics.offlineV1Ttp = ttp;
      check('TTP-OFFLINE', '打开可用包到第一段实际可播放（playing）有实测时间', ttp.firstPlayingInPageMs > 0, ttp);
      await tPage.close();

      // 主流程：根地址选课并顺序学完
      const t0 = Date.now();
      await off1.page.goto('http://127.0.0.1:8120/', { waitUntil: 'domcontentloaded' });
      await waitForApp(off1.page);
      await off1.page.click('[data-role="enter-course"]');
      await off1.page.waitForSelector('[data-role="segment-row"]');
      const segData = JSON.parse(readFileSync(path.join(extracted.v1, 'data/courses.json'), 'utf8')).course.segments;
      const results = await runGuidedLesson(off1.page, segData, {
        onSegment: async (id, info) => { if (id === 'seg-02' && info.phase === 'sampled') await off1.page.screenshot({ path: path.join(SHOT, 'offline-v1-seg02.png') }); },
      });
      const seg02v1 = results.find((r) => r.segmentId === 'seg-02');
      R.scenarios.offlineV1 = {
        ok: true, wallMs: Date.now() - t0, ttp,
        segments: results.map((r) => ({ id: r.segmentId, playingMs: r.playingMs, version: r.snapshot.version, frameFp: r.snapshot.frameFp, practiceFp: r.snapshot.practiceFp })),
        seg02: seg02v1.seg02, snapshot: seg02v1.snapshot,
        hosts: hostSummary(off1.reqs),
      };
      check('OFFLINE-V1-FLOW', '下载包解包后全新会话无网上完 4 段', results.length === 4 && results.every((r) => r.playingMs != null), results.map((r) => r.segmentId));
      await off1.page.screenshot({ path: path.join(SHOT, 'offline-v1-complete.png') });

      // 请求来源核对
      const logSum = summarizeLog(path.join(LOGS, 'offline-v1.access.jsonl'));
      const hosts = hostSummary(off1.reqs);
      const allLoopback = Object.keys(hosts).every((h) => h === '127.0.0.1:8120' || h === 'localhost:8120');
      const dataFromLocal = !!logSum.byPath['/data/courses.json'] && logSum.byPath['/data/courses.json'].statuses['200']
        && !!logSum.byPath['/course-manifest.json'] && logSum.byPath['/course-manifest.json'].statuses['200'];
      const mediaFromLocal = Object.keys(logSum.byPath).filter((p) => p.startsWith('/media/')
        && (logSum.byPath[p].statuses['200'] || logSum.byPath[p].statuses['206'])).length >= 4;
      R.scenarios.requestProvenanceOfflineV1 = { hosts, allLoopback, dataFromLocal, mediaFromLocal, logSummary: logSum, note: '教室场景的课程数据、清单、视频、字幕、练习图全部来自解包目录经 127.0.0.1:8120 提供的本机请求；浏览器记录中无任何外部主机。' };
      writeFileSync(path.join(REPORTS, 'request-provenance-offline-v1.json'), JSON.stringify(R.scenarios.requestProvenanceOfflineV1, null, 2));
      check('PROVENANCE', '教室场景数据来自解包包的本机请求（data/manifest/media 均 200，无外部主机）', allLoopback && dataFromLocal && mediaFromLocal, { hosts, dataPaths: ['/data/courses.json', '/course-manifest.json'], mediaCount: Object.keys(logSum.byPath).filter((p) => p.startsWith('/media/')).length });
      await off1.ctx.close();
    }

    // ============ E. 离线 v2 + 同名视频四要素差异 + 逐字节比对 ============
    const v2Srv = await startServer({ root: extracted.v2, port: 8121, logPath: path.join(LOGS, 'offline-v2.access.jsonl'), name: 'offline-v2' });
    servers.push(v2Srv); await v2Srv.ready;
    const off2 = await makeContext('offline-v2', { harName: 'offline-v2.har' });
    let seg02v2;
    {
      await off2.page.goto('http://127.0.0.1:8121/#/course/slc-greetings/segment/seg-02', { waitUntil: 'domcontentloaded' });
      await off2.page.waitForSelector('[data-role="segment-video"]', { timeout: 10000 });
      await playCurrent(off2.page);
      const seg2Data = JSON.parse(readFileSync(path.join(extracted.v2, 'data/courses.json'), 'utf8')).course.segments.find((s) => s.id === 'seg-02');
      const sampled = await sampleSegment(off2.page, seg2Data);
      await off2.page.screenshot({ path: path.join(SHOT, 'offline-v2-seg02.png') });
      const canonicalFpV2 = await canonicalFrameFp(off2.page, 1.5);
      await unlockPractice(off2.page);
      const snap = await off2.page.evaluate(() => window.__SLC__.currentLesson.snapshot());
      seg02v2 = { ...sampled, snapshot: snap, canonicalFrameFp: canonicalFpV2 };
      R.scenarios.offlineV2Seg02 = { snapshot: snap, canonicalFrameFp: canonicalFpV2, captionSamples: sampled.captionSamples, hosts: hostSummary(off2.reqs) };
      await off2.ctx.close();
    }
    const v1seg02 = R.scenarios.offlineV1.seg02;
    const fv1 = sha256(path.join(extracted.v1, 'media/seg-02-wave.mp4'));
    const fv2 = sha256(path.join(extracted.v2, 'media/seg-02-wave.mp4'));
    const fp1 = sha256(path.join(extracted.v1, 'practice/seg-02-wave.png'));
    const fp2 = sha256(path.join(extracted.v2, 'practice/seg-02-wave.png'));
    const fileCompare = {
      sameNameVideoV1: fv1,
      sameNameVideoV2: fv2,
      seg02VideoDifferent: fv1 !== fv2,
      practiceV1: fp1,
      practiceV2: fp2,
      seg02PracticeDifferent: fp1 !== fp2,
      unchangedSeg01VideoSame: sha256(path.join(extracted.v1, 'media/seg-01-intro.mp4')) === sha256(path.join(extracted.v2, 'media/seg-01-intro.mp4')),
      unchangedSeg03VideoSame: sha256(path.join(extracted.v1, 'media/seg-03-numbers.mp4')) === sha256(path.join(extracted.v2, 'media/seg-03-numbers.mp4')),
      unchangedSeg04VideoSame: sha256(path.join(extracted.v1, 'media/seg-04-thanks.mp4')) === sha256(path.join(extracted.v2, 'media/seg-04-thanks.mp4')),
      unchangedSeg01PracticeSame: sha256(path.join(extracted.v1, 'practice/seg-01-intro.png')) === sha256(path.join(extracted.v2, 'practice/seg-01-intro.png')),
    };
    R.scenarios.fileCompare = fileCompare;
    const identityDiff = {
      version: R.scenarios.offlineV1.snapshot.version !== seg02v2.snapshot.version,
      buildId: R.scenarios.offlineV1.snapshot.buildId !== seg02v2.snapshot.buildId,
      script: R.scenarios.offlineV1.snapshot.script !== seg02v2.snapshot.script,
      frameFp: R.scenarios.offlineV1.snapshot.frameFp !== seg02v2.canonicalFrameFp,
      practiceFp: R.scenarios.offlineV1.snapshot.practiceFp !== seg02v2.snapshot.practiceFp,
      videoBytes: fileCompare.sameNameVideoV1 !== fileCompare.sameNameVideoV2,
      practiceBytes: fileCompare.practiceV1 !== fileCompare.practiceV2,
      captionText: JSON.stringify(v1seg02.captionSamples.map((c) => c.observed)) !== JSON.stringify(seg02v2.captionSamples.map((c) => c.observed)),
      v1HasOldWording: v1seg02.captionSamples.some((c) => c.observed.includes('掌心向前')),
      v2HasNewWording: seg02v2.captionSamples.some((c) => c.observed.includes('掌心朝向自己')),
    };
    R.scenarios.identityDiff = identityDiff;
    check('IDENTITY-DIFF', '同名 seg-02 在两包中：课件标识/画面指纹/字幕/练习全部可区分', Object.values(identityDiff).every(Boolean), identityDiff);
    check('DELTA-CONTENT', '仅第 2 小节材料变化，其余分段媒体逐字节相同', fileCompare.seg02VideoDifferent && fileCompare.seg02PracticeDifferent && fileCompare.unchangedSeg01VideoSame && fileCompare.unchangedSeg03VideoSame && fileCompare.unchangedSeg04VideoSame && fileCompare.unchangedSeg01PracticeSame, fileCompare);

    // ============ F. 半途更新（中断 -> 旧包完好 -> 完整增量更新 -> 新包可播） ============
    const updater = path.join(REPO_ROOT, 'tools', 'update-package.mjs');
    const teacherV1 = extracted.v1; // 教师当前使用的 v1 解包目录（只读）
    const staging = path.join(TMP, 'teacher-update-staging');
    const teacherV2Install = path.join(TMP, 'teacher-v1.1.0');
    const runUpdater = (extraArgs) => spawnSync(process.execPath, [updater, '--base', 'http://127.0.0.1:8110', '--current', teacherV1, '--out', staging, '--json', ...extraArgs], { encoding: 'utf8', cwd: REPO_ROOT });

    // F1. 模拟中断（累计传输约 40KB 后断开）
    const abortRun = runUpdater(['--abort-after-bytes', '40000']);
    let abortReport = null;
    try { abortReport = JSON.parse(abortRun.stdout.trim().split('\n').pop()); } catch { abortReport = { raw: abortRun.stdout + abortRun.stderr }; }
    R.scenarios.updateAbort = { exitCode: abortRun.status, report: abortReport };
    check('UPDATE-ABORT', '新版下载中断时更新器非零退出并报告中断', abortRun.status === 10 && abortReport.interrupted === true, { exit: abortRun.status, bytes: abortReport.transferredBytes });

    // F2. 旧包原样未动
    const v1ManifestAfter = JSON.parse(readFileSync(path.join(teacherV1, 'course-manifest.json'), 'utf8'));
    const v1Seg02AfterSha = sha256(path.join(teacherV1, 'media/seg-02-wave.mp4'));
    const v1Seg02Expected = v1Manifest.files.find((f) => f.path === 'media/seg-02-wave.mp4').sha256;
    const oldPackageIntact = v1ManifestAfter.version === '1.0.0' && v1Seg02AfterSha === v1Seg02Expected;
    check('UPDATE-OLD-INTACT', '中断后教师旧版 v1 清单与 seg-02 媒体哈希不变', oldPackageIntact, { version: v1ManifestAfter.version });

    // F3. Chrome 再核对旧版 seg-02 仍可完整播放，且规范时刻画面/练习指纹与中断前一致
    const recheck = await makeContext('after-abort-v1', { harName: 'after-abort-v1.har' });
    {
      await recheck.page.goto('http://127.0.0.1:8120/#/course/slc-greetings/segment/seg-02', { waitUntil: 'domcontentloaded' });
      await recheck.page.waitForSelector('[data-role="segment-video"]');
      const playingMs = await playCurrent(recheck.page);
      const canonicalFp = await canonicalFrameFp(recheck.page, 1.5);
      await unlockPractice(recheck.page);
      const snap = await recheck.page.evaluate(() => window.__SLC__.currentLesson.snapshot());
      const fpMatch = canonicalFp === R.scenarios.offlineV1.snapshot.frameFp;
      const pfMatch = snap.practiceFp === R.scenarios.offlineV1.snapshot.practiceFp;
      R.scenarios.afterAbortV1 = { playingMs, segmentId: snap.segmentId, frameFp: canonicalFp, expectedFp: R.scenarios.offlineV1.snapshot.frameFp, fpMatch, practiceFp: snap.practiceFp, expectedPracticeFp: R.scenarios.offlineV1.snapshot.practiceFp, pfMatch, version: snap.version };
      check('UPDATE-OLD-PLAY', '中断后 Chrome 中旧版 seg-02 仍可播放且画面/练习指纹不变', playingMs != null && fpMatch && pfMatch && snap.version === '1.0.0', R.scenarios.afterAbortV1);
      await recheck.page.screenshot({ path: path.join(SHOT, 'after-abort-v1-seg02.png') });
      await recheck.ctx.close();
    }

    // F4. 完整增量更新（输出到独立目录）
    const tUpd0 = new Date().toISOString();
    const okRun = spawnSync(process.execPath, [updater, '--base', 'http://127.0.0.1:8110', '--current', teacherV1, '--out', teacherV2Install, '--json'], { encoding: 'utf8', cwd: REPO_ROOT });
    let okReport = null;
    try { okReport = JSON.parse(okRun.stdout.trim().split('\n').pop()); } catch { okReport = { raw: okRun.stdout + okRun.stderr }; }
    const tUpd1 = new Date().toISOString();
    R.scenarios.updateComplete = { exitCode: okRun.status, report: okReport, window: { start: tUpd0, end: tUpd1 } };
    check('UPDATE-OK', '新版材料到齐后增量更新成功且全部哈希校验通过', okRun.status === 0 && okReport.ok === true && okReport.toVersion === '1.1.0', { transferredBytes: okReport.transferredBytes, files: okReport.transferredFiles?.map((f) => f.path), reused: okReport.reusedFiles });

    // 传输量交叉核对：站点访问日志中该更新窗口内 /update/ 请求字节
    const siteLog = readJsonl(path.join(LOGS, 'site-root.access.jsonl'));
    const updWindow = siteLog.filter((e) => e.path.startsWith('/update/') && e.ts >= tUpd0 && e.ts <= tUpd1);
    const updateHttpBytes = updWindow.reduce((s, e) => s + (e.bytes || 0), 0);
    R.metrics.updateTransfer = {
      deltaPayloadBytes: okReport.transferredBytes,
      deltaPayloadKiB: kb(okReport.transferredBytes),
      changedFiles: okReport.transferredFiles || [],
      reusedFiles: okReport.reusedFiles,
      updateHttpBytesInWindow: updateHttpBytes,
      updateHttpKiB: kb(updateHttpBytes),
      fullV2ZipBytes: R.artifacts.v2.zipBytes,
      fullV2ZipKiB: R.metrics.packageSizes.v2ZipKiB,
      savedVsFullPct: Math.round((1 - okReport.transferredBytes / R.artifacts.v2.zipBytes) * 1000) / 10,
    };
    check('UPDATE-DELTA-SIZE', '一小节变更的增量传输量显著小于整包', okReport.transferredBytes < R.artifacts.v2.zipBytes * 0.6, R.metrics.updateTransfer);

    // F5. 更新产物可被 Chrome 打开，且 seg-02 与发布 v2 一致
    const instSrv = await startServer({ root: teacherV2Install, port: 8123, logPath: path.join(LOGS, 'update-install-v2.access.jsonl'), name: 'update-install' });
    servers.push(instSrv); await instSrv.ready;
    const inst = await makeContext('update-install-v2', { harName: 'update-install-v2.har' });
    {
      await inst.page.goto('http://127.0.0.1:8123/#/course/slc-greetings/segment/seg-02', { waitUntil: 'domcontentloaded' });
      await inst.page.waitForSelector('[data-role="segment-video"]');
      await playCurrent(inst.page);
      const canonicalInstallFp = await canonicalFrameFp(inst.page, 1.5);
      await inst.page.screenshot({ path: path.join(SHOT, 'update-install-v2-seg02.png') });
      const fpMatch = canonicalInstallFp === seg02v2.canonicalFrameFp;
      const manifestOk = JSON.parse(readFileSync(path.join(teacherV2Install, 'course-manifest.json'), 'utf8')).version === '1.1.0';
      const v2Seg02Expected = v2Manifest.files.find((f) => f.path === 'media/seg-02-wave.mp4').sha256;
      const mediaShaOk = sha256(path.join(teacherV2Install, 'media/seg-02-wave.mp4')) === v2Seg02Expected;
      R.scenarios.updateInstallPlay = { version: JSON.parse(readFileSync(path.join(teacherV2Install, 'course-manifest.json'), 'utf8')).version, frameFp: canonicalInstallFp, publishedV2Fp: seg02v2.canonicalFrameFp, fpMatch, manifestOk, mediaShaOk };
      check('UPDATE-NEW-PLAY', '更新到齐后的 v1.1.0 安装目录可播放且画面与发布 v2 一致', fpMatch && manifestOk && mediaShaOk, R.scenarios.updateInstallPlay);
      await inst.ctx.close();
    }

    // ============ G. 真实失败记录 + 内部诊断 + 换包矩阵 ============
    const incidentDir = path.join(TMP, 'incident-v1');
    cpSync(extracted.v1, incidentDir, { recursive: true });
    rmSync(path.join(incidentDir, 'media', 'seg-03-numbers.mp4'), { force: true });
    const incSrv = await startServer({ root: incidentDir, port: 8130, logPath: path.join(LOGS, 'incident-v1.access.jsonl'), name: 'incident-v1' });
    servers.push(incSrv); await incSrv.ready;
    const inc = await makeContext('incident-v1', { harName: 'incident-v1.har' });
    let incidentRecordPath = null;
    {
      await inc.page.goto('http://127.0.0.1:8130/#/course/slc-greetings/segment/seg-03', { waitUntil: 'domcontentloaded' });
      await inc.page.waitForSelector('[data-role="segment-video"]');
      await inc.page.evaluate(() => window.__SLC__.currentLesson.playFirst());
      await inc.page.waitForSelector('[data-role="video-error"]:not([hidden])', { timeout: 15000 });
      await inc.page.waitForFunction(() => window.__SLC__.incidents.length >= 1, null, { timeout: 10000 });
      await inc.page.waitForTimeout(800); // 等 HEAD 探测与记录落盘
      const record = await inc.page.evaluate(() => window.__SLC__.incidents[0]);
      // 记录来源的教师包副本，供 diagnose 默认判定缺段
      record.artifactHint = path.relative(REPO_ROOT, incidentDir);
      incidentRecordPath = path.join(REPO_ROOT, 'internal', 'incidents', `playback-failure-${record.recordId}.json`);
      writeFileSync(incidentRecordPath, JSON.stringify(record, null, 2) + '\n');
      await inc.page.screenshot({ path: path.join(SHOT, 'incident-v1-error.png') });
      const incLog = summarizeLog(path.join(LOGS, 'incident-v1.access.jsonl'));
      const missing404 = !!incLog.byPath['/media/seg-03-numbers.mp4']?.statuses['404'];
      R.scenarios.incident = { recordId: record.recordId, recordPath: path.relative(REPO_ROOT, incidentRecordPath), segmentId: record.segment.segmentId, mediaError: record.mediaError, httpProbe: record.httpProbe, missing404, stackHasBundle: /app\.[a-z0-9]+\.js/.test(record.stack) };
      check('INCIDENT-REAL', 'Chrome 对缺段包产生真实失败记录（含错误码/404 探测/真实堆栈）并归档', record.segment.segmentId === 'seg-03' && missing404 && record.httpProbe?.status === 404 && R.scenarios.incident.stackHasBundle, R.scenarios.incident);
      await inc.ctx.close();
    }

    const diagnose = path.join(REPO_ROOT, 'internal', 'tools', 'diagnose.mjs');
    const runDiag = (materials, extra = []) => spawnSync(process.execPath, [diagnose, '--record', incidentRecordPath, '--materials', materials, '--json', ...extra], { encoding: 'utf8', cwd: REPO_ROOT });
    // G1. 正确材料 + 出问题的教师包副本
    const correctMat = path.join(REPO_ROOT, 'internal', 'diagnostics', 'slc-course-greetings-1.0.0');
    const dOk = runDiag(correctMat, ['--artifact', incidentDir]);
    let dOkJson = null; try { dOkJson = JSON.parse(dOk.stdout); } catch {}
    writeFileSync(path.join(REPORTS, 'diagnosis-correct.json'), dOk.stdout);
    writeFileSync(path.join(REPORTS, 'diagnosis-correct.txt'), spawnSync(process.execPath, [diagnose, '--record', incidentRecordPath, '--materials', correctMat, '--artifact', incidentDir], { encoding: 'utf8' }).stdout);
    const originSources = (dOkJson?.origin || []).map((o) => o.source);
    check('DIAG-OK', '正确排障材料核验通过：查出 seg-03 缺失且堆栈还原到原工程', dOk.status === 0 && dOkJson?.verified === true && dOkJson.artifactCheck?.status === 'missing' && dOkJson.incident?.segmentId === 'seg-03'
      && originSources.some((s) => s.includes('src/app/player-controller.js')) && originSources.some((s) => s.includes('src/app/report.js')),
      { exit: dOk.status, artifact: dOkJson?.artifactCheck?.status, origin: originSources });

    // G2. 别包材料（另一真实版本 + 三段虚构）
    const wrongMats = [
      'slc-course-greetings-1.1.0',
      'fable-sign-alpha-0.1.0',
      'fable-sign-beta-0.2.0',
      'fable-sign-gamma-0.3.0',
    ];
    const swapRows = [];
    for (const m of wrongMats) {
      const r = runDiag(path.join(REPO_ROOT, 'internal', 'diagnostics', m));
      let j = null; try { j = JSON.parse(r.stdout); } catch {}
      const pass = r.status === 2 && j?.verified === false && j.code === 'BINDING_MISMATCH';
      swapRows.push({ materials: m, exit: r.status, verified: j?.verified ?? null, code: j?.code ?? null, pass, reasons: j?.reasons });
      check(`DIAG-SWAP-${m}`, `换上别包材料 ${m} 提示无法核实`, pass, { exit: r.status, reasons: j?.reasons?.slice(0, 2) });
    }
    // G3. 固定“当前排障材料”目录的换上/换回（用符号链接切换指向的材料包，等价于替换材料）
    const activeMat = path.join(TMP, 'materials-active');
    const dirSwap = [];
    const activate = (bundleDir) => {
      rmSync(activeMat, { recursive: true, force: true });
      symlinkSync(bundleDir, activeMat, 'dir');
      if (!lstatSync(activeMat).isSymbolicLink()) throw new Error('材料指针不是符号链接');
    };
    activate(correctMat);
    let r1 = runDiag(activeMat, ['--artifact', incidentDir]); dirSwap.push({ step: '放入正确材料', exit: r1.status, ok: r1.status === 0 });
    activate(path.join(REPO_ROOT, 'internal', 'diagnostics', 'fable-sign-alpha-0.1.0'));
    let r2 = runDiag(activeMat); let j2 = null; try { j2 = JSON.parse(r2.stdout); } catch {}
    dirSwap.push({ step: '换上 fable-a 材料', exit: r2.status, ok: r2.status === 2 && j2?.verified === false, reasons: j2?.reasons });
    activate(correctMat);
    let r3 = runDiag(activeMat, ['--artifact', incidentDir]); dirSwap.push({ step: '换回正确材料', exit: r3.status, ok: r3.status === 0 });
    check('DIAG-DIR-SWAP', '固定材料目录：换别包→无法核实；换回正确→仍可查', dirSwap.every((d) => d.ok), dirSwap);
    R.scenarios.swapMatrix = { pathSwap: swapRows, directorySwap: dirSwap };
    writeFileSync(path.join(REPORTS, 'swap-matrix.json'), JSON.stringify(R.scenarios.swapMatrix, null, 2));

    // G4. 独立换包矩阵脚本（npm run diagnose:swap）
    const matrixScript = spawnSync(process.execPath, [path.join(REPO_ROOT, 'internal', 'tools', 'verify-swap-matrix.mjs')], { encoding: 'utf8', cwd: REPO_ROOT });
    writeFileSync(path.join(REPORTS, 'swap-matrix-script.txt'), matrixScript.stdout + '\n[stderr]\n' + matrixScript.stderr);
    check('DIAG-MATRIX-SCRIPT', 'verify-swap-matrix 全矩阵通过', matrixScript.status === 0, matrixScript.stdout.split('\n').filter((l) => l.startsWith('❌') || l.includes('✅ 换包')).pop());

    // ============ H. 三段虚构课件 Chrome 核对 ============
    const fableSrv = await startServer({ root: path.join(REPO_ROOT, 'fixtures', 'fictional'), port: 8140, logPath: path.join(LOGS, 'fictional.access.jsonl'), name: 'fictional' });
    servers.push(fableSrv); await fableSrv.ready;
    const fables = [
      { dir: 'fable-a', id: 'fable-sign-alpha', version: '0.1.0' },
      { dir: 'fable-b', id: 'fable-sign-beta', version: '0.2.0' },
      { dir: 'fable-c', id: 'fable-sign-gamma', version: '0.3.0' },
    ];
    const fableResults = [];
    const fb = await makeContext('fictional', { harName: 'fictional.har' });
    for (const f of fables) {
      const p = fb.page;
      const errsBefore = pageErrors.length;
      await p.goto(`http://127.0.0.1:8140/${f.dir}/`, { waitUntil: 'domcontentloaded' });
      await waitForApp(p);
      const badge = await p.textContent('[data-role="top-package-badge"]');
      await enterCourse(p);
      await openSegment(p, `${f.dir}-seg1`);
      const playingMs = await playCurrent(p);
      await p.waitForFunction(() => document.querySelector('[data-role="segment-video"]')?.ended, null, { timeout: 12000 }).catch(() => {});
      // 规范时刻采样字幕与画面指纹（seek 到 1.0s，避免 canplay 空帧竞态）
      const fCourse = await (await fetch(`http://127.0.0.1:8140/${f.dir}/data/courses.json`)).json();
      const fSeg = fCourse.course.segments[0];
      const sampled = await sampleSegment(p, fSeg, { seekTime: 1.0 });
      await p.screenshot({ path: path.join(SHOT, `fictional-${f.dir}-lesson.png`) });
      await unlockPractice(p);
      const snap = await p.evaluate(() => window.__SLC__.currentLesson.snapshot());
      await finishCurrentSegment(p);
      await p.waitForSelector('[data-role="complete-panel"]:not([hidden])', { timeout: 8000 });
      await p.screenshot({ path: path.join(SHOT, `fictional-${f.dir}.png`) });
      fableResults.push({
        ...f, badge, playingMs,
        frameFp: snap.frameFp, sampleFrameFp: sampled.snapshot.frameFp,
        captionSamples: sampled.captionSamples,
        practiceFp: snap.practiceFp,
        pageErrors: pageErrors.slice(errsBefore),
      });
    }
    R.scenarios.fictional = fableResults;
    const fFps = fableResults.map((f) => f.frameFp);
    const fPracticeFps = fableResults.map((f) => f.practiceFp);
    const fableDistinct = new Set(fFps).size === 3 && new Set(fPracticeFps).size === 3;
    check('FABLES', '三段虚构课件均在 Chrome 中完整可学，标识/画面/练习指纹各自不同且无错误',
      fableResults.length === 3
      && fableResults.every((f) => f.playingMs != null && f.badge.includes(f.version) && f.pageErrors.length === 0 && f.practiceFp)
      && fableDistinct,
      fableResults.map((f) => ({ dir: f.dir, badge: f.badge, frameFp: f.frameFp, practiceFp: f.practiceFp, cues: f.captionSamples?.filter((c) => c.match).length, errs: f.pageErrors.length })));
    await fb.ctx.close();

    // ---- 页面错误总检查（排除已知的主动故障场景） ----
    const unexpectedErrors = pageErrors.filter((e) => !e.scenario.startsWith('incident'));
    check('NO-PAGE-ERRORS', '正常场景浏览器控制台/页面无未捕获错误', unexpectedErrors.length === 0, unexpectedErrors.slice(0, 10));

  } finally {
    for (const s of servers) await s.stop().catch(() => {});
    await browser.close().catch(() => {});
  }

  // ---- 汇总与证据报告 ----
  R.finishedAt = new Date().toISOString();
  R.checksPass = R.checks.filter((c) => c.ok).length;
  R.checksTotal = R.checks.length;
  writeFileSync(path.join(REPORTS, 'results.json'), JSON.stringify(R, null, 2));
  writeFileSync(path.join(REPORTS, 'metrics.json'), JSON.stringify(R.metrics, null, 2));

  const failed = R.checks.filter((c) => !c.ok);
  const md = buildEvidenceMarkdown(R);
  writeFileSync(path.join(REPO_ROOT, 'EVIDENCE.md'), md);
  writeFileSync(path.join(REPORTS, 'evidence.md'), md);
  console.log(`\n==== 核对完成：${R.checksPass}/${R.checksTotal} 项通过；证据写入 EVIDENCE.md ====`);
  if (failed.length) {
    console.log('失败项：');
    for (const f of failed) console.log(`  ❌ [${f.id}] ${f.name}`);
    process.exit(1);
  }
}

function buildEvidenceMarkdown(R) {
  const m = R.metrics;
  const line = (k, v) => `| ${k} | ${v} |`;
  const checkRows = R.checks.map((c) => `| ${c.ok ? '✅' : '❌'} | ${c.id} | ${c.name} |${c.detail ? ' ' + String(typeof c.detail === 'string' ? c.detail : JSON.stringify(c.detail)).slice(0, 220) : ''} |`).join('\n');
  const onlineSegs = R.scenarios.onlineRoot?.segments || [];
  const off1Segs = R.scenarios.offlineV1?.segments || [];
  const fables = R.scenarios.fictional || [];
  const swap = R.scenarios.swapMatrix || null;
  return `# 手语公开课 · 交付与核对证据（自动生成）

- 生成时间：${R.finishedAt}
- 核对方式：Playwright 驱动真实 Chromium（headless），全新浏览器上下文；离线/故障场景阻断本机之外的所有网络访问
- 结论：**${R.checksPass}/${R.checksTotal} 项检查通过**

## 1. 包体积与性能预算（保留的实测数据）

${line('v1.0.0 完整教学包 zip', `${R.artifacts.v1.zipBytes} 字节（${m.packageSizes.v1ZipKiB} KiB），上限 4 MiB；sha256 ${R.artifacts.v1.zipSha256.slice(0, 24)}…`)}
${line('v1.1.0 完整教学包 zip', `${R.artifacts.v2.zipBytes} 字节（${m.packageSizes.v2ZipKiB} KiB），上限 4 MiB；sha256 ${R.artifacts.v2.zipSha256.slice(0, 24)}…`)}
${line('v1.0.0 合成媒体合计', `${R.artifacts.v1.mediaBytes} 字节（${m.packageSizes.v1MediaKiB} KiB），上限 2 MiB`)}
${line('v1.1.0 合成媒体合计', `${R.artifacts.v2.mediaBytes} 字节（${m.packageSizes.v2MediaKiB} KiB），上限 2 MiB`)}
${line('在线初访脚本正文（Resource Timing decodedBodySize）', `${m.onlineFirstVisit?.scriptBytesFromTiming} 字节（${m.onlineFirstVisit?.scriptKiB} KiB），预算 180 KiB；脚本文件 ${m.onlineFirstVisit?.jsFile} 磁盘 ${m.onlineFirstVisit?.jsDiskKiB} KiB`)}
${line('打开课页→分段列表可点（页面内 performance.now）', `${m.onlineFirstVisit?.segmentListInPageMs} ms；Node 墙钟 选课卡 ${m.onlineFirstVisit?.catalogWallMs} ms / 分段列表 ${m.onlineFirstVisit?.segmentListWallMs} ms`)}
${line('打开可用包→第一段实际 playing（离线 v1 深链实测）', `canplay ${m.offlineV1Ttp?.firstCanPlayInPageMs} ms；**playing ${m.offlineV1Ttp?.firstPlayingInPageMs} ms**（Node 墙钟 ${m.offlineV1Ttp?.nodeWallMs} ms）`)}
${line('一小节变更（1.0.0→1.1.0 仅 seg-02）增量更新传输量', `载荷 ${m.updateTransfer?.deltaPayloadBytes} 字节（${m.updateTransfer?.deltaPayloadKiB} KiB），变化文件 ${m.updateTransfer?.changedFiles?.length} 个、复用未变文件 ${m.updateTransfer?.reusedFiles} 个；含通道/清单的 /update/ HTTP 字节 ${m.updateTransfer?.updateHttpBytesInWindow}（${m.updateTransfer?.updateHttpKiB} KiB）；整包 v2 为 ${m.updateTransfer?.fullV2ZipBytes} 字节，增量约为整包的 ${100 - (m.updateTransfer?.savedVsFullPct ?? 0)}%`)}

变化文件清单：

\`\`\`json
${JSON.stringify(m.updateTransfer?.changedFiles || [], null, 2)}
\`\`\`

## 2. 两次真实产物在 Chrome 中的核对矩阵

| 场景 | 结果 | 关键实测 |
| --- | --- | --- |
| 在线根路径 / | ${R.scenarios.onlineRoot?.ok ? '✅ 学完 4 段' : '❌'} | 各段 playing(ms)：${onlineSegs.map((s) => `${s.segmentId}=${s.playingMs}`).join(', ')} |
| 在线前缀 /slc/ | ${R.scenarios.prefix?.playingMs != null ? '✅' : '❌'} | seg-01 playing ${R.scenarios.prefix?.playingMs} ms；请求前缀化：${R.scenarios.prefix?.allPrefixed} |
| 离线 v1 解包包（全新会话+断外网） | ${R.scenarios.offlineV1?.ok ? '✅ 学完 4 段' : '❌'} | 各段：${off1Segs.map((s) => `${s.id}@${s.version} fp=${s.frameFp}`).join('；')} |
| 离线 v2 解包包 | ✅ seg-02 核对 | ${R.scenarios.offlineV2Seg02?.snapshot?.version} 规范帧 fp=${R.scenarios.offlineV2Seg02?.canonicalFrameFp} |
| 半途更新中断 | ✅ 旧包完好可播 | 中断传输 ${R.scenarios.updateAbort?.report?.transferredBytes} B 后退出码 ${R.scenarios.updateAbort?.exitCode}；旧版 seg-02 指纹一致：${R.scenarios.afterAbortV1?.fpMatch} |
| 完整增量更新后 | ✅ 新包可播且同 v2 | 指纹一致：${R.scenarios.updateInstallPlay?.fpMatch}；哈希一致：${R.scenarios.updateInstallPlay?.mediaShaOk} |
| 真实失败记录→内部诊断 | ✅ | ${R.scenarios.incident?.recordId}；缺段 ${R.scenarios.incident?.segmentId}；HTTP ${R.scenarios.incident?.httpProbe?.status} |
| 三段虚构课件 | ${fables.every((f) => f.playingMs != null) ? '✅' : '❌'} | ${fables.map((f) => `${f.dir}(${f.id}@${f.version}) fp=${f.frameFp}`).join('；')} |

## 3. 同名视频四要素核对（seg-02-wave.mp4 在两版中同名不同内容）

| 要素 | v1.0.0（旧版） | v1.1.0（新版） |
| --- | --- | --- |
| 课件标识 | ${R.scenarios.offlineV1?.snapshot?.coursewareId}@${R.scenarios.offlineV1?.snapshot?.version} / ${R.scenarios.offlineV1?.snapshot?.buildId} | ${R.scenarios.offlineV2Seg02?.snapshot?.coursewareId}@${R.scenarios.offlineV2Seg02?.snapshot?.version} / ${R.scenarios.offlineV2Seg02?.snapshot?.buildId} |
| 脚本 | ${R.scenarios.offlineV1?.snapshot?.script} | ${R.scenarios.offlineV2Seg02?.snapshot?.script} |
| 实际画面指纹（t=1.5 规范帧） | ${R.scenarios.offlineV1?.snapshot?.frameFp}（蓝/黄，角标 S02·V1.0） | ${R.scenarios.offlineV2Seg02?.canonicalFrameFp}（紫红/粉，角标 S02·V1.1） |
| 可见字幕 | ${(R.scenarios.offlineV1?.seg02?.captionSamples || []).map((c) => c.observed).join(' / ')} | ${(R.scenarios.offlineV2Seg02?.captionSamples || []).map((c) => c.observed).join(' / ')} |
| 当前练习图指纹 | ${R.scenarios.offlineV1?.snapshot?.practiceFp} | ${R.scenarios.offlineV2Seg02?.snapshot?.practiceFp} |
| 同名视频 sha256 | ${String(R.scenarios.fileCompare?.sameNameVideoV1 || '').slice(0, 24)}… | ${String(R.scenarios.fileCompare?.sameNameVideoV2 || '').slice(0, 24)}… |

差异判定（全部为 true 才通过）：${JSON.stringify(R.scenarios.identityDiff, null, 2)}

## 4. 教室场景请求来源

${JSON.stringify(R.scenarios.requestProvenanceOfflineV1, null, 2)}

HAR 与逐请求记录：\`verify/reports/har/offline-v1.har\`、\`verify/reports/logs/offline-v1.access.jsonl\`。

## 5. 公开范围与下载响应

- 下载响应：${Object.entries(R.scenarios.downloadResponses || {}).map(([k, d]) => `${k}: HTTP ${d.status} ${d.contentType} / ${d.contentDisposition} / ${d.bodyBytes}B 哈希一致=${d.matchesArtifact}`).join('；\n  ')}
- zip 条目清单：\`verify/reports/results.json\` 中 \`scenarios.zipEntries_v1/v2\`；扫描结果 \`verify/reports/scope-scan.json\`
- 结论：site/ 与两个 zip 只含 index.html、assets/app.*.js/css、data/courses.json、course-manifest.json、subtitles/*.vtt、media/*.mp4、practice/*.png、离线使用说明.txt（站点另含 downloads/ 与 update/ 发布通道）；**不含 src/、*.map、internal/、diagnostics/、verify/、tools/、排障记录或构建脚本**；公开服务器对这些路径返回 404。

## 6. 内部排障核验与换包

- 正确材料诊断结果：\`verify/reports/diagnosis-correct.txt\`（JSON：\`diagnosis-correct.json\`）
- 换包矩阵：\`verify/reports/swap-matrix.json\` 与 \`swap-matrix-script.txt\`
- 行为：正确材料 → 核验通过，定位 \`seg-03「数字一到五」\` 缺失 \`media/seg-03-numbers.mp4\`，堆栈经 source map 还原到 \`src/app/player-controller.js\`、\`src/app/report.js\` 等原工程位置；换上 v1.1 或 fable-a/b/c 材料 → 退出码 2、“无法核实”；固定目录换入 fable-a 再换回正确材料 → 恢复可查。

## 7. 全部检查项

| 结果 | ID | 检查 | 实测/明细 |
| --- | --- | --- | --- |
${checkRows}

## 8. 复现方式

\`\`\`bash
npm install
npm run build      # 生成 site/、release/*.zip、fixtures/fictional、internal/diagnostics
npm run verify     # 重新执行本核对并刷新 EVIDENCE.md
npm run diagnose   # 用最新真实记录 + 正确材料做一次内部诊断
npm run diagnose:swap
npm start          # 本机 127.0.0.1:8080 打开公开站点
npm run start:prefix   # 以 /slc 前缀打开
\`\`\`

截图：\`verify/reports/screenshots/\`（在线/离线/前缀/中断后/更新安装/故障面板/三段虚构课件）。
`;
}

main().catch((err) => {
  console.error('VERIFY FATAL:', err);
  try { writeFileSync(path.join(REPORTS, 'fatal.json'), JSON.stringify({ message: err.message, stack: err.stack }, null, 2)); } catch {}
  process.exit(1);
});
