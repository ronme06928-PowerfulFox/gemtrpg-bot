/** キャラ詳細。寄った人物の中身を右の欄に、状態の一覧と技の大きな札を盤面の上に出す。 */

import { inactive, scopeName, skillName } from '../core/declare_rules.js';
import { STATUS_CONFIG } from '../utils/Constants.js';
import { readIntents } from './arrow_graph.js';
import { sideOf } from './board_state.js';
import { cardArt } from './card_art.js';
import { costText, fillPage, kindsOf, powerText } from './skill_page.js';

const esc = value => window.escapeDetailHtml(value);
const isGm = () => window.currentUserAttribute === 'GM';

let state = null, parts = null, camera = null;
let open = null; // { id, tab, states, skill, spot, at }
const drawn = new WeakMap(); // 欄 → 描いた中身の鍵

const find = id => state?.characters?.find(char => String(char.id) === String(id));

// ---- 中身 -----------------------------------------------------------------

/** その人物の枠と宣言。伏せた技は、GM以外には名前を出さない。 */
function actionsOf(state, char) {
    if (state.phase !== 'select') return [];
    const intents = readIntents(state);
    return Object.entries(state.slots || {}).filter(([, slot]) => String(slot.actor_id) === String(char.id))
        .sort(([, a], [, b]) => (a.index_in_actor ?? 0) - (b.index_in_actor ?? 0)).map(([id, slot]) => {
            const { skillId = null, targetSlotId = null } = intents.get(id) || {};
            const secret = !!skillId && !isGm() && !!char.hidden_skills?.includes(skillId);
            return { id, slot, secret, skillId: secret ? null : skillId, targetSlotId: secret ? null : targetSlotId };
        });
}

function aimOf(state, { skillId, targetSlotId }) {
    const slot = state.slots[targetSlotId], who = slot && state.characters.find(char => String(char.id) === String(slot.actor_id));
    return who ? `→ ${who.name}（速度 ${slot.initiative ?? '―'}）` : skillId ? scopeName(skillId) : '';
}

export function skillTab(state, char) {
    const actions = actionsOf(state, char);
    const rows = window.characterSkills(char).map(({ id, name, hidden, granted }) => {
        const skill = window.allSkillData?.[id] || {};
        const speeds = actions.filter(row => row.skillId === id).map(row => `<b>${esc(row.slot.initiative ?? '―')}</b>`).join('');
        const left = granted && [granted.remaining_rounds > 0 && `残り${granted.remaining_rounds}R`,
            granted.remaining_uses !== null && `残り${granted.remaining_uses}回`].filter(Boolean).join(' ');
        return `<li class="kit-card${hidden ? ' is-hidden' : ''}" data-category="${esc(skill['分類'])}">
            <button type="button" data-skill="${esc(id)}">${cardArt(skill)}<em>${esc(skill['分類'])}</em>
                <span class="kit-speeds">${speeds}</span>
                <strong>${esc(name)}</strong><span class="kit-power">${powerText(char, id)}</span>
                <small>${esc([kindsOf(skill), scopeName(id)].filter(Boolean).join('・'))}</small><small>${esc(costText(id) || '消費なし')}</small>
                ${granted ? `<small class="kit-granted">付与　${left}</small>` : ''}</button>
            ${isGm() ? `<label><input type="checkbox" data-public="${esc(id)}"${hidden ? '' : ' checked'}>公開</label>` : ''}</li>`;
    });
    return rows.length ? `<ul class="kit">${rows.join('')}</ul>` : '<p class="detail-none">見えるスキルはありません</p>';
}

export function statusTab(state, char) {
    const value = window.characterParam(char);
    const list = names => `<dl>${names.map(name => `<div><dt>${name}</dt><dd>${esc(value(name))}</dd></div>`).join('')}</dl>`;
    const actions = actionsOf(state, char).map(row => {
        const text = inactive(row.slot) ? '行動不能' : row.secret ? '非公開' : row.skillId ? skillName(char, row.skillId) : '未宣言';
        return `<li><b>${esc(row.slot.initiative ?? '―')}</b><span>${esc(text)}</span><small>${esc(aimOf(state, row))}</small></li>`;
    });
    return `<h3>能力値</h3>${list(CORE_PARAMS)}<p>${esc(SpeedRange.describe(SpeedRange.calculate(char.params)))}</p>
        ${actions.length ? `<h3>速度と宣言</h3><ul class="detail-speeds">${actions.join('')}</ul>` : ''}
        <details><summary>探索技能</summary>${list(EXPLORATION_PARAMS)}</details>`;
}

const newPassives = char => (window.HiddenPassiveFx?.newThisRound(char, state) ? char.passive_revealed_ids || [] : []);

export function passiveTab(char, revealed = []) {
    return window.renderCharacterPassives(char, revealed) || '<p class="detail-none">パッシブはありません</p>';
}

// 用語図鑑の、その状態の説明。
function explain(name) {
    const term = Object.values(window.glossaryData || {}).find(row => row?.display_name === name);
    const text = term?.long || term?.short;
    return text ? `<p>${window.formatGlossaryMarkupToHTML(text)}</p>` : '';
}

