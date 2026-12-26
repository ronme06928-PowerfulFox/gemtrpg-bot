/** 戦闘とラウンドの始まり。普段の盤面へ始まりの姿だけを足すので、終われば（飛ばしても）そのまま普段の盤面になる。 */

import { store } from '../core/BattleStore.js';
import { eventBus } from '../core/EventBus.js';
import { sound } from '../duel/sounds.js';
import { renderBoard } from './board.js';
import { OpeningCues, heardLandings, landings } from './opening_cues.js';

const EASE = 'cubic-bezier(.2, .8, .3, 1)';
const ENTER = 1950, NAMED = 1150; // 戦闘突入の長さと、ラウンドの題字の長さ（ms）
const TOOLS = { '#action-dock': '-105% 0', '#battle-bar': '0 105%', '#battle-hand': '0 110%', '#battle-canopy': '0 -105%' };

const DROP = 360, LAND = 86; // 速度の円の動きの長さと、床に着くまで（ms）。緩急が全体に掛かるので、着くのは早い

let running = [], layer = null, waiting = []; // waiting は、これから鳴る音をやめる関数

const light = () => window.Fx?.getLevel?.() === 'light';
const all = selector => [...document.querySelectorAll(`#map-token-layer .map-token[data-id] ${selector}`)];

function run(el, frames, options) {
    running.push(el.animate(frames, { fill: 'backwards', easing: EASE, ...options }));
}

/** 残りを終わりまで進める。 */
export function finishOpening() {
    const over = running;
    running = [];
    over.forEach(animation => animation.finish());
    layer?.remove();
    layer = null;
    for (const type of ['pointerdown', 'keydown']) window.removeEventListener(type, skip, true);
}

function skip() {
    cues.drop();
    waiting.splice(0).forEach(stop => stop?.());
    finishOpening();
}

function title(text, kind, delay, duration) {
    const box = document.createElement('div'), word = document.createElement('strong'), line = document.createElement('i');
    const options = { delay, duration, fill: 'both', easing: 'linear' };
    box.className = `opening-title is-${kind}`;
    word.textContent = text;
    box.append(word, line);
    layer.append(box);
    run(box, [{ opacity: 0 }, { opacity: 1, offset: .16 }, { opacity: 1, offset: .76 }, { opacity: 0 }], options);
    if (light()) return;
    run(word, [{ letterSpacing: '.7em', transform: 'scale(1.12)' }, { letterSpacing: '.32em', transform: 'none', offset: .34, easing: 'linear' },
        { letterSpacing: '.36em', transform: 'none' }], { ...options, easing: EASE });
    run(line, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)', offset: .4 }, { transform: 'scaleX(1)' }], { ...options, easing: EASE });
}

function tools(names, delay) {
    for (const name of names) {
        const el = document.querySelector(name);
        if (el) run(el, [{ translate: TOOLS[name], opacity: 0 }, { translate: '0 0', opacity: 1 }], { delay, duration: 420 });
    }
}

// 味方は画面の外から歩き、敵は影から現れる。
function walkIn(portrait, delay) {
    const away = portrait.getBoundingClientRect().right - document.getElementById('map-viewport').getBoundingClientRect().left + 30;
    run(portrait, [{ transform: `translateX(${-away}px)` }, { transform: 'none' }], { delay, duration: 900, easing: 'cubic-bezier(.25, .6, .4, 1)' });
    run(portrait, [{ translate: '0 0', rotate: '0deg' }, { translate: '0 -7px', rotate: '1.5deg' }, { translate: '0 0', rotate: '0deg' }],
        { delay, duration: 225, iterations: 4, easing: 'ease-in-out' });
}

function emerge(portrait, delay, duration) {
    run(portrait, [{ opacity: 0, transform: 'translateY(16px) scale(.94)' }, { opacity: 1, transform: 'none', offset: .45 }, { opacity: 1, transform: 'none' }],
        { delay, duration });
    run(portrait, [{ filter: 'brightness(0)' }, { filter: 'brightness(0)', offset: .55 }, { filter: 'brightness(1.7)', offset: .78 }, { filter: 'brightness(1)' }],
        { delay, duration, easing: 'linear' });
}

