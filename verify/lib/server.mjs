/** 启动/管理本仓库零依赖静态服务器（每个场景一个实例，产出 JSONL 访问日志）。 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function startServer({ root, port, base = '', logPath = null, name = 'server' }) {
  const args = [path.join(REPO_ROOT, 'src/server/static-server.mjs'), '--root', root, '--port', String(port), '--host', '127.0.0.1'];
  if (base) args.push('--base', base);
  if (logPath) {
    mkdirSync(path.dirname(logPath), { recursive: true });
    args.push('--log', logPath);
  }
  const proc = spawn(process.execPath, args, {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  proc.stdout.on('data', (d) => { stdout += d.toString(); });
  proc.stderr.on('data', (d) => { stdout += d.toString(); });

  const url = `http://127.0.0.1:${port}${base || ''}/`;
  const ready = new Promise((resolve, reject) => {
    const deadline = Date.now() + 15000;
    const timer = setInterval(async () => {
      if (proc.killed || proc.exitCode != null) {
        clearInterval(timer);
        reject(new Error(`[${name}] 服务器进程提前退出: ${stdout.slice(-500)}`));
        return;
      }
      try {
        const res = await fetch(url, { method: 'GET' });
        if (res.ok || res.status === 404) {
          clearInterval(timer);
          resolve();
        }
      } catch { /* 尚未就绪 */ }
      if (Date.now() > deadline) {
        clearInterval(timer);
        reject(new Error(`[${name}] 服务器就绪超时: ${url}\n${stdout.slice(-800)}`));
      }
    }, 150);
  });

  return {
    name, port, base, url, logPath, proc,
    ready: ready.then(() => ({ url, logPath })),
    async stop() {
      if (proc.exitCode == null) {
        proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 300));
        if (proc.exitCode == null) proc.kill('SIGKILL');
      }
    },
  };
}