export function stateList(char) {
    const all = window.characterBuffs(char), fissure = all.find(row => row.fissure)?.fissure, buffs = all.filter(row => !row.fissure);
    const states = window.characterStates(char);
    if (fissure && !states.some(row => row.name === '亀裂')) states.push({ name: '亀裂', value: fissure.total });
    const badgeList = badges => badges.filter(row => row.kind !== 'source').map(({ kind, text }) => `<i data-kind="${kind}">${esc(text)}</i>`).join('');
    const texts = ({ description, flavor }) => `<p>${window.markupToHtml(description)}</p>${flavor ? `<p class="flavor">${window.markupToHtml(flavor)}</p>` : ''}`;
    const rows = states.map(row => {
        const { name, value } = row, icon = STATUS_CONFIG[row.status ?? name]?.icon;
        return `<li>${icon ? `<img src="/static/images/${icon}" alt="">` : ''}<b>${esc(name)}</b><em>${esc(value)}</em>${badgeList(row.badges ?? [])}
            ${row.description ? texts(row) : explain(name)}${name === '亀裂' && fissure ? window.renderFissureTable(fissure) : ''}</li>`;
    });
    const effects = buffs.map(row => {
        const source = row.badges.find(({ kind }) => kind === 'source')?.text ?? '';
        return `<li title="${esc(source)}"><b>${esc(row.name)}</b>${badgeList(row.badges)}
            ${texts(row)}</li>`;
    });
    return `<h3>${esc(char.name)}の状態</h3>${rows.length ? `<ul>${rows.join('')}</ul>` : '<p class="detail-none">状態はありません</p>'}
        <h3>バフ</h3>${effects.length ? `<ul>${effects.join('')}</ul>` : '<p class="detail-none">バフはありません</p>'}`;
}

function head(char) {
    const side = sideOf(char), fp = (char.states || []).find(row => row.name === 'FP')?.value ?? 0;
    const gauge = (name, now, max) => `<div class="detail-gauge is-${name.toLowerCase()}"><b>${name}</b>
        <i style="--fill:${max > 0 ? Math.max(0, Math.min(100, 100 * now / max)) : 0}%"></i><span>${esc(now)}<small> / ${esc(max)}</small></span></div>`;
    const tags = window.characterTags(char).map(({ id, disabled }) => `<li${disabled ? ' class="is-off" title="無効化中"' : ''}>${esc(id)}</li>`);
    const count = window.characterStates(char).length + window.characterBuffs(char).filter(row => !row.fissure).length;
    return `<div class="detail-title" data-side="${side}"><small>${{ ally: '味方', enemy: '敵' }[side] || 'その他'}</small><h2>${esc(char.name)}</h2>
        <button type="button" data-settings title="設定" aria-label="設定">⚙</button>
        <button type="button" data-close title="閉じる" aria-label="キャラ詳細を閉じる">×</button></div>
        ${tags.length ? `<ul class="detail-tags">${tags.join('')}</ul>` : ''}
        ${gauge('HP', char.hp, char.maxHp)}${gauge('MP', char.mp, char.maxMp)}
        <div class="detail-fp"><span>◆ FP <b>${esc(fp)}</b></span><button type="button" data-states aria-pressed="${open.states}">状態 ${count}</button></div>`;
}

// ---- 描画 -----------------------------------------------------------------

// 中身が変わった時だけ描き直し、読んでいる位置を保つ。
function draw(box, key, html) {
    if (drawn.get(box) === key) return false;
    drawn.set(box, key);
    const { scrollTop } = box;
    box.innerHTML = html();
    box.scrollTop = scrollTop;
    return true;
}

function drawBody(char) {
    const { tab } = open, { body } = parts, prefix = `${char.id}/${tab}/`;
    if (drawn.has(body) && !drawn.get(body).startsWith(prefix)) body.scrollTop = 0;
    if (tab !== 'passive') {
        const html = tab === 'skill' ? skillTab(state, char) : statusTab(state, char);
        draw(body, prefix + html, () => html);
        return;
    }
    // 明かす演出が始まった後に、同じ中身で描き直さない。
    const known = (char.SPassive || []).map(id => !!window.allPassiveData?.[id]);
    if (draw(body, prefix + window.passiveDetailSignature(char) + known, () => passiveTab(char, newPassives(char)))) window.HiddenPassiveFx?.observe(body);
}

function drawSkill(char) {
    const { skill } = open;
    parts.skill.hidden = !skill;
    if (!skill) return drawn.delete(parts.page);
    const name = window.characterSkills(char).find(row => row.id === skill)?.name || skillName(char, skill);
    const foot = actionsOf(state, char).filter(row => row.skillId === skill).map(row => `速度 ${row.slot.initiative ?? '―'}　${aimOf(state, row)}`).join('　／　') || char.name;
    if (!draw(parts.page, JSON.stringify([skill, name, foot, char.params, char.states]), () => '')) return;
    fillPage(parts.page, char, { id: skill, name, foot });
    window.attachEncyclopediaLink?.(parts.page, skill, closeDetail);
}

