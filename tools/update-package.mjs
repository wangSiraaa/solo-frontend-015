#!/usr/bin/env node
/**
 * 教师侧课件增量更新器（工具脚本，不属于公开发布产物）。
 *
 * 设计要点（对应“新版下载可能中断，旧版仍可完整播放；新版材料到齐才能开课”）：
 *  - 当前正在使用的包目录 --current 全程只读，绝不原地修改；
 *  - 新版先组装到 --out：未变化文件按清单哈希复用，变化/新增文件下载到 .part 临时文件，
 *    校验 sha256 通过后才就位；
 *  - 任一下载中断（或 --abort-after-bytes 模拟中断）立即以非零码退出，
 *    --out 不完整、不可用，--current 原封不动，教师继续用旧版上课；
 *  - 全部文件就位且哈希校验通过后，写入新版 course-manifest.json，更新才算完成。
 *
 * 用法：
 *   node tools/update-package.mjs --base http://127.0.0.1:8110 \
 *        --current verify/tmp/classroom-v1 --out verify/tmp/teacher-v1.1.0 \
 *        [--abort-after-bytes 40000] [--json]
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, copyFileSync, createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const a = { json: false, abortAfterBytes: null };
  for (let i = 2; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--json') a.json = true;
    else if (t === '--base') a.base = argv[++i];
    else if (t.startsWith('--base=')) a.base = t.slice(7);
    else if (t === '--current') a.current = argv[++i];
    else if (t.startsWith('--current=')) a.current = t.slice(10);
    else if (t === '--out') a.out = argv[++i];
    else if (t.startsWith('--out=')) a.out = t.slice(6);
    else if (t === '--abort-after-bytes') a.abortAfterBytes = Number(argv[++i]);
    else if (t.startsWith('--abort-after-bytes=')) a.abortAfterBytes = Number(t.slice(20));
  }
  if (!a.base || !a.current || !a.out) {
    console.error('用法: update-package.mjs --base <站点> --current <旧包目录> --out <新包目录> [--abort-after-bytes N] [--json]');
    process.exit(6);
  }
  a.current = path.isAbsolute(a.current) ? a.current : path.join(REPO_ROOT, a.current);
  a.out = path.isAbsolute(a.out) ? a.out : path.join(REPO_ROOT, a.out);
  return a;
}

const sha256Buf = (buf) => createHash('sha256').update(buf).digest('hex');
const sha256File = (p) => sha256Buf(readFileSync(p));

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

/** 下载文件到 dest，带总字节预算中断；返回实际字节数。 */
async function downloadWithBudget(url, dest, budget) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  mkdirSync(path.dirname(dest), { recursive: true });
  const part = dest + '.part';
  let bytes = 0;
  let aborted = false;
  const hash = createHash('sha256');
  await pipeline(
    res.body,
    async function* (source) {
      for await (const chunk of source) {
        bytes += chunk.length;
        hash.update(chunk);
        if (budget != null && bytes >= budget) {
          aborted = true;
          throw new Error('SIMULATED_INTERRUPT');
        }
        yield chunk;
      }
    },
    createWriteStream(part),
  ).catch((err) => {
    if (aborted || err.message === 'SIMULATED_INTERRUPT') {
      const e = new Error(`下载中断（已传输 ${bytes} 字节，达到模拟阈值）`);
      e.interrupted = true; e.bytes = bytes;
      throw e;
    }
    throw err;
  });
  return { bytes, sha256: hash.digest('hex'), part };
}

