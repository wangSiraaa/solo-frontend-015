import { chromium } from 'playwright';
import os from 'node:os';
import path from 'node:path';

const LIB = [
  path.join(os.homedir(), '.local/chrome-libs/root/usr/lib/aarch64-linux-gnu'),
  path.join(os.homedir(), '.local/chrome-libs/root/lib/aarch64-linux-gnu'),
].join(':');

const browser = await chromium.launch({ headless: true, env: { ...process.env, LD_LIBRARY_PATH: LIB } });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN' })).newPage();
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message, '\n', e.stack?.split('\n').slice(0, 6).join('\n')));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE.ERROR:', m.text()); });

await page.goto('http://127.0.0.1:8090/#/course/slc-greetings/segment/seg-01', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
console.log('hash:', await page.evaluate(() => location.hash));
console.log('view host children:', await page.evaluate(() => document.querySelector('#view-host')?.children.length));
console.log('body snippet:', (await page.evaluate(() => document.querySelector('#view-host')?.innerText?.slice(0, 600))));
const videoCount = await page.$$eval('video', (els) => els.length);
console.log('video count:', videoCount);
await page.screenshot({ path: '/tmp/debug-lesson.png', fullPage: true });
await browser.close();
