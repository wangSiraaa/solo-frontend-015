import { chromium } from 'playwright';
import os from 'node:os';
import path from 'node:path';

const LIB = [
  path.join(os.homedir(), '.local/chrome-libs/root/usr/lib/aarch64-linux-gnu'),
  path.join(os.homedir(), '.local/chrome-libs/root/lib/aarch64-linux-gnu'),
].join(':');

const browser = await chromium.launch({ headless: true, env: { ...process.env, LD_LIBRARY_PATH: LIB } });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto('http://127.0.0.1:8090/', { waitUntil: 'networkidle' });
await page.waitForSelector('[data-role="course-card"]', { timeout: 10000 });
console.log('catalog badge:', await page.textContent('[data-role="top-package-badge"]'));
await page.click('[data-role="enter-course"]');
await page.waitForSelector('[data-role="segment-row"]', { timeout: 5000 });
const segRows = await page.$$eval('[data-role="segment-row"]', (els) => els.map((e) => e.dataset.segmentId));
console.log('segments:', segRows);
await page.click('[data-role="enter-segment"][data-segment-id="seg-01"]');
await page.waitForSelector('[data-role="segment-video"]', { timeout: 5000 });
await page.waitForFunction(() => window.__SLC__?.metrics?.firstCanPlayAt != null, null, { timeout: 15000 });
console.log('canplay ms(nav):', await page.evaluate(() => Math.round(window.__SLC__.metrics.firstCanPlayAt)));
await page.click('[data-role="segment-video"]'); // click video to play (controls)
// use the play API via runtime instead for reliability
await page.evaluate(() => window.__SLC__.currentLesson.playFirst());
await page.waitForFunction(() => window.__SLC__?.metrics?.firstPlayingAt != null, null, { timeout: 15000 });
console.log('playing ms(nav):', await page.evaluate(() => Math.round(window.__SLC__.metrics.firstPlayingAt)));
await page.waitForTimeout(1200);
const snap = await page.evaluate(() => window.__SLC__.currentLesson.snapshot());
console.log('snapshot:', JSON.stringify(snap, null, 1));
const cue = await page.textContent('[data-role="caption-line"]');
console.log('caption now:', JSON.stringify(cue));
await page.waitForFunction(() => window.__SLC__.currentLesson?.snapshot?.() && document.querySelector('[data-role="prompt-card"]').classList.contains('locked') === false, null, { timeout: 12000 });
console.log('prompt unlocked after ended');
await page.click('[data-role="ack-all"]');
await page.click('[data-role="unlock-practice"]');
await page.waitForSelector('[data-role="practice-img"]:not([hidden])', { timeout: 5000 });
await page.waitForFunction(() => { const i = document.querySelector('[data-role="practice-img"]'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
console.log('practice fp:', await page.textContent('[data-role="id-practice-fp"]'));
await page.screenshot({ path: '/tmp/smoke-lesson.png', fullPage: true });
console.log('ERRORS:', errors.length ? errors : 'none');
await browser.close();
