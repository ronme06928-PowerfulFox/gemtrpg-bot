/**
 * 戦闘準備の操作。駒を順に押すかドラッグして立ち位置を入れ替え、GMは整列とボスの指定もする。
 * 結果は posts_changed と state_updated で届くので、ここでは盤面を先回りして変えない。
 */

import { bindDrag } from './drag.js';

let state = null;     // 直近に描いた盤面の状態
let selectedId = null;
let bar = null;

const isGm = () => typeof currentUserAttribute !== 'undefined' && currentUserAttribute === 'GM';
const movable = char => window.canControlCharacter(char.id);
const find = id => state?.characters?.find(char => String(char.id) === String(id));
const selected = () => selectedId === null ? null : find(selectedId);
const send = (event, data) => window.socket.emit(event, { room: currentRoomName, ...data });
const ready = () => canPrepare(state, !!window.PracticeRoom?.active);

/** 立ち位置を変えられるのは、戦闘準備中の通常ルームだけ。 */
export function canPrepare(state, practice) {
    return state?.combat_phase === 'ready' && state.play_mode !== 'hollow' && !practice;
}

/** 駒を押した時の、次に選んでいる駒と入れ替える2人。 */
export function choose(selected, char, movable) {
    if (selected?.id === char.id) return { selected: null };
    if (selected && selected.type === char.type) return { selected: null, swap: [selected.id, char.id] };
    return { selected: movable(char) ? char.id : selected?.id ?? null };
}

function swap(first, second) {
    send('request_swap_posts', { character_id: first, other_id: second });
}

function press(id) {
    const result = choose(selected(), find(id), movable);
    selectedId = result.selected;
    if (result.swap) swap(...result.swap);
    draw();
}

export function bindPrep(el, id) {
    el.addEventListener('click', () => { if (ready() && find(id)) press(id); });
    bindDrag(el, {
        canDrag: () => ready() && movable(find(id)),
        onDrop: target => {
            selectedId = null;
            if (target && ready()) swap(id, target.dataset.id);
            draw();
        },
    });
}

function button(text, onclick) {
    const el = document.createElement('button');
    Object.assign(el, { type: 'button', className: 'room-op room-op--prepare', textContent: text, onclick });
    return el;
}

function createBar() {
    const note = document.createElement('span');
    note.setAttribute('role', 'status');
    const reset = button('整列', () => send('request_reset_posts'));
    reset.title = '加わった順に並べ直す';
    const boss = button('', () => {
        const id = selected().id;
        selectedId = null;
        send('request_set_boss', { character_id: id === state.boss_id ? null : id });
        draw();
    });
    const root = document.createElement('div');
    root.className = 'prep-bar';
    root.append(note, reset, boss);
    return { root, note, reset, boss };
}

function draw() {
    const placed = ready() ? state.characters.filter(window.isPlacedCharacter) : [];
    if (!placed.some(char => String(char.id) === String(selectedId))) selectedId = null;
    const char = selected(), gm = isGm();

    for (const el of document.getElementById('map-token-layer').querySelectorAll('.map-token')) {
        const own = placed.find(row => String(row.id) === el.dataset.id);
        el.classList.toggle('is-movable', !!own && movable(own));
        el.classList.toggle('is-picked', el.dataset.id === String(selectedId));
    }

    const shown = placed.some(movable);
    if (bar) bar.root.hidden = !shown;
    if (!shown) return;
    bar ||= createBar();
    const home = document.getElementById('battle-prep-actions');
    if (bar.root.parentElement !== home) home.append(bar.root);
    bar.note.textContent = char ? `${char.name}　入れ替える相手を選択` : 'ドラッグ、または2人を順に選んで入れ替え';
    bar.reset.hidden = bar.boss.hidden = !gm;
    bar.boss.disabled = char?.type !== 'enemy';
    bar.boss.textContent = char && char.id === state.boss_id ? 'ボスを解除' : '♛ ボスに指定';
    bar.boss.title = bar.boss.disabled ? '敵を1体選ぶと使えます' : '';
}

export function renderPrep(next) {
    state = next;
    draw();
}