function enter() {
    title('戦闘突入', 'battle', light() ? 0 : 150, 1750);
    sound('enter');
    if (light()) return;
    const veil = document.createElement('div');
    veil.className = 'opening-veil';
    layer.prepend(veil);
    run(veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 1100, fill: 'both', easing: 'ease-out' });
    const count = { ally: 0, enemy: 0 };
    for (const portrait of all('.piece-portrait')) {
        const el = portrait.parentElement, side = el.dataset.side === 'enemy' ? 'enemy' : 'ally', n = count[side]++;
        el.getAnimations().forEach(animation => animation.cancel()); // 途中から出る人の動きは、登場に任せる
        if (side === 'ally') walkIn(portrait, 120 + n * 85);
        else if (el.classList.contains('is-boss')) emerge(portrait, 420, 1000);
        else emerge(portrait, 560 + n * 70, 850);
        run(el.querySelector('.piece-info'), [{ opacity: 0 }, { opacity: 1 }], { delay: 1300 + n * 35, duration: 350 });
    }
    // 続けて「ROUND N」を流す時は、速度と手札をそちらで入れる。
    const later = cues.next.length ? ['#battle-hand', '#battle-canopy'] : [];
    for (const el of [...all('.slot-badge-container'), ...later.map(name => document.querySelector(name))]) {
        if (el) run(el, [{ opacity: 0 }, { opacity: 0 }], { duration: ENTER });
    }
    tools(Object.keys(TOOLS).filter(name => !later.includes(name)), ENTER - 420);
}

function nameRound(round) {
    title(`ROUND ${round}`, 'round', light() ? 0 : 120, NAMED);
    sound('round');
    if (light()) return;
    // 速い順に降りる。順番がそのまま行動の順になる。
    const speed = badge => Number(store.state.slots?.[badge.dataset.slotId]?.initiative) || 0;
    const badges = all('.slot-badge').sort((a, b) => speed(b) - speed(a)), times = landings(badges.length);
    badges.forEach((badge, i) => run(badge, [{ opacity: 0, translate: '0 -46px', scale: 1.5 }, { opacity: 1, translate: '0 3px', scale: .92, offset: .7 },
        { opacity: 1, translate: '0 0', scale: 1 }], { delay: times[i], duration: DROP }));
    waiting = heardLandings(times).map(({ at, take }) => sound('speed', { wait: at + LAND, take }));
    tools(['#battle-hand', '#battle-canopy'], 520);
}

function show(name) {
    finishOpening();
    const viewport = document.getElementById('map-viewport');
    if (document.hidden || !viewport || (store.state.mode || 'battle') !== 'battle') return cues.drop();
    renderBoard(); // 届いた人と速度を、動かす前に出しておく
    layer = document.createElement('div');
    layer.className = 'battle-opening';
    layer.setAttribute('aria-hidden', 'true');
    viewport.append(layer);
    for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, skip, true);
    if (name === 'enter') enter();
    else nameRound(name);
    const own = layer;
    Promise.allSettled(running.map(animation => animation.finished)).then(() => {
        if (layer !== own) return;
        finishOpening();
        cues.play();
    });
}

const cues = new OpeningCues(show, { blocked: () => !!layer || !!window.HollowMap?.covering() });

export function initializeOpening() {
    const reset = () => {
        cues.reset();
        finishOpening();
    };
    store.subscribe(state => cues.follow(state));
    eventBus.on('battle:round:started', ({ round }) => { if (round) cues.start(Number(round)); });
    eventBus.on('battle:resolve:ready', () => sound('ready'));
    eventBus.on('battle:room:changed', reset);
    eventBus.on('battle:connection:lost', reset);
    eventBus.on('battle:resolve:start:requested', skip);
    eventBus.on('battle:phase:will-change', skip);
    // play は、地図の幕が開いた時に、待たせていた分を流す。
    window.BattleOpening = { play: () => cues.play(), sound };
}