/** next は盤面に描いた状態。spot は開いている人物の場所で、盤面にいなければ null。 */
export function renderDetail(next = state, spot = open?.spot) {
    state = next;
    if (!open) return;
    const char = find(open.id);
    if (!char || !spot) return closeDetail();
    const title = head(char);
    draw(parts.head, title, () => title);
    for (const tab of parts.tabs) tab.setAttribute('aria-selected', String(tab.dataset.tab === open.tab));
    drawBody(char);
    parts.states.hidden = !open.states;
    if (open.states) {
        const html = stateList(char);
        draw(parts.states, html, () => html);
    }
    drawSkill(char);
    // 人物の場所・絵の種類・盤面の大きさが変わった時だけ寄り直す。手で動かした視点は、ほかの更新では戻さない。
    const width = parts.root.offsetWidth, at = [width, parts.root.offsetHeight, spot.x, spot.y, spot.portrait, spot.framed].join();
    if (open.at !== at) camera.look(spot, width, !!open.at);
    Object.assign(open, { spot, at });
}

// ---- 操作 -----------------------------------------------------------------

export const detailId = () => open?.id ?? null;

/** 人物 id へ寄る。slot は右クリックした速度で、宣言中の技の札も開く。 */
export function openDetail(id, slot = null) {
    const char = find(id), viewport = document.getElementById('map-viewport');
    if (!char || viewport.classList.contains('is-resolving') || !camera.spotOf(id)) return;
    window.showBattleChat(false);
    const skill = slot && actionsOf(state, char).find(row => row.id === slot)?.skillId || null;
    open = { id: String(char.id), tab: slot ? 'skill' : open?.tab || 'skill', states: false, skill };
    parts.root.hidden = false;
    viewport.classList.add('is-detailed');
    mark();
    renderDetail(state, camera.spotOf(id));
}

export function closeDetail() {
    if (!open) return;
    open = null;
    for (const box of [parts.root, parts.states, parts.skill]) box.hidden = true;
    window.HiddenPassiveFx?.stopObserving(parts.body);
    for (const box of [parts.head, parts.body, parts.states, parts.page]) { drawn.delete(box); box.replaceChildren(); }
    document.getElementById('map-viewport').classList.remove('is-detailed');
    mark();
    camera.leave();
}

function mark() {
    for (const piece of document.querySelectorAll('#map-token-layer .map-token')) piece.classList.toggle('is-focus', piece.dataset.id === open?.id);
}

const change = patch => { Object.assign(open, patch); renderDetail(); };
// 状態の一覧と技の札は同じ場所に出すので、片方だけを開く。
export const toggleStates = () => change({ states: !open.states, skill: null });

function press({ target }) {
    const button = target.closest('button');
    if (!button) return;
    const { tab, skill } = button.dataset;
    if (tab) change({ tab });
    else if (skill) change({ skill, states: false });
    else if ('states' in button.dataset) toggleStates();
    else if ('settings' in button.dataset) window.createSettingsContextMenu(button, find(open.id));
    else if ('close' in button.dataset) closeDetail();
}

/** ルームに入るたびに差し替わる枠へ、操作を付ける。view は { spotOf(id), look(spot, 欄の幅, すぐに), leave() }。 */
export function setupDetail(view) {
    camera = view;
    open = null;
    const root = document.getElementById('battle-detail'), skill = document.getElementById('battle-skill');
    parts = { root, skill, states: document.getElementById('battle-states'), page: skill.querySelector('.skill-page'),
        head: root.querySelector('.detail-head'), body: root.querySelector('.detail-body'), tabs: [...root.querySelectorAll('[data-tab]')] };
    root.onclick = press;
    root.onchange = ({ target }) => { if (target.dataset.public) window.setCharacterSkillPublic(find(open.id), target.dataset.public, target.checked); };
    skill.onclick = ({ target }) => { if (target === skill || target.closest('.skill-close')) change({ skill: null }); };
}

if (typeof document !== 'undefined') {
    // 一覧の外側を押したら閉じる。一覧を出すボタンと、寄った人物の足元は除く。
    document.addEventListener('click', ({ target }) => {
        if (open?.states && target.isConnected && !target.closest('#battle-states, [data-states], .map-token.is-focus .piece-info, .glossary-popup-backdrop')) change({ states: false });
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.defaultPrevented || !open || !parts.root.getClientRects().length) return;
        const menu = document.getElementById('char-settings-context-menu');
        if (menu) return menu.remove();
        // 上に開いた窓・用語の説明・書庫は、それぞれが閉じる。
        if (document.querySelector('.modal-backdrop, dialog[open], .glossary-popup-backdrop[aria-hidden="false"], #battle-library:not([hidden])')) return;
        if (open.skill || open.states) change({ skill: null, states: false });
        else closeDetail();
    }, true);
}
if (typeof window !== 'undefined') window.BattleDetail = { close: closeDetail, refresh: () => renderDetail() };
