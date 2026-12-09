/**
 * 合成媒体生成器：用 ImageMagick 逐帧绘制带课件版本标识的画面，
 * 再用 ffmpeg-static 编码为 Chrome 可直接播放的 H.264 MP4；
 * 练习图为 480x360 PNG。所有产物都是“合成媒体”，
 * 单版本媒体总量远低于 2 MiB 上限。
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const FONT_PATH = path.join(REPO_ROOT, 'tools', 'fonts', 'NotoSansSC-Regular.otf');
export const STORE_DIR = path.join(REPO_ROOT, 'media-build', 'store');
export const FRAMES_DIR = path.join(REPO_ROOT, 'media-build', 'frames');

function runConvert(args, label) {
  try {
    execFileSync('convert', args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  } catch (err) {
    const detail = err.stderr?.toString?.() ?? err.message;
    throw new Error(`ImageMagick 渲染失败(${label}): ${detail}`);
  }
}

const C = (v) => String(v);

/** 围绕支点 (px,py) 旋转/缩放后的坐标。本地坐标以手腕支点为原点、y 向下。 */
function xform(lx, ly, px, py, rotDeg, scale) {
  const r = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const x = lx * scale;
  const y = ly * scale;
  return [px + x * cos - y * sin, py + x * sin + y * cos];
}

function seg(x1, y1, x2, y2) {
  return `line ${C(x1.toFixed(1))},${C(y1.toFixed(1))} ${C(x2.toFixed(1))},${C(y2.toFixed(1))}`;
}

/**
 * 绘制一只风格化的手（线条示意图）。
 * @param {object} o {cx, cy(支点/手腕), rot, scale, color, width, fingers(1-5), thumb}
 * 返回 IM draw 片段数组。
 */
function handDraw(o) {
  const { cx, cy, rot = 0, scale = 1, color = '#fff', width = 6, fingers = 4, thumb = true } = o;
  const P = (lx, ly) => xform(lx, ly, cx, cy, rot, scale);
  const out = [];
  const w = width * scale;
  out.push(`stroke ${color}`, `stroke-width ${w.toFixed(1)}`, 'fill none', 'stroke-linecap round', 'stroke-linejoin round');

  // 前臂 / 手腕
  let [a, b] = P(0, -2); let [c2, d2] = P(0, 20);
  out.push(seg(a, b, c2, d2));

  // 手掌（椭圆中心在支点上方 34）
  const [pcx, pcy] = P(0, -36);
  const rx = 23 * scale;
  const ry = 29 * scale;
  out.push(`stroke-width ${(w * 0.85).toFixed(1)}`);
  out.push(`ellipse ${pcx.toFixed(1)},${pcy.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)} 0,360`);

  // 四指：本地坐标 (根 x, 根 y≈-58) -> 指尖
  const fingerDefs = [
    { rx: -13, tipX: -15, tipY: -92 }, // 食指
    { rx: -4, tipX: -5, tipY: -100 }, // 中指
    { rx: 5, tipX: 6, tipY: -97 }, // 无名指
    { rx: 14, tipX: 16, tipY: -88 }, // 小指
  ];
  out.push(`stroke-width ${(w * 1.05).toFixed(1)}`);
  const count = Math.max(0, Math.min(4, fingers));
  for (let i = 0; i < count; i += 1) {
    const f = fingerDefs[i];
    const [x1, y1] = P(f.rx, -58);
    const [x2, y2] = P(f.tipX, f.tipY);
    out.push(seg(x1, y1, x2, y2));
  }
  // 拇指
  if (thumb) {
    out.push(`stroke-width ${(w * 1.1).toFixed(1)}`);
    const [x1, y1] = P(-18, -28);
    const [x2, y2] = P(-38, -50);
    out.push(seg(x1, y1, x2, y2));
  }
  return out;
}

