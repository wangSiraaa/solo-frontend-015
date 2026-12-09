/** Playwright 场景共用流程：阻断本机之外访问、顺序学习、字幕与画面指纹采样。 */

export function blockExternal(context) {
  return context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.protocol === 'data:' || u.protocol === 'blob:') {
      return route.continue();
    }
    return route.abort();
  });
}

export async function waitForApp(page) {
  await page.waitForSelector('[data-role="course-card"], [data-role="boot-error"]', { timeout: 15000 });
  const err = await page.$('[data-role="boot-error"]');
  if (err) throw new Error('应用启动失败：' + (await page.textContent('[data-role="boot-error"]')));
}

export async function enterCourse(page, courseId) {
  await page.click('[data-role="enter-course"]');
  await page.waitForSelector('[data-role="segment-row"]', { timeout: 10000 });
  if (courseId) {
    const ok = await page.$(`[data-role="segment-list"]`);
    if (!ok) throw new Error('分段列表未渲染');
  }
}

export async function openSegment(page, segmentId) {
  await page.click(`[data-role="enter-segment"][data-segment-id="${segmentId}"]`);
  await page.waitForSelector('[data-role="segment-video"]', { timeout: 10000 });
  await page.waitForFunction(() => window.__SLC__?.currentLesson != null, null, { timeout: 10000 });
}

/** 播放当前分段并等待真正进入 playing；返回本次 playing 的页面内时间戳（nav 相对 ms）。 */
export async function playCurrent(page, { timeout = 20000 } = {}) {
  await page.waitForSelector('[data-role="segment-video"]', { timeout });
  // 每次调用都在“当前”视频元素上挂一次性 playing 标记，避免复用页面级首次指标
  await page.evaluate(() => {
    const v = document.querySelector('[data-role="segment-video"]');
    window.__segPlayingAt = null;
    if (v) v.addEventListener('playing', () => { window.__segPlayingAt = Math.round(performance.now()); }, { once: true });
  });
  const errored = await page.$('[data-role="video-error"]:not([hidden])');
  if (errored) throw new Error('视频在播放前即报错：' + (await page.textContent('[data-role="video-error"]')));
  // 真实用户手势点击视频区域，再以运行时 play() 兜底（合成媒体无音轨，允许自动播放）
  await page.click('[data-role="segment-video"]', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => window.__SLC__.currentLesson.playFirst()).catch(() => {});
  await page.waitForFunction(
    () => window.__segPlayingAt != null || !!document.querySelector('[data-role="video-error"]:not([hidden])'),
    null, { timeout },
  );
  const errBox = await page.$('[data-role="video-error"]:not([hidden])');
  if (errBox) throw new Error('视频播放失败：' + (await page.textContent('[data-role="video-error"]')));
  return await page.evaluate(() => window.__segPlayingAt);
}

/**
 * 采样某分段的可见字幕：逐条跳到 cue 中点读取 DOM 字幕；
 * 并在固定时刻取画面指纹与身份快照。
 */
export async function sampleSegment(page, segment, { seekTime = 1.5 } = {}) {
  const samples = [];
  const cues = segment.cues || [];
  for (const cue of cues) {
    const t = Math.min((cue.start + cue.end) / 2, (segment.durationSec || 3) - 0.1);
    await page.evaluate((tt) => {
      const v = document.querySelector('[data-role="segment-video"]');
      if (v) v.currentTime = tt;
    }, t);
    await page.waitForTimeout(180);
    const text = await page.textContent('[data-role="caption-line"]').catch(() => '');
    samples.push({ expected: cue.text, observed: (text || '').trim(), match: (text || '').trim() === cue.text });
  }
  // 固定画面时刻取指纹
  await page.evaluate((tt) => {
    const v = document.querySelector('[data-role="segment-video"]');
    if (v) v.currentTime = tt;
  }, seekTime);
  await page.waitForTimeout(350);
  const snap = await page.evaluate(() => window.__SLC__.currentLesson.snapshot());
  return { captionSamples: samples, snapshot: snap };
}

