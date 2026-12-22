import { bindHitTargets } from '../../static/js/battle/components/resolve_flow_fx.js';
import { stageMotionAt, renderStageMotion } from '../../static/js/battle/components/resolve_stage_motion.js';
import { beatAt, resolveWaitMs } from '../../static/js/battle/components/resolve_stage_timing.js';
import { exchangeAt } from '../../static/js/battle/components/resolve_exchange.js';
import { renderExchange } from '../../static/js/battle/components/resolve_stage.js';
import '../../static/js/fx/fx_core.js';
import '../../static/js/fx/fx_effects.js';
import { createTimeline, phaseAt, phaseNames } from './timeline.mjs';
import { TEMPO_VARIANTS } from './tempo.mjs';
import { SCREENS, fitScreen } from './screen.mjs';
import { el, createStage, fitNames } from './stage.mjs';
import { getLayout, stageFxPlacement } from './layout.mjs';
import { mountStacks, renderStacks } from './stacks.mjs';
import { STATUS_CONFIG } from '../../static/js/battle/utils/Constants.js';

const assets = __PREVIEW_ASSETS__;
const iconFor = status => assets[`/static/images/${STATUS_CONFIG[status]?.icon}`] || null;
const samples = __PREVIEW_SAMPLES__;
const Fx = window.Fx;
const main = document.getElementById('resolve-preview');
const header = el('header', 'page-heading');
const eyebrow = el('p', 'eyebrow', 'GEMLIA / RESOLVE STUDY 57');
const heading = el('h1', '', '舞台型の解決パネル');
header.append(eyebrow, heading, el('p', 'intro', '斜めの札と宝石。命中から勝敗へ、ひとつながりに。'));
main.append(header);
const controls = el('section', 'preview-controls');
controls.setAttribute('aria-label', 'プレビューの操作');
function selectControl(label, className, options) {
  const wrapper = el('label', 'control-field');
  const select = el('select', className);
  for (const [value, text] of options) {
    const option = el('option', '', text);
    option.value = value;
    select.append(option);
  }
  select.value = options[0][0];
  wrapper.append(el('span', '', label), select);
  controls.append(wrapper);
  return select;
}
const sampleSelect = selectControl('見本', 'sample-select', samples.map(sample => [sample.id, sample.label]));
const widthSelect = selectControl('舞台の幅', 'width-select', [['1180', '広い · 1180px'], ['660', '狭い · 660px']]);
const levelSelect = selectControl('演出', 'level-select', [['light', '軽め'], ['normal', '通常'], ['rich', '派手']]);
// 計画58 §5.3：画面の大きさを選ぶと、本番と同じ組の選び方と縮小率で舞台を実寸の大きさに描く。
const screenSelect = selectControl('画面', 'screen-select', [['none', '制限なし'], ...SCREENS.map(screen => [screen.id, screen.label])]);
// 計画58 §5.2：テンポの案を切り替えて見比べる。選ぶと待ちもその案の値にする。
// 見本のスキルに無い属性も見比べられるよう、攻撃の絵だけを差し替える（判定・記録は見本のまま）。
const attributeSelect = selectControl('攻撃の属性', 'attribute-select', [['', 'スキルのまま'], ['斬撃', '斬撃'], ['打撃', '打撃'], ['貫通', '貫通']]);
const withAttribute = row => !attributeSelect.value ? row : { ...row, skills: Object.fromEntries(Object.entries(row.skills)
  .map(([side, skill]) => [side, skill && { ...skill, attribute: attributeSelect.value }])) };
