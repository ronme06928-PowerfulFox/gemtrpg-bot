import { effectSamples } from './samples.mjs';
import { createAuditionAudio, defaultAuditionVolume } from './audio.mjs';
import { gemSounds } from './sounds.mjs';

const assets = __GALLERY_ASSETS__;
const Fx = window.Fx;
const controllers = [];
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function createStage(host) {
  const stage = el('div', 'stage'), figure = el('div', 'portrait'), image = el('img', '');
  image.src = assets['/static/images/characters/女冒険者.png'];
  image.alt = '';
  figure.append(image);
  stage.append(figure, el('div', 'chat-total', ''));
  host.append(stage);
  return stage;
}
/** 見本の演出を台へ置く。返すのは、時刻を渡すとその姿にする関数と長さ。 */
function mountSample(stage, sample, level) {
  let params = { ...sample.params, image: assets[sample.params.image], level };
  if (sample.effect === 'combat-conclusion') {
    const card = el('div', 'combat-conclusion-result__card');
    card.append(el('div', 'combat-conclusion-result__title', sample.params.outcome === 'victory' ? 'VICTORY' : 'DEFEAT'));
    stage.replaceChildren(card);
    params = { ...params, cardEl: card, titleEl: card.children[0] };
  }
  const target = sample.anchor === '.stage' ? stage : stage.querySelector(sample.anchor);
  const box = target.getBoundingClientRect(), host = stage.getBoundingClientRect();
  const full = ['gem-blessing', 'combat-conclusion'].includes(sample.effect);
  const number = sample.effect === 'chat-dice' ? target : null;
  if (number) number.textContent = sample.params.text;
  const root = el('div', 'fx-root');
  root.style.left = `${full ? 0 : box.left + box.width * 0.5 - host.left}px`;
  root.style.top = `${full ? 0 : box.top + box.height * 0.5 - host.top}px`;
  stage.append(root);
  const fx = Object.create(Fx.get(sample.effect));
  fx.mount(root, { ...params, width: box.width, height: box.height });
  return { duration: fx.duration, render(time) {
    root.hidden = time < 0 || time >= fx.duration;
    if (number) number.style.visibility = root.hidden ? '' : 'hidden';
    fx.render(time >= fx.duration ? Infinity : time);
  } };
}
function createCard(samples) {
  let sample = samples[0];
  const card = el('article', 'gallery-card');
  card.dataset.effect = sample.effect;
  const heading = el('div', 'card-heading');
  heading.append(el('span', 'card-index', String(controllers.length + 1).padStart(2, '0')),
    el('h3', '', sample.effect));
  card.append(heading);
  const stageHost = el('div', 'stage-host');
  card.append(stageHost);
  const controls = el('div', 'controls');
  const play = el('button', 'play', '▶ 再生');
  const pause = el('button', 'pause', 'Ⅱ 一時停止');
  const loopLabel = el('label', 'loop-label');
  const loop = el('input', 'loop');
  loop.type = 'checkbox';
  loopLabel.append(loop, document.createTextNode('繰り返し'));
  const level = el('select', 'level');
  level.setAttribute('aria-label', `${sample.effect}の段階`);
  for (const [value, text] of [['light', '軽め'], ['normal', '通常'], ['rich', '派手']]) {
    const option = el('option', '', text);
    option.value = value;
    level.append(option);
  }
  level.value = sample.level;
  controls.append(play, pause, loopLabel, level);
  card.append(controls);
  const audio = sample.effect === 'gem-blessing' ? createAuditionAudio(__GALLERY_SOUNDS__) : null;
  let soundChoice;
  if (audio) {
    const audition = el('div', 'sound-controls');
    soundChoice = el('select', 'sound-choice');
    soundChoice.setAttribute('aria-label', '宝石の加護の音');
    for (const [value, label] of [['off', '無音'], ['C1', 'C1（手本）'], ['S1', 'S1 C1 に似せる'], ['S2', 'S2 頂点を合わせる'], ['S3', 'S3 さらさら・神聖']]) {
      const missing = gemSounds[value]?.some(note => !__GALLERY_SOUNDS__[note.file]);
      const option = el('option', '', missing ? `${label}（音源なし）` : label);
      option.value = value;
      option.disabled = Boolean(missing);
      soundChoice.append(option);
    }
    soundChoice.value = 'off';
    soundChoice.addEventListener('change', () => {
      stopPlayback();
      if (soundChoice.value !== 'off') unlockSound();
    });
    const volumeLabel = el('label', 'sound-volume-label', '音量');
    const volume = el('input', 'sound-volume');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '0.01';
    volume.value = String(defaultAuditionVolume);
    volume.addEventListener('input', () => audio.setVolume(Number(volume.value)));
    volumeLabel.append(volume);
    const repeat = el('button', 'sound-repeat', '5回続けて');
    repeat.type = 'button';
    repeat.addEventListener('click', () => startPlayback(0, 5));
    audition.append(soundChoice, volumeLabel, repeat);
    card.append(audition);
  }
  if (samples.length > 1) {
    const select = el('select', 'sample');
    select.setAttribute('aria-label', `${sample.effect}の見本`);
    for (const item of samples) {
      const option = el('option', '', item.label);
      option.value = item.id;
      select.append(option);
    }
    select.addEventListener('change', () => {
      sample = samples.find(item => item.id === select.value);
      level.value = sample.level;
      rebuild();
    });
    card.append(select);
  } else card.append(el('p', 'sample-label', sample.label));
  const seekRow = el('div', 'seek-row');
  const seek = el('input', 'seek');
  seek.type = 'range';
  seek.min = '0';
  seek.step = '0.01';
  seek.setAttribute('aria-label', `${sample.effect}の時刻（秒）`);
  const clock = el('output', 'clock');
  seekRow.append(seek, clock);
  card.append(seekRow);
  const note = el('p', 'timing-note');
  card.append(note);
  const strip = el('div', 'filmstrip');
  strip.setAttribute('aria-label', 'コマの帯');
  card.append(strip);
  document.querySelector('#effects .cards').append(card);

  let stage, shown = null, duration = 0, time = 0, playing = false, startedAt = 0;
  let playbackRequest = 0, remainingPlays = 0, nextRepeatAt = null, playbackEnd = 0;
  const setTime = value => {
    time = Math.max(0, Math.min(duration, value));
    seek.value = String(time);
    clock.value = `${time.toFixed(2)} / ${duration.toFixed(2)} 秒`;
    shown.render(time);
  };
  function rebuild() {
    stopPlayback();
    shown?.render(Infinity);
    stageHost.replaceChildren();
    strip.replaceChildren();
    stage = createStage(stageHost);
    shown = mountSample(stage, sample, level.value);
    ({ duration } = shown);
    seek.max = String(duration);
    card.dataset.level = level.value;
    card.dataset.sample = sample.id;
    note.textContent = `${duration.toFixed(2)}秒 · コマを押すとその時刻へ`;
    // 各コマは複製DOMを使わず、別の台・別の実体でmountから描く。
    const interval = duration <= 0.8 ? 0.1 : 0.2;
    const times = Array.from({ length: Math.ceil(duration / interval) + 1 }, (_, i) => Math.min(duration, Number((i * interval).toFixed(2))));
    for (const t of times) {
      const frame = el('button', 'film-frame');
      frame.type = 'button';
      frame.setAttribute('aria-label', `${t.toFixed(2)}秒へ移動`);
      const view = el('div', 'frame-view');
      const canvas = el('div', 'frame-canvas');
      view.append(canvas);
      frame.append(view, el('span', '', `${t.toFixed(1)}s`));
      strip.append(frame);
      // 先に実寸で測り、縮小は描画後に行う。
      const frameStage = createStage(canvas);
      frameStage.style.width = `${stage.offsetWidth}px`;
      mountSample(frameStage, sample, level.value).render(t);
      canvas.style.transform = `scale(${120 / stage.offsetWidth})`;
      view.style.height = `${stage.getBoundingClientRect().height * 120 / stage.offsetWidth}px`;
      frame.addEventListener('click', () => { stopPlayback(); setTime(t); });
    }
    setTime(audio ? 0 : duration * 0.45);
  }
  function unlockSound() {
    const report = error => console.warn('試聴の音声を開始できません', error);
    try {
      return audio.unlock(gemSounds[soundChoice.value])?.catch(report);
    } catch (error) {
      report(error);
    }
  }
  function stopPlayback() {
    playbackRequest++;
    playing = false;
    remainingPlays = 0;
    nextRepeatAt = null;
    audio?.stop();
  }
  function playAt(now, elapsed) {
    startedAt = now - elapsed * 1000;
    playing = true;
    const notes = gemSounds[soundChoice?.value];
    const audioEnd = notes ? audio.schedule(notes, elapsed, sample.params.mode === 'band' ? duration / 1.6 : 1) : 0;
    playbackEnd = Math.max(duration, audioEnd);
  }
  function startPlayback(elapsed, count = 0) {
    stopPlayback();
    setTime(elapsed);
    const request = playbackRequest;
    const start = () => {
      if (request !== playbackRequest) return;
      remainingPlays = count;
      playAt(performance.now(), elapsed);
    };
    const pending = audio && soundChoice.value !== 'off' ? unlockSound() : null;
    if (pending) return pending.then(start);
    else start();
  }
  play.addEventListener('click', () => startPlayback(time >= duration ? 0 : time));
  pause.addEventListener('click', stopPlayback);
  seek.addEventListener('input', () => { stopPlayback(); setTime(Number(seek.value)); });
  level.addEventListener('change', rebuild);
  controllers.push({ rebuild, tick(now) {
    if (nextRepeatAt !== null && now >= nextRepeatAt) {
      nextRepeatAt = null;
      playAt(now, 0);
    }
    if (!playing) return;
    let next = (now - startedAt) / 1000;
    if (next >= playbackEnd) {
      if (remainingPlays > 0) {
        if (--remainingPlays > 0) nextRepeatAt = now + 2000;
        next = duration;
        playing = false;
      } else if (loop.checked) {
        next %= playbackEnd;
        audio?.stop();
        playAt(now, next);
      } else {
        next = duration;
        playing = false;
      }
    }
    setTime(next);
  } });
  rebuild();
}
const groups = new Map();
for (const sample of effectSamples) {
  if (!groups.has(sample.effect)) groups.set(sample.effect, []);
  groups.get(sample.effect).push(sample);
}
for (const samples of groups.values()) createCard(samples);
function tick(now) {
  for (const controller of controllers) controller.tick(now);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
// 実寸の変化時だけ再mountする。横幅が同じ縦方向リサイズでは再生を止めない。
let previousWidth = document.documentElement.clientWidth;
window.addEventListener('resize', () => {
  const width = document.documentElement.clientWidth;
  if (width === previousWidth) return;
  previousWidth = width;
  for (const controller of controllers) controller.rebuild();
});

const passiveCard = document.querySelector('.gallery-passive-card');
if (passiveCard) {
  const passiveBadge = document.querySelector('.gallery-passive-token .new-passive-badge');
  passiveCard.innerHTML = window.HiddenPassiveFx.cover();
  document.querySelector('[data-passive-preview]').addEventListener('click', () => {
    passiveCard.innerHTML = '<div class="gallery-passive-name">瑠璃の装甲' + window.HiddenPassiveFx.cover(true) + '</div>';
    window.HiddenPassiveFx.observe(passiveCard, document.querySelector('[data-passive-level]').value);
    passiveBadge.hidden = false;
  });
  document.querySelector('[data-passive-end]').addEventListener('click', () => { passiveBadge.hidden = true; });
}
