/**
 * 手语公开课 —— 课程内容的唯一事实来源（原工程内容）。
 *
 * 注意：本文件属于构建前源码，只会被构建脚本读取；
 * 不会被复制到 site/ 公开站点，也不会进入任何教学包 zip。
 * 公开产物中的课程数据由 build-packages.mjs 据此生成 data/courses.json。
 */

export const COURSEWARE_ID = 'slc-course-greetings';
export const COURSE_ID = 'slc-greetings';

/** 两次真实公开发布。1.1.0 相对 1.0.0 只修订 seg-02 一小节。 */
export const RELEASES = [
  {
    version: '1.0.0',
    tag: 'v1.0.0',
    builtAt: '2026-11-20T09:00:00.000Z',
    channel: 'public',
    change: null,
  },
  {
    version: '1.1.0',
    tag: 'v1.1.0',
    builtAt: '2026-12-08T10:30:00.000Z',
    channel: 'public',
    change: {
      segmentId: 'seg-02',
      title: '挥手问好动作修订',
      note: '第 2 小节「挥手问好」改为掌心朝向自己、以手腕带动摆动，并更新字幕与练习图。',
    },
  },
];

export const COURSE_META = {
  courseId: COURSE_ID,
  series: '手语公开课',
  lessonNo: 1,
  title: '你好，手语',
  subtitle: '问候与介绍 · 社区零基础第一课',
  summary:
    '面向社区零基础学员的第一节手语公开课：认识手语、挥手问好、数字一到五、谢谢与再见。每一分段包含分段视频、文字提示与练习图，可在线学习，也可下载完整教学包在无网络教室使用。',
  audience: '社区学员、带班教师与志愿者',
  durationMinutes: 6,
  segmentCount: 4,
};

/**
 * 分段定义。文件名在两个版本中保持一致（同名视频），
 * seg-02 的 v1.0.0 / v1.1.0 内容不同，其余分段两版逐字节相同。
 */
