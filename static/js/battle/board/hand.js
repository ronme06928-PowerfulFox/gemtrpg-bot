/** 手札。盤面の下に、使う人物・技の札・進行の操作を並べる。決まりは declare_rules、選択は declaration が持つ。 */

import { MatchOdds } from '../components/MatchOdds.js';
import { store } from '../core/BattleStore.js';
import { boardPresentationCoordinator } from '../core/BoardPresentationCoordinator.js';
import { accepts, actorOf, arrange, blocked, candidates, canUse, declared, estimate, lockOf, needsTarget, payload,
    scopeName, skillName } from '../core/declare_rules.js';
import { intentPerformance } from '../core/IntentPerformance.js';
import { socketClient } from '../core/SocketClient.js';
import { readIntents } from './arrow_graph.js';
import { cardArt } from './card_art.js';
import { declaration } from './declaration.js';
import { closeDetail } from './detail.js';
import { portraitOf } from './portrait.js';
import { costText, fillPage, kindsOf, powerText } from './skill_page.js';
import { drawSupplies, resetSupplies } from './supplies.js';

const CARD = 136, OVERLAP = 20; // 札の幅と、盤面に重なる高さ（px）
const LEVELS = ['非常に有利', '有利', '拮抗', '不利', '非常に不利'];

let state = null, parts = null;
let view = null;  // 開いている一覧・絞り込み・ページ
const cards = new Map(); // 描いてある札。技の id → { el, key }

const odds = new MatchOdds(body => socketClient.requestMatchOdds(body), () => paintOdds());

// ---- 並べ方 ---------------------------------------------------------------

export const fanSize = room => Math.max(4, Math.min(8, Math.floor((room - CARD) / (CARD + 4)) + 1));

export function fan(count, room) {
    const step = Math.min(CARD + 10, (room - CARD) / Math.max(1, count - 1));
    return Array.from({ length: count }, (_, i) => {
        const k = i - (count - 1) / 2;
        return { left: room / 2 + k * step - CARD / 2, turn: k, drop: k * k * .9 };
    });
}

// ---- 案内 -----------------------------------------------------------------

function describe(slot) {
    const { initiative } = state.slots[slot];
    return actorOf(state, slot)?.name + (initiative == null ? '' : `（速度 ${initiative}）`);
}

/** 次にすることの案内。 */
export function note(next = state) {
    state = next;
    const { source, skillId, targetSlotId, committed, draft } = declared(state);
    if (state.declare.notice) return state.declare.notice;
    if (!source) return Object.keys(state.slots).some(id => canUse(state, id)) ? '自分の速度を押すと、手札が開きます' : '宣言できる速度がありません';
    const name = skillId && skillName(actorOf(state, source), skillId), lock = lockOf(state, source);
    if (payload(state, source, skillId, targetSlotId)) {
        const target = !needsTarget(skillId) ? scopeName(skillId) : describe(targetSlotId);
        return `${committed && !draft ? '確定　' : ''}${name}　→　${target}`;
    }
    if (lock && targetSlotId === lock) return `対象固定　${describe(lock)}に応戦`;
    if (skillId) return `${name}　${scopeName(skillId).startsWith('味方') ? '味方' : '対象'}の速度を押す`;
    return targetSlotId ? `対象　${describe(targetSlotId)}` : '技を選び、相手の速度を押す（ドラッグも可）';
}

// ---- 札 -------------------------------------------------------------------

function element(tag, className = '', text = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}