function sparkle(cx, cy, r, color) {
  return [
    `stroke ${color}`, 'stroke-width 2.5', 'fill none', 'stroke-linecap round',
    seg(cx - r, cy, cx + r, cy), seg(cx, cy - r, cx, cy + r),
    seg(cx - r * 0.45, cy - r * 0.45, cx + r * 0.45, cy + r * 0.45),
    seg(cx + r * 0.45, cy - r * 0.45, cx - r * 0.45, cy + r * 0.45),
  ];
}

function arrow(cx1, cy1, cx2, cy2, color, width = 4, head = 10) {
  const ang = Math.atan2(cy2 - cy1, cx2 - cx1);
  const h1 = [cx2 - head * Math.cos(ang - 0.45), cy2 - head * Math.sin(ang - 0.45)];
  const h2 = [cx2 - head * Math.cos(ang + 0.45), cy2 - head * Math.sin(ang + 0.45)];
  return [
    `stroke ${color}`, `stroke-width ${width}`, 'fill none', 'stroke-linecap round',
    seg(cx1, cy1, cx2, cy2), seg(cx2, cy2, h1[0], h1[1]), seg(cx2, cy2, h2[0], h2[1]),
  ];
}

function heart(cx, cy, s, color) {
  return [
    `fill ${color}`, 'stroke none',
    `circle ${(cx - 9 * s).toFixed(1)},${(cy - 4 * s).toFixed(1)} ${(cx - 9 * s).toFixed(1)},${(cy - 16 * s).toFixed(1)}`,
    `circle ${(cx + 9 * s).toFixed(1)},${(cy - 4 * s).toFixed(1)} ${(cx + 9 * s).toFixed(1)},${(cy - 16 * s).toFixed(1)}`,
    `polygon ${(cx - 17 * s).toFixed(1)},${(cy - 2 * s).toFixed(1)} ${(cx + 17 * s).toFixed(1)},${(cy - 2 * s).toFixed(1)} ${cx.toFixed(1)},${(cy + 18 * s).toFixed(1)}`,
  ];
}