export const SEGMENTS = [
  {
    id: 'seg-01',
    index: 1,
    code: 'S01',
    title: '认识手语',
    short: '手语是什么',
    durationSec: 2.4,
    videoFile: 'media/seg-01-intro.mp4',
    vttFile: 'subtitles/seg-01-intro.vtt',
    practiceFile: 'practice/seg-01-intro.png',
    mediaSpec: {
      kind: 'intro',
      bg: '#0e2a47',
      panel: '#123a63',
      accent: '#4dd0e1',
      text: '#ffffff',
      badge: 'S01',
      badgeExtra: '',
      title: '认识手语',
      frames: 24,
      fps: 10,
    },
    cues: [
      { start: 0.15, end: 1.15, text: '手语是用手形、表情和动作表达意思的语言' },
      { start: 1.2, end: 2.35, text: '放松双肩，双手自然抬到胸前，我们开始' },
    ],
    prompts: [
      '坐正或站稳，双肩自然下沉，不要耸肩',
      '双手放松，手指自然舒展，抬到胸前约 20 厘米',
      '眼睛看着对方，先给一个微笑',
      '本节课每个动作都先看示范，再跟着练习三遍',
    ],
    practice: {
      title: '练习图 1 · 自然手型与站姿',
      caption: '要点：肩放松、手舒展、目光平视；对照图中手型，保持 5 秒后放松，重复 3 次。',
      draw: { kind: 'hand-open', bg: '#f2f7ff', band: '#0e2a47', accent: '#0e2a47', diagram: '#0e2a47' },
      steps: ['双肩下沉', '双手自然张开', '抬至胸前', '微笑平视'],
    },
  },
  {
    id: 'seg-02',
    index: 2,
    code: 'S02',
    title: '挥手问好',
    short: '你好的手语',
    durationSec: 3.0,
    videoFile: 'media/seg-02-wave.mp4',
    vttFile: 'subtitles/seg-02-wave.vtt',
    practiceFile: 'practice/seg-02-wave.png',
    variants: {
      '1.0.0': {
        mediaSpec: {
          kind: 'wave',
          bg: '#16498f',
          panel: '#1d5bb8',
          accent: '#ffd166',
          text: '#ffffff',
          badge: 'S02 · V1.0',
          badgeExtra: 'v1.0',
          title: '挥手问好',
          waveStyle: 'forward',
          frames: 30,
          fps: 10,
        },
        cues: [
          { start: 0.15, end: 1.05, text: '第二个动作：挥手问好' },
          { start: 1.1, end: 2.1, text: '手掌张开，五指并拢，掌心向前' },
          { start: 2.15, end: 2.95, text: '以肘部带动，左右摆动三次' },
        ],
        prompts: [
          '右手抬起至头部侧前方，手掌自然张开、五指并拢',
          '掌心朝向对方（向前），指尖朝上',
          '用肘部带动前臂，左右摆动约三次',
          '全程面带微笑，目光看向对方',
        ],
        practice: {
          title: '练习图 2（v1.0）· 掌心向前挥手',
          caption: '旧版动作要领：掌心向前、肘部带动左右摆动。请以教师手中的课件版本为准核对。',
          draw: {
            kind: 'wave',
            bg: '#eef4ff',
            band: '#16498f',
            accent: '#16498f',
            diagram: '#16498f',
            waveStyle: 'forward',
          },
          steps: ['抬手至头侧', '掌心向前', '肘部带动', '左右摆动 3 次'],
        },
      },
      '1.1.0': {
        mediaSpec: {
          kind: 'wave',
          bg: '#831843',
          panel: '#9d174d',
          accent: '#fbcfe8',
          text: '#ffffff',
          badge: 'S02 · V1.1',
          badgeExtra: 'v1.1',
          title: '挥手问好（修订）',
          waveStyle: 'wrist-self',
          frames: 30,
          fps: 10,
        },
        cues: [
          { start: 0.15, end: 1.0, text: '第二个动作：挥手问好（修订版）' },
          { start: 1.05, end: 2.0, text: '手掌张开，掌心朝向自己，指尖朝上' },
          { start: 2.05, end: 2.95, text: '以手腕带动，左右轻摆三次，幅度小而清晰' },
        ],
        prompts: [
          '右手抬起至头部侧前方，手掌自然张开、五指并拢',
          '掌心朝向自己（与面部大致相对），手腕放松',
          '以手腕为轴带动手掌，左右轻摆三次',
          '动作幅度小、节奏清晰，保持微笑与目光接触',
        ],
        practice: {
          title: '练习图 2（v1.1 修订）· 掌心朝己、手腕带动',
          caption: '新版动作要领：掌心朝向自己，以手腕带动轻摆。若与教师演示不一致，请核对课件标识是否为 1.1.0。',
          draw: {
            kind: 'wave',
            bg: '#fdf2f8',
            band: '#9d174d',
            accent: '#9d174d',
            diagram: '#9d174d',
            waveStyle: 'wrist-self',
          },
          steps: ['抬手至头侧', '掌心朝己', '手腕带动', '轻摆 3 次'],
        },
      },
    },
  },
  {
    id: 'seg-03',
    index: 3,
    code: 'S03',
    title: '数字一到五',
    short: '用手指数数',
    durationSec: 3.0,
    videoFile: 'media/seg-03-numbers.mp4',
    vttFile: 'subtitles/seg-03-numbers.vtt',
    practiceFile: 'practice/seg-03-numbers.png',
    mediaSpec: {
      kind: 'numbers',
      bg: '#14532d',
      panel: '#166534',
      accent: '#86efac',
      text: '#ffffff',
      badge: 'S03',
      badgeExtra: '',
      title: '数字一到五',
      frames: 30,
      fps: 10,
    },
    cues: [
      { start: 0.15, end: 1.0, text: '第三个动作：用手指表示数字一到五' },
      { start: 1.05, end: 2.0, text: '一伸食指，二伸食指和中指，三、四依次展开' },
      { start: 2.05, end: 2.95, text: '五指完全张开就是五，指尖朝上、掌心向前' },
    ],
    prompts: [
      '握拳后依次伸出手指，每个数字保持 2 秒',
      '一：食指伸直，其余四指握拳',
      '二：食指与中指伸直分开；三：加无名指',
      '四：伸出四指；五：五指全部张开',
    ],
    practice: {
      title: '练习图 3 · 数字 1—5 手型',
      caption: '要点：手指伸直、数量清楚；对照图中五种手型，从一到五连续做两遍。',
      draw: { kind: 'numbers', bg: '#f0fdf4', band: '#14532d', accent: '#14532d', diagram: '#14532d' },
      steps: ['一 食指', '二 两指', '三 三指', '四 四指 / 五 张开'],
    },
  },
  {
    id: 'seg-04',
    index: 4,
    code: 'S04',
    title: '谢谢与再见',
    short: '礼貌收尾',
    durationSec: 2.6,
    videoFile: 'media/seg-04-thanks.mp4',
    vttFile: 'subtitles/seg-04-thanks.vtt',
    practiceFile: 'practice/seg-04-thanks.png',
    mediaSpec: {
      kind: 'thanks',
      bg: '#7c2d12',
      panel: '#9a3412',
      accent: '#fdba74',
      text: '#ffffff',
      badge: 'S04',
      badgeExtra: '',
      title: '谢谢与再见',
      frames: 26,
      fps: 10,
    },
    cues: [
      { start: 0.15, end: 1.1, text: '最后学两个礼貌动作：谢谢、再见' },
      { start: 1.15, end: 2.0, text: '谢谢：手握空拳，拇指伸出，从下巴向前轻送' },
      { start: 2.05, end: 2.55, text: '再见：抬手张开手掌，左右摆动' },
    ],
    prompts: [
      '谢谢：右手握拳、拇指伸出，指尖贴在下巴下方',
      '拇指与手腕一起向前轻送两下，同时点头微笑',
      '再见：右手抬到头侧，手掌张开左右摆动',
      '完整串联：问好 → 数字 → 谢谢 → 再见，连续练习一遍',
    ],
    practice: {
      title: '练习图 4 · 谢谢与再见',
      caption: '要点：谢谢动作从下巴向前送出；再见与第 2 小节挥手一致。完成后把四个分段连贯表演一次。',
      draw: { kind: 'thanks', bg: '#fff7ed', band: '#7c2d12', accent: '#7c2d12', diagram: '#7c2d12' },
      steps: ['谢谢：下巴前送', '点头微笑', '再见：抬手摆动', '连贯复习'],
    },
  },
];

