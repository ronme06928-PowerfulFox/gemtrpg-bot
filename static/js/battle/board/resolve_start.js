/** 解決の始まり。「解決開始」が押された瞬間に応え、計算が終わるまでの間をつなぐ。長さは決めず、結果が届いたらすぐ再生へ移る。 */

import { eventBus } from '../core/EventBus.js';
import { store } from '../core/BattleStore.js';
import { sound } from '../duel/sounds.js';

const PUSH = 1.04, SLOW = 5000; // 待つ間に寄る倍率と、かける時間（ms）
const BACK = 120; // 寄りを戻す時間。再生のカメラへ移る長さに合わせる（ms）
const EASE = 'cubic-bezier(.4, 0, .8, .4)';

let running = null; // 始まってから、盤面が宣言へ戻るまでの動き

function run(id, frames, options) {
    const move = document.getElementById(id)?.animate(frames, options);
    if (move) running.push(move);
}

// 固定した盤面では CSS がすぐに隠すので、消えるまでは見せておく。
const leave = (id, away) => run(id, [{ visibility: 'visible', translate: '0 0', opacity: 1 }, { visibility: 'visible', translate: away, opacity: 0 }],
    { duration: 300, easing: EASE });

function start() {
    if (running || (store.state.mode || 'battle') !== 'battle') return;
    running = [];
    sound('resolve');
    if (window.Fx?.getLevel?.() === 'light') return;
    run('map-arrow-layer', [{ visibility: 'visible', opacity: 1, filter: 'brightness(1)' }, { visibility: 'visible', opacity: 1, filter: 'brightness(2)', offset: .3 },
        { visibility: 'visible', opacity: 0, filter: 'brightness(1.4)' }], { duration: 420, easing: 'ease-out' });
    leave('battle-hand', '0 60%');
    leave('battle-canopy', '0 -100%');
    run('game-map', [{ scale: 1 }, { scale: PUSH }], { duration: SLOW, easing: 'cubic-bezier(.1, .6, .4, 1)', fill: 'forwards' });
}

// 再生が始まる。寄った分を、再生のカメラへ移る間に戻す。
function settle() {
    if (!running?.length) return;
    const from = getComputedStyle(document.getElementById('game-map')).scale;
    cancel();
    run('game-map', [{ scale: from }, { scale: 1 }], { duration: BACK, easing: 'ease-out' });
}

function cancel() {
    running?.splice(0).forEach(move => move.cancel());
}

function reset() {
    cancel();
    running = null;
}

export function initializeResolveStart() {
    eventBus.on('battle:resolve:start:requested', start);
    eventBus.on('battle:phase:will-change', ({ to }) => { if (String(to).startsWith('resolve_')) start(); });
    eventBus.on('battle:resolve:flow:opened', settle);
    for (const over of ['battle:resolve:flow:completed', 'battle:error', 'battle:connection:lost', 'battle:room:changed']) eventBus.on(over, reset);
}
