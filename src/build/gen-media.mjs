/**
 * 生成全部合成媒体到 media-build/store（构建中间产物，不直接发布）。
 * 不变的分段按逻辑文件名去重生成一次；seg-02 的两个版本分别生成，
 * 保证 v1.0.0 / v1.1.0 中同名文件 seg-02-wave.* 内容不同、其余文件逐字节相同。
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEGMENTS, RELEASES, resolveSegment, COURSEWARE_ID } from './content.mjs';
import { renderVideo, renderPractice, STORE_DIR, FONT_PATH } from './media-draw.mjs';
import { videoKey, practiceKey } from './media-keys.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
mkdirSync(STORE_DIR, { recursive: true });

// 确保构建用中文字体存在（缺失时从 Noto CJK 官方源下载；仅构建期使用，不进任何产物）
if (!existsSync(FONT_PATH)) {
  console.log('[media] 未找到中文字体，下载 Noto Sans CJK SC …');
  mkdirSync(path.dirname(FONT_PATH), { recursive: true });
  const urls = [
    'https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf',
    'https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf',
  ];
  let ok = false;
  for (const u of urls) {
    try {
      const res = await fetch(u);
      if (res.ok) {
        writeFileSync(FONT_PATH, Buffer.from(await res.arrayBuffer()));
        ok = true;
        break;
      }
    } catch (e) { console.warn('[media] 字体下载失败:', u, e.message); }
  }
  if (!ok) throw new Error('无法获取中文字体，请手动放置到 tools/fonts/NotoSansSC-Regular.otf');
}

const index = { videos: {}, practices: {} };

for (const release of RELEASES) {
  const version = release.version;
  for (const segDef of SEGMENTS) {
    const seg = resolveSegment(segDef, version);

    // 视频：仅当该 key 尚未生成
    const vKey = videoKey(segDef, version);
    if (!index.videos[vKey]) {
      const out = await renderVideo({ key: vKey, spec: seg.mediaSpec });
      index.videos[vKey] = path.relative(REPO_ROOT, out);
      console.log(`[media] video  ${vKey}.mp4  <- ${seg.mediaSpec.kind} ${seg.mediaSpec.frames} frames`);
    }

    // 练习图
    const pKey = practiceKey(segDef, version);
    if (!index.practices[pKey]) {
      const badgeText = segDef.variants ? version : seg.code;
      const out = renderPractice({
        key: pKey,
        practice: seg.practice,
        segmentTitle: seg.title,
        badgeText,
        coursewareId: COURSEWARE_ID,
      });
      index.practices[pKey] = path.relative(REPO_ROOT, out);
      console.log(`[media] image  ${pKey}.png`);
    }
  }
}

writeFileSync(path.join(STORE_DIR, 'asset-index.json'), JSON.stringify(index, null, 2));
console.log(`[media] done -> ${STORE_DIR}`);
