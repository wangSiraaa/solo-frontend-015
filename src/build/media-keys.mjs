/** 分段逻辑文件 -> 内容存储键 的映射（构建各阶段共用）。 */
import path from 'node:path';

export function videoKey(segDef, version) {
  const base = path.basename(segDef.videoFile, '.mp4');
  return segDef.variants ? `${base}__${version}` : base;
}

export function practiceKey(segDef, version) {
  const base = path.basename(segDef.practiceFile, '.png');
  return segDef.variants ? `${base}__${version}` : base;
}

/** 某版本下每个分段对应的存储文件相对路径（store 内）与包内逻辑路径。 */
export function mediaPlan(SEGMENTS, RELEASES, resolveSegment, version) {
  const plan = [];
  for (const segDef of SEGMENTS) {
    const seg = resolveSegment(segDef, version);
    plan.push({
      segmentId: segDef.id,
      videoStore: `${videoKey(segDef, version)}.mp4`,
      videoLogical: seg.videoFile,
      practiceStore: `${practiceKey(segDef, version)}.png`,
      practiceLogical: seg.practiceFile,
      vttLogical: seg.vttFile,
    });
  }
  return plan;
}