/** 生成某一帧的完整 convert 参数（320x240）。 */
export function frameArgs(spec, frame) {
  const total = spec.frames;
  const t = total <= 1 ? 0 : frame / (total - 1);
  const args = ['-size', '320x240', `xc:${spec.bg}`, '-font', FONT_PATH];

  const draws = [];
  // 顶部标识条
  draws.push(`fill ${spec.panel}`, 'stroke none', 'roundrectangle 10,10 310,42 10,10');
  args.push('-draw', draws.join(' '));
  args.push('-fill', spec.text, '-pointsize', '17', '-annotate', '+24+33', spec.badge);

  // 底部标题
  args.push('-fill', spec.text, '-pointsize', '21', '-gravity', 'South', '-annotate', '+0+10', spec.title);
  args.push('-gravity', 'NorthWest'); // 复位

  const mid = [];
  if (spec.kind === 'intro') {
    const pulse = 1 + 0.05 * Math.sin(t * Math.PI * 2);
    mid.push(...handDraw({ cx: 160, cy: 172, rot: 0, scale: 1.05 * pulse, color: spec.accent, width: 7, fingers: 4 }));
    mid.push(...sparkle(66, 96, 9, spec.accent));
    mid.push(...sparkle(258, 110, 7, spec.accent));
    mid.push(...sparkle(240, 70, 5, spec.text));
  } else if (spec.kind === 'wave') {
    const wristSelf = spec.waveStyle === 'wrist-self';
    const swing = Math.sin(t * Math.PI * 2 * 1.5);
    const rot = wristSelf ? swing * 13 : swing * 24;
    const pivotX = wristSelf ? 150 : 148;
    const pivotY = wristSelf ? 176 : 172;
    mid.push(...handDraw({ cx: pivotX, cy: pivotY, rot, scale: 0.98, color: spec.accent, width: 7, fingers: 4 }));
    if (wristSelf) {
      // 手腕转轴标记 + 旋转小箭头（新版特征）
      mid.push(`fill ${spec.bg}`, `stroke ${spec.text}`, 'stroke-width 2', `circle ${pivotX},${pivotY} ${pivotX + 7},${pivotY}`);
      mid.push(...arrow(205, 150, 224, 168, spec.text, 3, 8));
      mid.push(...arrow(224, 196, 205, 212, spec.text, 3, 8));
    } else {
      // 旧版：手臂左右摆动的轨迹弧 + 方向箭头
      mid.push(`stroke ${spec.accent}`, 'stroke-width 3', 'fill none', 'stroke-linecap round');
      mid.push(`arc 196,96 268,150 200,340`);
      mid.push(`arc 196,150 268,204 200,340`);
      mid.push(...arrow(214, 128, 250, 128, spec.accent, 3, 9));
      mid.push(...arrow(250, 176, 214, 176, spec.accent, 3, 9));
    }
  } else if (spec.kind === 'numbers') {
    const n = 1 + Math.min(4, Math.floor(t * 5));
    const numerals = ['一', '二', '三', '四', '五'];
    args.push('-fill', spec.accent, '-pointsize', '96', '-gravity', 'Center', '-annotate', '-92+8', numerals[n - 1]);
    args.push('-gravity', 'NorthWest');
    mid.push(...handDraw({ cx: 218, cy: 178, rot: 0, scale: 0.92, color: spec.accent, width: 7, fingers: n, thumb: n >= 5 }));
    // 点数
    for (let i = 0; i < 5; i += 1) {
      const cx = 60 + i * 26;
      mid.push(`fill ${i < n ? spec.accent : 'rgba(255,255,255,0.25)'}`, 'stroke none', `circle ${cx},214 ${cx + 7},214`);
    }
  } else if (spec.kind === 'thanks') {
    if (t < 0.5) {
      const k = t / 0.5;
      const nudge = Math.sin(k * Math.PI * 4) * 5;
      const px = 140 + k * 46 + nudge;
      mid.push(...handDraw({ cx: px, cy: 168 - k * 6, rot: -8 + k * 10, scale: 0.95, color: spec.accent, width: 7, fingers: 4 }));
      mid.push(`stroke ${spec.text}`, 'stroke-width 2.5', 'fill none', 'circle 150,108 150,142'); // 下巴/面部提示圈
      mid.push(...arrow(196, 150, 232, 146, spec.text, 3, 9));
    } else {
      const k = (t - 0.5) / 0.5;
      const rot = Math.sin(k * Math.PI * 3) * 20;
      mid.push(...handDraw({ cx: 150, cy: 176, rot, scale: 0.95, color: spec.accent, width: 7, fingers: 4 }));
      mid.push(...heart(232, 118, 1.1, spec.accent));
      mid.push(...sparkle(258, 170, 7, spec.text));
    }
  }
  args.push('-draw', mid.join(' '));
  args.push('PNG:' + '__FRAME_OUT__');
  return args;
}