async function main() {
  const args = parseArgs(process.argv);
  const log = (obj) => { if (args.json) process.stderr.write(JSON.stringify(obj) + '\n'); else console.log(JSON.stringify(obj)); };

  const currentManifestPath = path.join(args.current, 'course-manifest.json');
  if (!existsSync(currentManifestPath)) {
    console.error(`当前包缺少 course-manifest.json: ${currentManifestPath}`);
    process.exit(6);
  }
  const currentManifest = JSON.parse(readFileSync(currentManifestPath, 'utf8'));
  const currentMap = new Map(currentManifest.files.map((f) => [f.path, f]));

  const channel = await fetchJson(`${args.base.replace(/\/$/, '')}/update/channel.json`);
  const release = channel.releases.find((r) => r.version === channel.latest) || channel.releases[channel.releases.length - 1];
  const newManifest = await fetchJson(`${args.base.replace(/\/$/, '')}/${release.manifest}`);
  const filesRoot = `${args.base.replace(/\/$/, '')}/${release.filesRoot}`;

  rmSync(args.out, { recursive: true, force: true });
  mkdirSync(args.out, { recursive: true });

  const report = {
    ok: false,
    fromVersion: currentManifest.version,
    toVersion: newManifest.version,
    transferredBytes: 0,
    transferredFiles: [],
    reusedFiles: 0,
    startedAt: new Date().toISOString(),
  };

  // 预算按“本次更新总传输量”计：把 abort 阈值换算为累计字节
  let cumulative = 0;
  try {
    for (const f of newManifest.files) {
      const dest = path.join(args.out, f.path);
      const cur = currentMap.get(f.path);
      const currentHasSame = cur && cur.sha256 === f.sha256 && existsSync(path.join(args.current, f.path));
      if (currentHasSame) {
        // 未变化：从当前包复用（硬链接优先，失败则复制）
        mkdirSync(path.dirname(dest), { recursive: true });
        try { copyFileSync(path.join(args.current, f.path), dest); } catch { copyFileSync(path.join(args.current, f.path), dest); }
        report.reusedFiles += 1;
        continue;
      }
      // 变化/新增：下载（预算为全局累计阈值）
      const remainingBudget = args.abortAfterBytes != null ? Math.max(0, args.abortAfterBytes - cumulative) : null;
      const url = `${filesRoot}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
      const dl = await downloadWithBudget(url, dest, remainingBudget);
      cumulative += dl.bytes;
      report.transferredBytes += dl.bytes;
      const part = dest + '.part';
      if (dl.sha256 !== f.sha256) {
        rmSync(part, { force: true });
        throw new Error(`文件校验失败：${f.path} 期望 ${f.sha256.slice(0, 12)} 实际 ${dl.sha256.slice(0, 12)}`);
      }
      // 校验通过才原子就位
      rmSync(dest, { force: true });
      mkdirSync(path.dirname(dest), { recursive: true });
      copyFileSync(part, dest);
      rmSync(part, { force: true });
      report.transferredFiles.push({ path: f.path, bytes: f.size, sha256: f.sha256 });
      log({ stage: 'file-ok', path: f.path, bytes: f.size });
    }

    // 全部文件就位后再次逐一校验，并写入新版清单（“材料到齐”的激活条件）
    for (const f of newManifest.files) {
      const p = path.join(args.out, f.path);
      if (!existsSync(p)) throw new Error(`缺少就位文件: ${f.path}`);
      if (sha256File(p) !== f.sha256) throw new Error(`最终校验失败: ${f.path}`);
    }
    writeFileSync(path.join(args.out, 'course-manifest.json'), JSON.stringify(newManifest, null, 2) + '\n');
    report.ok = true;
    report.finishedAt = new Date().toISOString();
    const summary = { ...report, message: `更新完成：${report.fromVersion} -> ${report.toVersion}，传输 ${report.transferredBytes} 字节（${report.transferredFiles.length} 个变化文件），复用 ${report.reusedFiles} 个未变化文件。` };
    if (args.json) console.log(JSON.stringify(summary));
    else console.log(summary.message);
    process.exit(0);
  } catch (err) {
    report.ok = false;
    report.error = err.message;
    report.interrupted = !!err.interrupted;
    report.transferredBytes = cumulative;
    report.failedAt = new Date().toISOString();
    if (args.json) console.log(JSON.stringify(report));
    else console.error(`更新未完成：${err.message}。当前使用的旧包 ${currentManifest.version} 未被改动，仍可完整上课；请重试更新。`);
    process.exit(err.interrupted ? 10 : 1);
  }
}

main();