function drawCard(card, { id, name }) {
    const { source, skillId, targetSlotId } = declared(state), actor = actorOf(state, source), skill = window.allSkillData[id] || {};
    const reason = blocked(state, source, id);
    const row = [name, powerText(actor, id), scopeName(id), reason || costText(id), !!reason,
        !!targetSlotId && !accepts(state, source, targetSlotId, id), id === skillId];
    const key = JSON.stringify(row);
    if (card.key === key) return;
    card.key = key;
    const [, range, scope, cost, off, apart, chosen] = row;
    card.el.dataset.category = skill['分類'] || '';
    card.el.setAttribute('aria-disabled', String(off));
    card.el.setAttribute('aria-pressed', String(chosen));
    card.el.setAttribute('aria-label', [name, skill['分類'], scope, cost || '消費なし'].filter(Boolean).join('　'));
    card.el.classList.toggle('is-off', off);
    card.el.classList.toggle('is-apart', apart);
    card.el.classList.toggle('is-long', [...name].length > 8);
    card.el.innerHTML = `<span class="card-band"><em></em><span></span></span>${cardArt(skill)}<b></b><strong></strong><small><span></span><i></i></small>`;
    const [category, kinds] = card.el.firstChild.children, [scopeCell, costCell] = card.el.lastChild.children;
    category.textContent = skill['分類'] || '';
    kinds.textContent = kindsOf(skill);
    card.el.children[2].textContent = name;
    card.el.children[3].textContent = range;
    scopeCell.textContent = scope;
    costCell.textContent = cost;
}

function createCard(id) {
    const el = element('button', 'skill-card');
    el.type = 'button';
    el.dataset.skillId = id;
    el.onclick = () => {
        view.quiet = id; // 選んだ直後は、盤面の速度を隠さない
        hidePage();
        declaration.choose(id);
        if (view.library && !el.classList.contains('is-off')) closeLibrary();
    };
    el.onpointerenter = () => { if (view.quiet !== id) showPage(id, el); };
    el.onpointerleave = () => { view.quiet = null; hidePage(); };
    el.onfocus = () => { if (el.matches(':focus-visible')) showPage(id, el); };
    el.onblur = hidePage;
    return { el, key: null };
}

/** rows の札を box に並べる。残る札は作り直さず、触れている札が途中で消えないようにする。 */
function drawCards(box, rows) {
    const shown = new Set(rows.map(row => row.id));
    for (const [id, { el }] of cards) if (!shown.has(id)) { el.remove(); cards.delete(id); }
    rows.forEach((row, i) => {
        if (!cards.has(row.id)) cards.set(row.id, createCard(row.id));
        const card = cards.get(row.id);
        drawCard(card, row);
        if (box.children[i] !== card.el) box.insertBefore(card.el, box.children[i] || null);
    });
    if (view.page && !shown.has(view.page)) hidePage();
    paintOdds();
}

// 相手の技が決まっている時だけ、見えている札の戦況予測を聞く。
function askOdds(rows) {
    const { source, targetSlotId } = declared(state), intents = readIntents(state);
    const foe = targetSlotId && intents.get(targetSlotId);
    const skills = rows.map(row => row.id).filter(id => foe?.skillId && accepts(state, source, targetSlotId, id) && !blocked(state, source, id));
    if (!skills.length) return odds.clear();
    const others = Object.fromEntries(Object.entries(state.intents).filter(([slot]) => slot !== source));
    odds.update({ room: state.room_id || state.room_name, battle: state.battle_id, source, target: targetSlotId,
        opponent: [foe.skillId, foe.targetSlotId], priority: skills.includes(declared(state).skillId) ? declared(state).skillId : null, skills,
        characters: state.characters, intents: others, slots: state.slots, timeline: state.timeline });
}

function paintOdds() {
    for (const [id, { el }] of cards) {
        const level = odds.rows[id]?.advantage;
        let chip = el.querySelector('.card-odds');
        if (!LEVELS.includes(level)) { chip?.remove(); continue; }
        if (!chip) el.append(chip = element('span', 'card-odds'));
        chip.dataset.level = level;
        chip.textContent = level;
    }
}

// ---- 大きな札 --------------------------------------------------------------

function drawPage(box, id) {
    const { source, skillId, targetSlotId } = declared(state), actor = actorOf(state, source);
    const target = needsTarget(id) ? targetSlotId && accepts(state, source, targetSlotId, id) && describe(targetSlotId) : scopeName(id);
    fillPage(box, actor, { id, name: skillName(actor, id), reason: blocked(state, source, id), foot: describe(source) + (target ? `　→　${target}` : '') });
    box.classList.toggle('is-chosen', id === skillId);
}

