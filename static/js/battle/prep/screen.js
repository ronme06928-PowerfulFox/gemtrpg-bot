/**
 * 戦闘準備の画面（計画73 73-3b）。通常ルームの戦闘準備中だけ、ルームの上に重ねる。
 * プレイヤーには GM が準備を始めた時に開き、GM はいつでも開ける。
 */

import { canPrepare } from '../board/prep.js';
import { store } from '../core/BattleStore.js';
import { createGm } from './gm.js';
import { createPlayer } from './player.js';
import { createStage } from './stage.js';

const isGm = () => typeof currentUserAttribute !== 'undefined' && currentUserAttribute === 'GM';
let screen = null, dismissed = false;

/** 今この人が準備画面を開けるか。 */
const available = state => canPrepare(state, !!window.PracticeRoom?.active) && (isGm() || !!state.battle_prep);

// 同じ中身なら触らない。替える時は、スクロールの位置とキーボードの位置を残す。
function fill(el, html, keepScroll = true) {
    if (el.prepHtml === html) return;
    const scroll = keepScroll ? el.scrollTop : 0, active = el.contains(document.activeElement) ? document.activeElement.dataset : null;
    el.prepHtml = html;
    el.innerHTML = html;
    el.scrollTop = scroll;
    if (active?.act) [...el.querySelectorAll('[data-act]')].find(row => row.dataset.act === active.act && row.dataset.key === active.key)?.focus({ preventScroll: true });
}

function open() {
    const gm = isGm(), socket = window.socket, listeners = [];
    const root = document.createElement('div');
    root.className = `prep-screen is-${gm ? 'gm' : 'player'}`;
    root.dataset.theme = 'night';
    root.tabIndex = -1;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '戦闘準備');
    root.innerHTML = `<header class="prep-top"><h1>戦闘準備</h1><div></div></header>${gm ? '<aside class="prep-queue"></aside>' : ''}
        <section class="prep-field"><div class="prep-over"></div></section><aside class="prep-panel"></aside><footer class="prep-foot"></footer>`;
    const part = name => root.querySelector(name), field = part('.prep-field'), panel = part('.prep-panel');

    // 入り直した直後は、ルーム名が決まる前に開く。
    const send = (event, data) => socket.emit(event, { room: currentRoomName, ...data });
    const listen = (event, act) => {
        socket.on(event, act);
        listeners.push([event, act]);
    };
    const tools = { send, listen, refresh: () => draw() };
    const role = gm ? createGm(tools) : createPlayer(tools);
    const stage = createStage(field, {
        canMove: role.canMove, onPick: role.onPick,
        onSwap: (row, other) => (row.ally ? send('request_swap_posts', { character_id: row.key, other_id: other }) : role.onSwap(row, other)),
    });

    function draw() {
        const state = store.state, prep = state.battle_prep || null;
        const allies = state.characters.filter(char => char.type !== 'enemy' && window.isPlacedCharacter(char) && char.hp > 0).sort((a, b) => a.post - b.post);
        const players = (typeof currentRoomUserList === 'undefined' ? [] : currentRoomUserList).filter(user => user.attribute !== 'GM')
            .map(user => ({ id: user.user_id, name: user.username, ready: !!prep?.ready.includes(user.user_id) }));
        const view = role.view({ prep, allies, players, background: state.battle_map_data?.background_image });
        root.style.setProperty('--prep-background', view.background ? `url(${JSON.stringify(view.background)})` : 'none');
        fill(part('.prep-top > div'), view.top);
        if (gm) fill(part('.prep-queue'), view.queue);
        fill(part('.prep-over'), view.field);
        fill(panel, view.panel.html, panel.dataset.subject === String(view.panel.subject));
        panel.dataset.subject = view.panel.subject;
        fill(part('.prep-foot'), view.foot);
        const readyOf = char => (prep && players.some(user => user.id === char.owner_id) ? prep.ready.includes(char.owner_id) : undefined);
        stage({ ...view.stage, allies: allies.map(char => ({ key: char.id, ally: true, char, ready: readyOf(char) })) });
    }

    root.addEventListener('click', event => {
        const el = event.target.closest('[data-act]');
        if (!el) return;
        if (el.dataset.act === 'close') { dismissed = true; close(); }
        else role.act[el.dataset.act](el.dataset.key, el);
    });
    root.addEventListener('change', event => {
        const { change, key } = event.target.dataset;
        if (change) role.act[change](key, event.target);
    });
    listen('user_list_updated', draw);
    const resized = new ResizeObserver(draw);
    document.body.append(root);
    resized.observe(field);
    root.focus();
    screen = {
        draw,
        remove() {
            resized.disconnect();
            listeners.forEach(([event, act]) => socket.off(event, act));
            root.remove();
        },
    };
    draw();
}

function close() {
    screen?.remove();
    screen = null;
}

function follow(state) {
    if (!state.battle_prep) dismissed = false;
    if (!available(state)) close();
    else if (screen) screen.draw();
    else if (!isGm() && !dismissed) open();
}

store.subscribe(follow);
window.BattlePrepScreen = { available, open: () => { if (!screen && available(store.state)) open(); } };
