#!/usr/bin/env node
/**
 * 排障材料换包矩阵：对最新一条真实失败记录，依次用
 * 正确课件材料 / 另一真实版本材料 / 三段虚构课件材料 运行 diagnose。
 * 预期：只有正确材料“核验通过”，其余一律“无法核实”（退出码 2）。
 * 主验证脚本 verify/run-verify.mjs 会在生成新记录后调用本脚本。
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const INC_DIR = path.join(REPO_ROOT, 'internal', 'incidents');
const DIAG_DIR = path.join(REPO_ROOT, 'internal', 'diagnostics');

function newestIncident() {
  const files = readdirSync(INC_DIR).filter((f) => f.endsWith('.json'))
    .map((f) => ({ f, m: statSync(path.join(INC_DIR, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  if (!files.length) {
    console.error('尚无失败记录，请先运行 npm run verify 生成真实记录。');
    process.exit(4);
  }
  return path.join(INC_DIR, files[0].f);
}

const recordPath = newestIncident();
const record = JSON.parse(readFileSync(recordPath, 'utf8'));
const correctBundle = `${record.courseware.coursewareId}-${record.courseware.version}`;

const bundles = readdirSync(DIAG_DIR)
  .filter((d) => existsSync(path.join(DIAG_DIR, d, 'diagnostic-manifest.json')))
  .sort();

const rows = [];
let allPass = true;
for (const b of bundles) {
  const isCorrect = b === correctBundle;
  const args = [path.join(REPO_ROOT, 'internal', 'tools', 'diagnose.mjs'),
    '--record', recordPath, '--materials', path.join(DIAG_DIR, b), '--json'];
  // 正确材料额外带上出问题的教师包副本（若存在）以判定缺失
  const artifact = path.join(REPO_ROOT, 'verify', 'tmp', 'incident-v1');
  if (isCorrect && existsSync(artifact)) args.push('--artifact', artifact);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  let parsed = null;
  try { parsed = JSON.parse(r.stdout); } catch { /* 非 JSON */ }
  const expected = isCorrect ? 0 : 2;
  const pass = r.status === expected && (isCorrect ? parsed?.verified === true : parsed?.verified === false);
  if (!pass) allPass = false;
  rows.push({
    materials: b,
    role: isCorrect ? '正确材料' : '别包材料',
    exitCode: r.status,
    expectedExit: expected,
    verified: parsed?.verified ?? null,
    code: parsed?.code ?? null,
    pass,
  });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${b.padEnd(38)} ${isCorrect ? '正确' : '别包'} exit=${r.status}(期望${expected}) ${parsed?.code || ''}`);
}

console.log('\n换包矩阵结果：');
console.table(rows);
console.log(allPass ? '✅ 换包核验行为符合预期：别包材料均提示无法核实，正确材料可查。' : '❌ 存在不符合预期的结果。');
process.exit(allPass ? 0 : 1);