/** 取某个版本下解析后的分段（应用 variant 覆盖）。 */
export function resolveSegment(seg, version) {
  if (!seg.variants) return seg;
  const variant = seg.variants[version];
  if (!variant) throw new Error(`课程 ${COURSEWARE_ID} 没有版本 ${version} 的分段 ${seg.id} 内容`);
  return {
    ...seg,
    mediaSpec: variant.mediaSpec,
    cues: variant.cues,
    prompts: variant.prompts,
    practice: variant.practice,
    variantOf: seg.id,
  };
}

/** 生成写入 data/courses.json 的课程数据（与运行时消费格式一致）。 */
export function buildCourseData(version, buildMeta = {}) {
  const release = RELEASES.find((r) => r.version === version);
  if (!release) throw new Error(`未知发布版本: ${version}`);
  return {
    schema: 'slc-course-data/1',
    coursewareId: COURSEWARE_ID,
    version,
    releaseTag: release.tag,
    builtAt: buildMeta.builtAt ?? release.builtAt,
    course: {
      ...COURSE_META,
      segments: SEGMENTS.map((s) => {
        const r = resolveSegment(s, version);
        return {
          id: r.id,
          index: r.index,
          code: r.code,
          title: r.title,
          short: r.short,
          durationSec: r.durationSec,
          video: r.videoFile,
          subtitles: r.vttFile,
          practiceImage: r.practiceFile,
          cues: r.cues,
          prompts: r.prompts,
          practiceTitle: r.practice.title,
          practiceCaption: r.practice.caption,
        };
      }),
    },
  };
}

/** 生成 WebVTT 字幕正文。 */
export function buildVtt(cues) {
  const ts = (sec) => {
    const ms = Math.round(sec * 1000);
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    const mmm = ms % 1000;
    const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${p(h)}:${p(m)}:${p(s)}.${p(mmm, 3)}`;
  };
  const body = cues
    .map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}`)
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}