function showPage(id, el) {
    view.page = id;
    if (view.library) return drawPage(parts.reader, id);
    const box = parts.page, viewport = document.getElementById('map-viewport').getBoundingClientRect();
    drawPage(box, id);
    box.hidden = false;
    const card = el.getBoundingClientRect(), top = parts.root.getBoundingClientRect().top - viewport.top;
    const limit = viewport.width - box.offsetWidth - 8;
    let left = Math.max(8, Math.min(limit, card.left + card.width / 2 - viewport.left - box.offsetWidth / 2));
    // 使う人物の駒を隠さない側へ寄せる。
    const piece = document.querySelector(`#map-token-layer .map-token[data-id="${CSS.escape(state.slots[declared(state).source].actor_id)}"]`)?.getBoundingClientRect();
    if (piece) {
        const from = piece.left - viewport.left - 10, to = piece.right - viewport.left + 10;
        if (left < to && left + box.offsetWidth > from) {
            left = [from - box.offsetWidth, to].filter(x => x >= 8 && x <= limit).sort((a, b) => Math.abs(a - left) - Math.abs(b - left))[0] ?? left;
        }
    }
    Object.assign(box.style, { left: `${left}px`, bottom: `${viewport.height - top + 6}px`, maxHeight: `${top - 90}px` });
}

function hidePage() {
    view.page = null;
    if (!view.library) parts.page.hidden = true;
}

// ---- 人物 -----------------------------------------------------------------

function drawActor(actor) {
    const box = parts.actor, { source, skillId } = declared(state);
    if (box.dataset.actor !== String(actor.id) || box.dataset.image !== (actor.image || '')) {
        box.dataset.actor = actor.id;
        box.dataset.image = actor.image || '';
        const face = box.querySelector('.hand-face');
        face.textContent = [...actor.name][0] || '？';
        if (actor.image) portraitOf(actor.image).then(({ src }) => {
            if (!src || box.dataset.actor !== String(actor.id)) return;
            const img = element('img');
            img.alt = '';
            window.PortraitScene.show(img, src);
            face.replaceChildren(img);
        });
    }
    box.dataset.side = state.slots[source].team;
    box.querySelector('b').textContent = actor.name;
    const own = Object.entries(state.slots).filter(([, slot]) => String(slot.actor_id) === String(actor.id))
        .sort(([, a], [, b]) => (a.index_in_actor ?? 0) - (b.index_in_actor ?? 0));
    box.querySelector('.hand-slots').replaceChildren(...own.map(([id, slot]) => {
        const done = !!state.intents[id]?.committed, el = element('button', done ? 'is-done' : '', String(slot.initiative ?? '―'));
        el.type = 'button';
        el.disabled = !canUse(state, id);
        el.setAttribute('aria-pressed', String(id === source));
        el.setAttribute('aria-label', `速度 ${slot.initiative ?? 'なし'}${done ? '　確定済み' : ''}`);
        el.onclick = () => declaration.select(id);
        return el;
    }));
    box.querySelector('.hand-purse').replaceChildren(...['HP', 'MP', 'FP'].map(type => {
        const { now, left } = estimate(state, source, type, skillId), max = type === 'HP' ? actor.maxHp : type === 'MP' ? actor.maxMp : null;
        const text = left < 0 ? `不足 ${-left}` : left !== now ? `${now} → ${left}` : max ? `${now} / ${max}` : now;
        return element('span', left < 0 ? 'is-short' : left !== now ? 'is-spending' : '', `${type} ${text}`);
    }));
}

// ---- 操作 -----------------------------------------------------------------

function drawActions(select) {
    const { commit = '', cancel = '', uncommit = false, next = null } = select ? declaration.actions() : {};
    const { buttons } = parts;
    for (const [key, text] of Object.entries({ commit, cancel, uncommit: uncommit ? '確定取消' : '',
        next: next ? `次の速度 ${state.slots[next]?.initiative ?? ''} ›` : '' })) {
        buttons[key].hidden = !text;
        buttons[key].textContent = text;
    }
    buttons.next.onclick = () => declaration.select(next);
}

// ---- 書庫 -----------------------------------------------------------------

