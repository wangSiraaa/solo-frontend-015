/** Chrome/Playwright 运行环境：复用用户态解压的 Chromium 依赖库（无 root 环境）。 */
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';

const LIB_DIRS = [
  path.join(os.homedir(), '.local/chrome-libs/root/usr/lib/aarch64-linux-gnu'),
  path.join(os.homedir(), '.local/chrome-libs/root/lib/aarch64-linux-gnu'),
];

export function chromeEnv() {
  const ld = LIB_DIRS.filter((d) => existsSync(d)).join(':');
  return { ...process.env, ...(ld ? { LD_LIBRARY_PATH: ld } : {}) };
}

export const CHROME_LD_PATH = LIB_DIRS.filter((d) => existsSync(d)).join(':');
