/**
 * 動画の中で動かす、アプリ本番の盤面（iframe の中身）。
 * 記録した1ラウンドの場面を入れ、渡された時刻の絵を描くだけ。通信・進行役・音・時計は使わない。
 */

import { renderBoard, setupBoard } from '../../../../static/js/battle/board/board.js';
import { finishOpening, initializeOpening } from '../../../../static/js/battle/board/opening.js';
import { bindArrowButton } from '../../../../static/js/battle/board/overlay.js';
import { initializeResolveStart } from '../../../../static/js/battle/board/resolve_start.js';
import { fillPage } from '../../../../static/js/battle/board/skill_page.js';
import { boardPresentationCoordinator as board } from '../../../../static/js/battle/core/BoardPresentationCoordinator.js';
import { store } from '../../../../static/js/battle/core/BattleStore.js';
import { eventBus } from '../../../../static/js/battle/core/EventBus.js';
import { openFilm } from '../../../../static/js/battle/duel/film.js';
import { facesOf, openingHp, playlist } from '../../../../static/js/battle/duel/record.js';

const { before, after, skills } = window.ROUND;
const FONTS = ['900 20px Cinzel', '20px "Zen Antique"'];
const [SKILL] = Object.keys(skills);
const slotOf = side => Object.keys(before.slots).find(id => before.slots[id].team === side);
const [ALLY, ENEMY] = [slotOf('ally'), slotOf('enemy')];

const sat = x => Math.min(1, Math.max(0, x));
const smooth = x => sat(x) ** 2 * (3 - 2 * sat(x));
const frame = () => new Promise(done => requestAnimationFrame(done));
const loaded = img => (img.complete ? img.decode() : new Promise((done, fail) => Object.assign(img, { onload: done, onerror: fail })));

// ---- 場面 -------------------------------------------------------------------

const QUIET = { resolvePresentation: null, resolveReady: false, resolveReadyInfo: {}, redirects: [], timeline: [], intents: {}, slots: {} };
const NONE = { sourceSlotId: null, editing: false, sent: false, skillId: null, targetSlotId: null, notice: '' };
const free = slots => Object.fromEntries(Object.entries(slots).map(([id, slot]) => [id, { ...slot, locked_target: false, locked_by_slot: null }]));
const withFp = (state, fp) => state.characters.map(char => ({ ...char, states: [{ name: 'FP', value: fp[char.type] }] }));
const select = { ...before, ...QUIET, slots: free(before.slots), declare: NONE };
const rolled = speeds => Object.fromEntries(Object.entries(select.slots).map(([id, slot]) => [id, { ...slot, initiative: speeds[slot.team] }]));
const ended = { ...after, ...QUIET, phase: 'select', is_round_ended: false, declare: NONE };

const won = withFp(after, { ally: 1, enemy: 0 }); // 記録は終了時まで進んだ後なので、勝利の分だけに戻す

/** 場面ごとの盤面の状態。round は「ROUND N」から始まり、resolve は「解決開始」の応え、duel は対決の映像。 */
const SCENES = {
    idle: { state: { ...select, slots: {} } },
    round1: { state: select, round: 1 },
    declare: { state: { ...select, declare: { ...NONE, sourceSlotId: ALLY } } },
    picked: { state: { ...select, declare: { ...NONE, sourceSlotId: ALLY, editing: true, skillId: SKILL } } },
    aimed: { state: { ...select, intents: { [ENEMY]: before.intents[ENEMY] } } },
    matched: { state: { ...select, intents: before.intents } },
    resolve: { state: { ...select, intents: before.intents }, resolve: true },
    duel: { state: { ...after, resolvePresentation: null, characters: won }, duel: true },
    returned: { state: { ...ended, characters: won } },
    ended: { state: ended },
    round2: { state: { ...ended, round: 2, slots: rolled({ ally: 5, enemy: 3 }) }, round: 2 },
};

let now = null, film = null, moves = [], heard = [];
const sounds = {}; // 場面ごとに、本番が鳴らそうとした音

window.SoundFx = {
    playNamed(name, when, { gain = 1, take = 0 } = {}) {
        heard.push({ name, at: Math.max(0, (when - performance.now()) / 1000), gain, take });
        return () => {};
    },
};

/** 今かかった動きを止め、時刻で動かせるように持っておく。 */
function hold() {
    moves = document.getAnimations();
    moves.forEach(move => move.pause());
    // 寄りと手札は、動画のカメラと hand で動かす。
    moves.filter(move => ['game-map', 'battle-hand'].includes(move.effect.target.id)).forEach(move => move.cancel());
}

/** 題字は次のコマで始まるので、その1回だけを今すぐ動かす。 */
function startRound(round) {
    const later = window.requestAnimationFrame;
    window.requestAnimationFrame = run => run(performance.now());
    eventBus.emit('battle:room:changed');
    eventBus.emit('battle:round:started', { round });
    window.requestAnimationFrame = later;
}