function openLibrary() {
    view.library = { category: '', key: '', only: false, index: 0 };
    hidePage();
    parts.library.hidden = false;
    parts.library.querySelector('input').value = '';
    parts.library.querySelector('[type=checkbox]').checked = false;
    parts.reader.replaceChildren(element('p', 'hand-empty', '札に触れると、全文を読めます'));
    renderHand();
    parts.library.querySelector('input').focus();
}

function closeLibrary() {
    view.library = null;
    parts.library.hidden = true;
    renderHand();
}

function drawLibrary(source, actor) {
    const box = parts.library, shelf = box.querySelector('.library-cards'), { category, key, only } = view.library;
    const found = arrange(state, source, candidates(actor), { category, key, only, target: declared(state).targetSlotId });
    const style = getComputedStyle(shelf), columns = Math.floor((shelf.clientWidth + 10) / 146);
    const size = Math.max(1, columns) * Math.max(1, Math.floor((shelf.clientHeight - parseFloat(style.paddingTop) + 10) / 192));
    const rows = page(box, view.library, found, size);
    box.querySelector('h2').textContent = `書庫　${describe(source)}`;
    box.querySelector('.library-count').textContent = `${found.length} 技`;
    drawTabs(box, category);
    drawCards(shelf, rows);
    for (const { el } of cards.values()) el.removeAttribute('style');
    box.querySelector('.hand-none').hidden = !!rows.length;
    askOdds(rows);
}

// 前後の送りとページの数を出し、今のページの行を返す。
function page(box, filter, found, size) {
    const last = Math.max(0, Math.ceil(found.length / size) - 1);
    filter.index = Math.min(filter.index, last);
    box.querySelector('[data-page="-1"]').disabled = !filter.index;
    box.querySelector('[data-page="1"]').disabled = filter.index === last;
    box.querySelector('.hand-page').textContent = `${filter.index + 1} / ${last + 1}`;
    return found.slice(filter.index * size, (filter.index + 1) * size);
}

function drawTabs(box, category) {
    for (const tab of box.querySelectorAll('[data-category-tab]')) tab.setAttribute('aria-pressed', String(tab.dataset.categoryTab === category));
}

// ---- 全体 -----------------------------------------------------------------

function drawList(active) {
    for (const [kind, id] of [['instant', 'dock-immediate-icon'], ['items', 'dock-item-icon']]) {
        const icon = document.getElementById(id);
        if (!icon) continue;
        icon.dataset.windowState = view.list === kind ? 'open' : 'closed';
        icon.setAttribute('aria-expanded', String(view.list === kind));
    }
    parts.supplies.hidden = !view.list;
    if (!view.list) return;
    parts.supplies.querySelector('.supply-back').textContent = active ? '手札へ戻る' : '閉じる';
    const source = state.slots?.[declared(state).source];
    drawSupplies(parts.supplies, view.list, state.characters || [], source?.actor_id, renderHand);
}

function drawHand(active) {
    const select = active && !view.list && state.phase === 'select' && Object.keys(state.slots || {}).length > 0;
    const { source, targetSlotId } = declared(state), actor = select && source ? actorOf(state, source) : null;
    parts.main.hidden = !select;
    parts.actor.hidden = !actor;
    drawActions(select);
    if (!actor) {
        if (view.library) closeLibrary();
        drawCards(parts.cards, []);
        odds.update(null);
    }
    if (!select) return;
    parts.note.textContent = note();
    parts.note.classList.toggle('is-alert', !!state.declare.notice);
    parts.tools.forEach(el => { el.hidden = !actor; });
    if (!actor) return;
    if (view.actor !== actor.id) Object.assign(view, { actor: actor.id, category: '', key: '', index: 0 }, { quiet: null });
    if (parts.search.value !== view.key) parts.search.value = view.key;
    drawActor(actor);
    if (view.library) return drawLibrary(source, actor);
    const found = arrange(state, source, candidates(actor), { category: view.category, key: view.key, target: targetSlotId });
    const room = parts.cards.clientWidth, rows = page(parts.main, view, found, fanSize(room));
    drawTabs(parts.main, view.category);
    parts.main.querySelector('[data-library]').textContent = `書庫 ${found.length}`;
    drawCards(parts.cards, rows);
    fan(rows.length, room).forEach(({ left, turn, drop }, i) => {
        const { style } = cards.get(rows[i].id).el;
        style.left = `${left}px`;
        style.setProperty('--turn', `${turn}deg`);
        style.setProperty('--drop', `${drop}px`);
    });
    parts.none.hidden = !!rows.length;
    askOdds(rows);
}

