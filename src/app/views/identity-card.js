/** 课件身份核对卡：让教师核对“正在使用的课件、实际画面、可见字幕、当前练习”。 */
import { h } from '../dom.js';

function row(label, valueNode, role) {
  return h('div', { style: { display: 'contents' } }, [
    h('dt', {}, label),
    h('dd', { 'data-role': role }, valueNode),
  ]);
}

export function createIdentityCard({ manifest, segment }) {
  const captionValue = h('span', { class: 'plain', 'data-role': 'id-caption' }, '（等待播放字幕）');
  const frameValue = h('span', { class: 'fp-value', 'data-role': 'id-frame-fp' }, '——');
  const practiceValue = h('span', { class: 'plain', 'data-role': 'id-practice' }, segment.practiceImage);
  const practiceFp = h('span', { class: 'fp-value', 'data-role': 'id-practice-fp' }, '——');
  const swatch = h('span', { class: 'id-swatch', 'data-role': 'id-frame-swatch', style: { background: 'transparent' } });

  const el = h('aside', { class: 'card id-card', 'data-role': 'identity-card' }, [
    h('h2', {}, '课件核对'),
    h('dl', {}, [
      row('课件标识', h('span', { class: 'plain', 'data-role': 'id-courseware-id' }, manifest.coursewareId), 'id-courseware-id-dd'),
      row('版本', h('span', { class: 'plain', 'data-role': 'id-version' }, `${manifest.version}（${manifest.releaseTag || manifest.version}）`), 'id-version-dd'),
      row('构建号', h('span', { 'data-role': 'id-build-id' }, manifest.buildId), 'id-build-id-dd'),
      row('包指纹', h('span', { title: manifest.packageDigest, 'data-role': 'id-digest' }, (manifest.packageDigest || '').slice(0, 18) + '…'), 'id-digest-dd'),
      row('脚本', h('span', { 'data-role': 'id-script' }, manifest.app?.script || '?'), 'id-script-dd'),
      row('当前分段', h('span', { class: 'plain', 'data-role': 'id-segment' }, `${segment.id} · ${segment.title}`), 'id-segment-dd'),
      row('同名视频', h('span', { 'data-role': 'id-video-file' }, segment.video), 'id-video-file-dd'),
      row('实际画面', h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '0.35rem' } }, [swatch, frameValue]), 'id-frame-dd'),
      row('可见字幕', captionValue, 'id-caption-dd'),
      row('当前练习', h('span', {}, [practiceValue, h('br'), practiceFp]), 'id-practice-dd'),
    ]),
    h('ul', { class: 'id-checklist', 'data-role': 'id-checklist' }, [
      h('li', {}, ['① 课件标识与教师手中包一致（', h('b', {}, manifest.version), '）']),
      h('li', {}, ['② 实际画面的配色/角标与该版本一致（指纹 ', h('b', { 'data-role': 'id-check-fp' }, '待生成'), '）']),
      h('li', {}, ['③ 可见字幕文案与该版本一致']),
      h('li', {}, ['④ 当前练习图文件名与内容和该版本一致（指纹 ', h('b', { 'data-role': 'id-check-practice-fp' }, '待生成'), '）']),
    ]),
  ]);

  return {
    el,
    setCaption(text) {
      captionValue.textContent = text || '（当前无字幕）';
    },
    setFrame({ fp, avgColor }) {
      frameValue.textContent = fp;
      swatch.style.background = avgColor || 'transparent';
      const check = el.querySelector('[data-role="id-check-fp"]');
      if (check) check.textContent = fp;
    },
    setPracticeFp(fp) {
      practiceFp.textContent = '练习图指纹 ' + fp;
      const check = el.querySelector('[data-role="id-check-practice-fp"]');
      if (check) check.textContent = fp;
    },
  };
}