/** 顺序解锁到练习图并等待图片加载完成（视频需已 ended，或用“我已看完”兜底）。 */
export async function unlockPractice(page) {
  const promptUnlocked = async () => page.evaluate(() => !document.querySelector('[data-role="prompt-card"]').classList.contains('locked'));
  if (!(await promptUnlocked())) {
    await page.waitForTimeout(400);
    if (!(await promptUnlocked())) {
      await page.click('[data-role="mark-video-watched"]').catch(() => {});
    }
  }
  await page.waitForFunction(() => !document.querySelector('[data-role="prompt-card"]').classList.contains('locked'), null, { timeout: 8000 });
  await page.click('[data-role="ack-all"]');
  await page.waitForFunction(() => !document.querySelector('[data-role="unlock-practice"]').disabled, null, { timeout: 5000 });
  await page.click('[data-role="unlock-practice"]');
  await page.waitForSelector('[data-role="practice-img"]:not([hidden])', { timeout: 8000 });
  await page.waitForFunction(() => {
    const i = document.querySelector('[data-role="practice-img"]');
    return i && i.complete && i.naturalWidth > 0;
  }, null, { timeout: 10000 });
  await page.waitForFunction(() => !document.querySelector('[data-role="finish-segment"]').disabled, null, { timeout: 5000 });
}

/** 点击“完成本段/进入下一段”。 */
export async function finishCurrentSegment(page) {
  await page.click('[data-role="finish-segment"]');
}

/**
 * 确定性地采集规范帧指纹：暂停视频、seek 到 t、等待 seeked 与指纹刷新，
 * 返回身份卡上的画面指纹。用于跨包比较同名视频的“实际画面”。
 */
export async function canonicalFrameFp(page, t = 1.5) {
  await page.evaluate((tt) => new Promise((resolve) => {
    const v = document.querySelector('[data-role="segment-video"]');
    if (!v) return resolve();
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      v.removeEventListener('seeked', done);
      setTimeout(resolve, 260); // 等 seeked 回调中的指纹绘制与身份卡更新
    };
    v.addEventListener('seeked', done);
    v.pause();
    try { v.currentTime = tt; } catch { /* noop */ }
    setTimeout(done, 2500); // 兜底
  }), t);
  return await page.evaluate(() => window.__SLC__.currentLesson.snapshot().frameFp);
}

/** 完成当前分段的 提示→练习→完成 顺序操作。 */
export async function completeCurrentSegment(page) {
  await unlockPractice(page);
  await finishCurrentSegment(page);
}

/** 从分段列表开始顺序学完整个课程（真实 UI 流程）。 */
export async function runGuidedLesson(page, segments, { onSegment } = {}) {
  const results = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    // 若不在该分段页，从分段列表进入（首次由调用方停在列表；后续由 finish 自动跳转）
    const currentId = await page.evaluate(() => window.__SLC__?.currentLesson?.segmentId || null);
    if (currentId !== seg.id) {
      const onList = await page.$('[data-role="segment-list"]');
      if (onList) await openSegment(page, seg.id);
      else {
        await page.goto(page.url().split('#')[0] + `#/course/slc-greetings/segment/${seg.id}`);
        await page.waitForSelector('[data-role="segment-video"]', { timeout: 10000 });
      }
    }
    const playingMs = await playCurrent(page);
    // 等视频自然结束（短合成视频）
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-role="segment-video"]');
      return v && v.ended;
    }, null, { timeout: 15000 }).catch(() => {});
    const sampled = seg.id === 'seg-02' ? await sampleSegment(page, seg) : null;
    // 此时画面停在规范采样时刻，先回调截图（视频+身份卡）
    await onSegment?.(seg.id, { sampled, phase: 'sampled' });
    // 继续走完提示与练习，使练习图指纹进入身份快照
    await unlockPractice(page);
    const snap = await page.evaluate(() => window.__SLC__.currentLesson.snapshot());
    results.push({ segmentId: seg.id, playingMs, snapshot: snap, seg02: sampled });
    await onSegment?.(seg.id, { snap, sampled, phase: 'done' });
    if (i < segments.length - 1) {
      await finishCurrentSegment(page);
      await page.waitForFunction((id) => window.__SLC__?.currentLesson?.segmentId === id, segments[i + 1].id, { timeout: 10000 });
      await page.waitForSelector('[data-role="segment-video"]', { timeout: 10000 });
    } else {
      await finishCurrentSegment(page);
      await page.waitForSelector('[data-role="complete-panel"]:not([hidden])', { timeout: 10000 });
    }
  }
  return results;
}

export async function collectRequests(page) {
  // 由调用方在 context 上记录；这里提供 HAR 之外的便捷汇总钩子占位
  return [];
}