const tempoSelect = selectControl('テンポ', 'tempo-select', Object.entries(TEMPO_VARIANTS).map(([key, v]) => [key, v.label]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
levelSelect.value = reducedMotion.matches ? 'light' : 'normal';
const waitLabel = el('label', 'control-field wait-field');
const wait = el('input', 'wait-slider');
Object.assign(wait, { type: 'range', min: '0.5', max: '2', step: '0.1', value: String(resolveWaitMs() / 1000) });
const waitValue = el('output', 'wait-value');
waitLabel.append(el('span', '', '待ち時間'), wait, waitValue);
controls.append(waitLabel);
main.append(controls);
const transport = el('div', 'transport');
const play = el('button', 'play-button', '▶ 再生');
const pause = el('button', 'pause-button', 'Ⅱ 一時停止');
const restart = el('button', 'restart-button', '↺ 最初から');
const loopLabel = el('label', 'loop-label');
const loop = el('input', 'loop');
loop.type = 'checkbox';
loopLabel.append(loop, document.createTextNode('繰り返し'));
const clock = el('output', 'clock');
transport.append(play, pause, restart, loopLabel, clock);
main.append(transport);
const timelineRow = el('div', 'timeline-row');
const seek = el('input', 'seek');
seek.type = 'range';
seek.min = '0';
seek.step = '0.01';
seek.setAttribute('aria-label', '再生時刻（秒）');
seek.setAttribute('list', 'stage-marks');
const marks = el('datalist');
marks.id = 'stage-marks';
const markerButtons = el('div', 'marker-buttons');
timelineRow.append(seek, marks, markerButtons);
main.append(timelineRow);
const view = el('div', 'preview-view');
const stageHost = el('div', 'stage-host');
view.append(stageHost);
main.append(view);
const note = el('p', 'comparison-note');
const sizeNote = el('p', 'size-note');
main.append(note, sizeNote, el('p', 'preview-footnote', '青＝味方 / 赤＝敵　·　文章はスキルデータから表示。解決結果は演出用の見本です。カード下の進行操作は表示のみ。'));

let sample = samples[0], timeline, stage, events = [], time = 0, playing = false, startedAt = 0;

function mountEvents() {
  const layout = getLayout(Number(widthSelect.value));
  events = timeline.events.map(event => {
    const { name, params, side } = event;
    const root = el('div', `fx-root event-${name}`);
    if (event.targetId) root.dataset.targetId = event.targetId;
    // 全面の加護だけは舞台全体に置く。ほかは本番と同じ置き場所。
    const fullGem = name === 'gem-blessing' && params.mode === 'full';
    const place = fullGem ? { left: 0, top: 0, width: layout.width, height: layout.cardHeight }
      : stageFxPlacement(layout, name, side, params.kind ?? params.mode);
    const anchor = fullGem ? stage.canvas : stage.canvas.querySelector(`[data-anchor="${place.anchor}"]`);
    if (!anchor) throw new Error(`演出の配置先がありません: ${place.anchor}`);
    if (place.classes) root.classList.add(...place.classes.split(' '));
    // ロールを札と同じ入場用コンテナに置き、動いている紋章から離さない。
    const numberAnchor = name === 'power-roll' ? anchor : null;
    if (numberAnchor) root.classList.add('number-event');
    (numberAnchor ? anchor.parentElement : anchor).append(root);
    Object.assign(root.style, { left: `${place.left}px`, top: `${place.top}px` });
    const fx = Object.create(Fx.get(name));
    const groups = params.groups?.map(group => ({ ...group,
      lines: group.lines.map(line => ({ ...line, icon: iconFor(line.status) })),
    }));
    fx.mount(root, { ...bindHitTargets(stage.canvas, name, params), level: levelSelect.value,
      width: place.width, height: place.height,
      ...(name === 'gem-blessing' ? { target: place.target, image: assets[params.image] || params.image } : {}),
      icon: iconFor(params.status), label: params.status,
      ...(groups ? { groups } : {}),
      ...(place.ceiling !== undefined ? { ceiling: place.ceiling } : {}),
    });
    return { ...event, root, fx, numberAnchor };
  });
}
function render(value) {
  time = Math.max(0, Math.min(timeline.duration, value));
  seek.value = String(time);
  clock.value = `${time.toFixed(2)} / ${timeline.duration.toFixed(2)} 秒`;
  const phase = phaseAt(timeline, time);
  const inPrelude = time < (timeline.preludeEnd || 0);
  stage.theatre.style.visibility = inPrelude ? 'hidden' : '';
  stage.descriptions.style.visibility = inPrelude ? 'hidden' : '';
  stage.canvas.dataset.phase = phase;
  stage.phase.textContent = phaseNames[phase];
  stage.descriptions.style.visibility = time >= timeline.starts.power ? 'visible' : 'hidden';
  stage.summary.style.visibility = time >= timeline.outcomeStart ? 'visible' : 'hidden';
  if (sample.step.exchange) {
    const beat = beatAt(sample.step, Math.max(0, time - (timeline.preludeEnd || 0)) * 1000, timeline.tempo);
    const names = Object.fromEntries(['attacker', 'defender'].map(side =>
      [side, sample.state.characters.find(c => c.id === sample.step[`${side}ActorId`]).name]));
    renderExchange(stage.canvas, exchangeAt(sample.step, beat.index, beat.progress, names));
  }
  stage.progressFill.style.width = `${100 * Fx.clamp01((time - timeline.waitStart) / timeline.wait)}%`;
  renderStageMotion(stage.canvas, stageMotionAt(sample.step, Math.max(0, time - (timeline.preludeEnd || 0)), levelSelect.value, timeline.tempo));
  for (const event of events) {
    const age = (time - event.at) * (event.rate || 1);
    const visible = age >= 0 && age < event.fx.duration;
    event.root.hidden = !visible;
    event.fx.render(age < 0 ? 0 : age >= event.fx.duration ? Infinity : age);
  }
  // 同じ宝石で何度も振るので、最初のロールの前と、どれかのロール中だけ数字を伏せる。
  for (const [i, event] of events.entries()) if (event.numberAnchor && events.findIndex(e => e.numberAnchor === event.numberAnchor) === i) {
    const hide = time < event.at || events.some(e => e.numberAnchor === event.numberAnchor && !e.root.hidden);
    event.numberAnchor.style.visibility = hide ? 'hidden' : '';
  }
  renderStacks(stage, sample, timeline, time, getLayout(Number(widthSelect.value)), levelSelect.value, assets);
  for (const button of markerButtons.children) button.classList.toggle('current', button.dataset.phase === phase);
  play.setAttribute('aria-pressed', String(playing));
  pause.setAttribute('aria-pressed', String(!playing));
}
const screenFit = () => {
  const screen = SCREENS.find(row => row.id === screenSelect.value);
  return screen ? { screen, ...fitScreen(screen) } : null;
};
function scaleStage() {
  const width = Number(widthSelect.value);
  const fit = screenFit();
  const ratio = Math.min(fit ? fit.fit.scale : 1, view.clientWidth / width);
  stage.canvas.style.transform = `scale(${ratio})`;
  stageHost.style.width = `${width * ratio}px`;
  stageHost.style.height = `${stage.canvas.offsetHeight * ratio}px`;
  if (!fit) { sizeNote.textContent = ''; return; }
  // 実寸の文字（設計値×本番の縮小率）。表示欄が狭いと、それよりさらに縮めて描く。
  const font = name => parseFloat(getComputedStyle(stage.canvas).getPropertyValue(`--resolve-text-${name}`)), layout = fit.layout, narrow = layout.width === 660, s = fit.fit.scale;
  const px = value => (value * s).toFixed(1);
  sizeNote.textContent = `${fit.screen.label}　·　地図の欄 ${fit.screen.map}px　·　組 ${layout.width}　·　縮小 ${s.toFixed(2)}　·　説明の欄 ${fit.fit.copyHeight ? `${fit.fit.copyHeight}px` : 'なし'}`
    + `　·　実寸：上の帯 ${px(font('label'))} / 進行 ${px(font('progress'))} / 勝敗帯 ${px(font(narrow ? 'result-narrow' : 'result'))} / 本文 ${px(font('copy'))} / 名前 ${px(layout.nameSize)} / スキル名 ${px(layout.plaqueFont)} / 威力 ${px(layout.gemNumber)} px`
    + (ratio < s - 1e-9 ? `　·　表示欄が狭いため、実寸の${Math.round(ratio / s * 100)}%で描いています` : '');
}
// 画面を選んだら本番と同じ割り当て。制限なしなら設計どおりの高さ。
function fitDescriptions() {
  const fit = screenFit();
  const room = fit ? fit.fit.copyHeight : getLayout(Number(widthSelect.value)).copyHeight;
  stage.descriptions.style.height = `${room}px`;
  return room;
}
function rebuild() {
  const previousTime = time;
  for (const event of events) event.fx.render(Infinity);
  timeline = createTimeline(withAttribute(sample), Fx, levelSelect.value, Number(wait.value), TEMPO_VARIANTS[tempoSelect.value].tempo);
  wait.disabled = sample.step.kind === 'fizzle';
  const fit = screenFit();
  if (fit) widthSelect.value = String(fit.layout.width);
  widthSelect.disabled = !!fit;
  waitValue.value = `${timeline.wait.toFixed(1)} 秒${wait.disabled ? '（固定）' : ''}`;
  stage = createStage(stageHost, sample, timeline, assets, samples.indexOf(sample), getLayout(Number(widthSelect.value)));
  stage.canvas.classList.toggle('narrow', widthSelect.value === '660');
  stage.canvas.classList.toggle('fizzle', sample.step.kind === 'fizzle');
  fitNames(stage.canvas);
  const copyRoom = fitDescriptions();
  mountEvents();
  mountStacks(stage, sample, getLayout(Number(widthSelect.value)));
  seek.max = String(timeline.duration);
  marks.replaceChildren();
  markerButtons.replaceChildren();
  for (const mark of timeline.marks) {
    const option = el('option', '', phaseNames[mark.stage]);
    option.value = String(mark.at);
    marks.append(option);
    const button = el('button', 'marker', `${phaseNames[mark.stage]} ${mark.at.toFixed(1)}s`);
    button.dataset.phase = mark.stage;
    button.addEventListener('click', () => { playing = false; render(mark.at); });
    markerButtons.append(button);
  }
  const layout = getLayout(Number(widthSelect.value));
  note.textContent = `${TEMPO_VARIANTS[tempoSelect.value].label}　·　1マッチ ${timeline.duration.toFixed(2)}秒　·　${timeline.outcomeStart.toFixed(2)}秒から勝敗　·　待ち ${timeline.wait.toFixed(1)}秒`
    + `　·　スキルの文章の欄 ${Math.round(copyRoom)}px${copyRoom < layout.copyHeight ? '（見切れ・欄の中で送る）' : ''}`;
  render(previousTime);
  scaleStage();
  if (playing) startedAt = performance.now() - time * 1000;
}
play.addEventListener('click', () => {
  if (time >= timeline.duration) render(0);
  playing = true;
  startedAt = performance.now() - time * 1000;
  render(time);
});
pause.addEventListener('click', () => { playing = false; render(time); });
restart.addEventListener('click', () => { render(0); startedAt = performance.now(); });
seek.addEventListener('input', () => { playing = false; render(Number(seek.value)); });
sampleSelect.addEventListener('change', () => { sample = samples.find(row => row.id === sampleSelect.value); playing = false; time = 0; rebuild(); });
for (const select of [widthSelect, levelSelect, screenSelect, attributeSelect]) select.addEventListener('change', rebuild);
tempoSelect.addEventListener('change', () => { wait.value = String(TEMPO_VARIANTS[tempoSelect.value].wait / 1000); rebuild(); });
wait.addEventListener('input', rebuild);
new ResizeObserver(scaleStage).observe(view);
document.fonts?.ready.then(() => { fitNames(stage.canvas); scaleStage(); });
rebuild();
// 初めは勝敗が見える時刻で止め、再生で前後のつながりを確かめる。
render(4.6);
function tick(now) {
  if (playing) {
    let next = (now - startedAt) / 1000;
    if (next >= timeline.duration) {
      if (loop.checked) { next %= timeline.duration; startedAt = now - next * 1000; }
      else { next = timeline.duration; playing = false; }
    }
    render(next);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
