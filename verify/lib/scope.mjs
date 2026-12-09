/** 公开范围核对：检查站点目录与教学包 zip 条目/内容是否泄漏构建前源码或排障材料。 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ZIPTOOL = path.join(REPO_ROOT, 'verify', 'lib', 'ziptool.py');

export function zipList(zipPath) {
  const out = execFileSync('python3', [ZIPTOOL, 'list', zipPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(out);
}

export function zipExtract(zipPath, dest) {
  return JSON.parse(execFileSync('python3', [ZIPTOOL, 'extract', zipPath, dest], { encoding: 'utf8' }));
}

/** 禁止出现在公开产物中的路径模式（构建前源码/内部排障/验证工具/依赖）。 */
const FORBIDDEN_PATH = [
  /(^|\/)src(\/|$)/,
  /(^|\/)internal(\/|$)/,
  /(^|\/)diagnostics(\/|$)/,
  /(^|\/)verify(\/|$)/,
  /(^|\/)tools(\/|$)/,
  /(^|\/)fixtures(\/|$)/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /\.map$/,
  /diagnostic-manifest/,
  /package-manifest\.json/,
  /registry\.json$/,
  /incident/,
  /troubleshoot/i,
  /排障/,
  /sourcemap/i,
  /\.py$/,
  /zipdir/,
  /update-package/,
];

const TEXT_EXT = new Set(['.html', '.js', '.css', '.json', '.vtt', '.txt', '.svg']);
const FORBIDDEN_CONTENT = [
  /src\/app\//,
  /internal\/diagnostics/,
  /diagnostic-manifest\.json/,
  /bindingSig/,
  /slc-diagnostic-materials/,
  /SourceMapConsumer/,
  /sourceMappingURL/,
  /verify-swap-matrix/,
];

export function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

/** 扫描一个已解包的公开产物目录。 */
export function scanPublicTree(rootDir, label) {
  const pathViolations = [];
  const contentViolations = [];
  const files = walkFiles(rootDir);
  for (const full of files) {
    const rel = path.relative(rootDir, full).split(path.sep).join('/');
    for (const re of FORBIDDEN_PATH) {
      if (re.test(rel)) pathViolations.push({ file: rel, rule: re.toString() });
    }
    const ext = path.extname(full).toLowerCase();
    if (TEXT_EXT.has(ext)) {
      const text = readFileSync(full, 'utf8');
      for (const re of FORBIDDEN_CONTENT) {
        if (re.test(text)) contentViolations.push({ file: rel, rule: re.toString() });
      }
    }
  }
  return { label, root: rootDir, fileCount: files.length, pathViolations, contentViolations, clean: pathViolations.length === 0 && contentViolations.length === 0 };
}

/** 扫描 zip 条目名（不解包也能查公开范围）。 */
export function scanZipEntries(entries, label) {
  const pathViolations = [];
  for (const e of entries) {
    for (const re of FORBIDDEN_PATH) {
      if (re.test(e.name)) pathViolations.push({ file: e.name, rule: re.toString() });
    }
  }
  return { label, entryCount: entries.length, pathViolations, clean: pathViolations.length === 0 };
}