/** 渲染一段视频的全部帧并编码为 mp4，返回产物路径。 */
export async function renderVideo({ key, spec }) {
  const frameDir = path.join(FRAMES_DIR, key);
  rmSync(frameDir, { recursive: true, force: true });
  mkdirSync(frameDir, { recursive: true });
  mkdirSync(STORE_DIR, { recursive: true });

  for (let i = 0; i < spec.frames; i += 1) {
    const out = path.join(frameDir, `frame_${String(i + 1).padStart(3, '0')}.png`);
    const args = frameArgs(spec, i).map((a) => (a === 'PNG:' + '__FRAME_OUT__' ? `PNG:${out}` : a));
    runConvert(args, `${key} frame ${i + 1}`);
  }

  const outMp4 = path.join(STORE_DIR, `${key}.mp4`);
  rmSync(outMp4, { force: true });
  execFileSync(
    ffmpegPath,
    [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-framerate', String(spec.fps),
      '-i', path.join(frameDir, 'frame_%03d.png'),
      '-c:v', 'libx264', '-profile:v', 'baseline', '-level', '3.0',
      '-pix_fmt', 'yuv420p', '-crf', '30',
      '-movflags', '+faststart',
      '-an',
      outMp4,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  return outMp4;
}

/** 渲染练习图（480x360）。badgeText 为右上角徽标；页脚只带课件标识，保证通用图跨版本字节一致。 */
export function renderPractice({ key, practice, segmentTitle, badgeText, coursewareId }) {
  const out = path.join(STORE_DIR, `${key}.png`);
  mkdirSync(STORE_DIR, { recursive: true });
  const d = practice.draw;
  const args = ['-size', '480x360', `xc:${d.bg}`, '-font', FONT_PATH];

  // 顶部色带 + 标题 + 徽标（满幅色带用 rectangle；roundrect 半径不能为 0）
  args.push('-draw', `fill ${d.band} stroke none rectangle 0,0 480,78`);
  args.push('-fill', '#ffffff', '-pointsize', '24', '-annotate', '+22+48', `${segmentTitle} · 练习`);
  args.push('-draw', `fill rgba(255,255,255,0.20) stroke none roundrectangle 352,18 458,60 20,20`);
  args.push('-fill', '#ffffff', '-pointsize', '16', '-annotate', '+378+43', badgeText);

  // 左侧示意图
  const diag = [];
  if (d.kind === 'hand-open') {
    diag.push(...handDraw({ cx: 128, cy: 268, rot: 0, scale: 1.5, color: d.diagram, width: 8, fingers: 4 }));
  } else if (d.kind === 'wave') {
    const self = d.waveStyle === 'wrist-self';
    diag.push(...handDraw({ cx: 128, cy: 272, rot: self ? -8 : 10, scale: 1.45, color: d.diagram, width: 8, fingers: 4 }));
    if (self) {
      diag.push(`stroke ${d.diagram}`, 'stroke-width 3', 'fill none', `circle 128,272 128,280`);
      diag.push(...arrow(176, 232, 196, 250, d.accent, 3.5, 9));
      diag.push(...arrow(196, 292, 176, 308, d.accent, 3.5, 9));
    } else {
      diag.push(`stroke ${d.accent}`, 'stroke-width 3.5', 'fill none', 'arc 168,214 224,268 200,340');
      diag.push(...arrow(180, 236, 214, 236, d.accent, 3.5, 10));
    }
  } else if (d.kind === 'numbers') {
    const nums = ['一', '二', '三', '四', '五'];
    args.push('-fill', d.diagram, '-pointsize', '64', '-gravity', 'NorthWest', '-annotate', '+30+120', nums[2]);
    args.push('-gravity', 'NorthWest');
    diag.push(...handDraw({ cx: 150, cy: 286, rot: 0, scale: 1.25, color: d.diagram, width: 8, fingers: 3 }));
  } else if (d.kind === 'thanks') {
    diag.push(...handDraw({ cx: 118, cy: 262, rot: -10, scale: 1.35, color: d.diagram, width: 8, fingers: 4 }));
    diag.push(...heart(196, 200, 1.2, d.accent));
    diag.push(...arrow(150, 236, 196, 226, d.accent, 3.5, 10));
  }
  args.push('-draw', diag.join(' '));

  // 右侧步骤
  const steps = practice.steps || [];
  const startY = 118;
  const gap = 52;
  steps.slice(0, 4).forEach((step, i) => {
    const y = startY + i * gap;
    args.push('-draw', `fill ${d.band} stroke none circle 286,${y} 286,${y + 22}`);
    args.push('-fill', '#ffffff', '-pointsize', '17', '-annotate', '+280+'+(y+15), String(i + 1));
    args.push('-fill', '#1f2937', '-pointsize', '18', '-annotate', '+312+'+(y+16), step);
  });

  // 页脚身份行（版本无关，保证同一通用练习图在两版包中字节一致）
  args.push('-fill', '#6b7280', '-pointsize', '12', '-annotate', '+22+344',
    `手语公开课 · ${coursewareId} · 合成教学材料`);

  args.push(`PNG:${out}`);
  runConvert(args, `practice ${key}`);
  return out;
}