function openDuel() {
    const steps = playlist(after.resolveTrace), opening = openingHp(steps);
    board.freeze('resolve-flow');
    board.rewind(opening, facesOf(steps));
    film = openFilm(steps, opening, store.state);
}

function leave() {
    finishOpening();
    moves.forEach(move => move.cancel());
    moves = [];
    eventBus.emit('battle:resolve:flow:completed');
    film?.close(0);
    film = null;
    document.querySelectorAll('.duel-layer').forEach(el => el.remove());
}

function enter(name) {
    if (now === name) return;
    if (now) leave();
    now = name;
    heard = sounds[name] = [];
    const scene = SCENES[name];
    store.initialize(scene.state);
    if (scene.duel) return openDuel();
    renderBoard();
    // 増減の光は実時間で消える。前の場面によって残らないよう、すぐ外す。
    for (const el of document.querySelectorAll('.piece-number')) el.classList.remove('is-hit', 'is-healed');
    if (scene.round) startRound(scene.round);
    if (scene.resolve) eventBus.emit('battle:resolve:start:requested');
    if (scene.round || scene.resolve) hold();
}

/**
 * 1枚を描く。t は場面が始まってからの秒、f は対決のコマ。
 * hand・page は手札と大きな札の出具合、arrow は矢印の伸び具合、flash は矢印の明るさの上乗せ（どれも0〜1）。
 */
function draw({ scene = 'idle', t = 0, f = 0, hand = 0, page = 0, arrow = 1, flash = 0 } = {}) {
    enter(scene);
    moves.forEach(move => { if (move.playState !== 'idle') move.currentTime = t * 1000; });
    film?.draw(f);
    const style = (id, values) => Object.assign(document.getElementById(id).style, values);
    style('battle-hand', { opacity: smooth(hand * 2), transform: `translateY(${(1 - smooth(hand)) * 110}%)` });
    style('video-page', { opacity: smooth(page), transform: `translate(-50%, ${(1 - smooth(page)) * 24}px)` });
    style('map-arrow-layer', { clipPath: `inset(0 0 0 ${(1 - smooth(arrow)) * 100}%)`, filter: flash ? `brightness(${1 + flash})` : '' });
    for (const box of document.querySelectorAll('.slot-badge-container')) box.style.opacity = SCENES[scene].resolve ? 1 - smooth((t - .3) / .3) : 1;
    // 対決の映像は足元の数値を出さないので、前後で薄くしてつなぐ。
    const info = film ? '' : scene === 'resolve' ? 1 - smooth((t - 1) / .4) : scene === 'returned' ? smooth(t / .4) : 1;
    for (const el of document.querySelectorAll('.piece-info')) el.style.opacity = info;
}

// ---- 用意 -------------------------------------------------------------------

/** 立ち絵の切り抜き・背景・字体は後から届く。全部そろうまで待つ。 */
async function settle() {
    await Promise.all(FONTS.map(font => document.fonts.load(font, '基本の一太刀 ROUND 0123456789')));
    const missing = () => [...document.querySelectorAll('.map-token .piece-portrait')].some(el => !el.querySelector('img, .piece-initial'));
    while (missing()) await frame();
    await Promise.all([...document.querySelectorAll('.map-token img')].map(loaded));
    await loaded(Object.assign(new Image(), { src: window.RUIN }));
}

function addPage() {
    const page = Object.assign(document.createElement('article'), { id: 'video-page', className: 'skill-page' });
    fillPage(page, before.characters.find(char => char.type === 'ally'), { id: SKILL, name: skills[SKILL]['デフォルト名称'], foot: '味方（速度 6）' });
    document.getElementById('map-viewport').append(page);
}

async function open() {
    window.allSkillData = skills;
    Object.defineProperty(document, 'hidden', { get: () => false }); // 裏のタブで開いても題字を出す
    store.initialize(SCENES.idle.state);
    board.initialize();
    initializeOpening();
    initializeResolveStart();
    setupBoard();
    const arrows = document.createElement('button');
    bindArrowButton(arrows);
    arrows.click(); // 敵の狙いを「全部」出す
    addPage();
    draw();
    await settle();
    // 開いた直後は、駒の絵が仮の細かさで残ることがある。場面を一巡させて描き直させる。
    for (const scene of [...Object.keys(SCENES), 'idle']) {
        draw({ scene, t: 1, f: 100, hand: 1, page: 1 });
        if (film) sounds.duel = [...film.cues.values()].flat();
        await frame();
        await frame();
    }
}

/** 場面を描いた後の、要素の場所。{ x, y, w, h }（盤面の座標）。 */
function rect(selector) {
    const { left, top, width, height } = document.querySelector(selector).getBoundingClientRect();
    return { x: left, y: top, w: width, h: height };
}

/** sounds は場面ごとの音（at は場面が始まってからの秒。対決だけはコマ）。 */
window.Board = { ready: open(), sounds, rect, draw };