export function renderHand(next = state) {
    state = next;
    if (!parts || !state) return;
    const active = String(state.combat_phase || 'active') === 'active';
    if (!active && view.list === 'instant') view.list = null;
    parts.root.hidden = !active && !view.list;
    intentPerformance.render(() => {
        drawList(active);
        drawHand(active);
    });
    if (active && !boardPresentationCoordinator.frozen) declaration.open();
}

/** 盤面の下端のうち、駒を置かない高さ。手札の中身が無い間も、段が出ていれば同じ場所を空けておく。 */
export const handSpace = () => (parts && !parts.root.hidden ? parts.root.offsetHeight - OVERLAP : 0);

/** ドックの「即時発動」「アイテム」。同じ物をもう一度押すと手札へ戻る。 */
function toggleSupplies(kind) {
    view.list = view.list === kind ? null : kind;
    resetSupplies();
    if (view.library) closeLibrary();
    closeDetail(); // 詳細の間は、段をたたんでいる
    window.renderVisualMap(); // 準備中は段の有無で駒の置き場も変わる
}

// 絞り込みの操作を付ける。filter は、その時に開いている絞り込みを返す。
function bindFilter(box, filter) {
    const change = patch => { // 書庫をEscで閉じた時も、検索欄は空になった知らせを出す
        if (!filter()) return;
        Object.assign(filter(), { index: 0 }, patch);
        renderHand();
    };
    for (const tab of box.querySelectorAll('[data-category-tab]')) tab.onclick = () => change({ category: tab.dataset.categoryTab });
    for (const button of box.querySelectorAll('[data-page]')) button.onclick = () => change({ index: filter().index + Number(button.dataset.page) });
    box.querySelector('[type=search]').oninput = ({ target }) => change({ key: target.value });
}

/** ルームに入るたびに差し替わる手札の枠へ、操作を付ける。 */
export function setupHand() {
    const root = document.getElementById('battle-hand');
    if (!root) return;
    const library = document.getElementById('battle-library'), find = selector => root.querySelector(selector);
    cards.clear();
    odds.clear();
    resetSupplies();
    view = { list: null, category: '', key: '', index: 0, actor: null, quiet: null, page: null, library: null };
    parts = { root, library, page: document.getElementById('battle-page'), reader: library.querySelector('.skill-page'),
        actor: find('.hand-actor'), main: find('.hand-main'), note: find('.hand-note'), search: find('[type=search]'), cards: find('.hand-cards'),
        none: find('.hand-none'), supplies: find('.hand-supplies'), tools: [...root.querySelectorAll('.hand-tool')],
        buttons: Object.fromEntries([...root.querySelectorAll('[data-act]')].map(el => [el.dataset.act, el])) };
    for (const act of ['commit', 'cancel', 'uncommit']) parts.buttons[act].onclick = () => declaration[act]();
    bindFilter(parts.main, () => view);
    bindFilter(library, () => view.library);
    find('[data-library]').onclick = openLibrary;
    find('.supply-back').onclick = () => toggleSupplies(view.list);
    library.querySelector('.library-close').onclick = closeLibrary;
    library.querySelector('[type=checkbox]').onchange = ({ target }) => { Object.assign(view.library, { only: target.checked, index: 0 }); renderHand(); };
    library.onkeydown = event => { if (event.key === 'Escape') closeLibrary(); };
    // 大きな札は下の速度を押せるように素通しにするので、文は札の上のホイールで送る。
    parts.cards.addEventListener('wheel', event => {
        const text = !parts.page.hidden && parts.page.querySelector('.page-text');
        if (!text) return;
        event.preventDefault();
        text.scrollTop += event.deltaY;
    }, { passive: false });
    new ResizeObserver(() => renderHand()).observe(root);
    renderHand(boardPresentationCoordinator.state || store.state);
}

if (typeof window !== 'undefined') window.BattleHand = { toggle: toggleSupplies };
