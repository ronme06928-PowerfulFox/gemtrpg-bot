/** 即時発動とアイテムの一覧。選んだ1つの使い方を右に出し、今までの通信で使う。 */

import { costs, resource, shortage, skillName } from '../core/declare_rules.js';
import { socketClient } from '../core/SocketClient.js';
import { sections } from './canopy.js';
import { cardArt } from './card_art.js';

// 使える人。宣言中の人物を先に置く。
const users = (chars, first) => chars.filter(char => char.hp > 0 && window.isOwnPlacedDockCharacter(char))
    .sort((a, b) => (b.id === first) - (a.id === first));

export function instants(chars, first) {
    return users(chars, first).flatMap(actor => window.immediateSkillsFor(actor)
        .filter(skill => !window.isGemSkillSpent(actor, skill))
        .map(({ id }) => ({ actor, id, reason: actor.flags?.immediate_action_used ? '使用済み' : shortage(actor, id) })));
}

export function items(chars, first) {
    return users(chars, first).flatMap(actor => Object.entries(actor.inventory || {})
        .filter(([id, count]) => count > 0 && window.allItemData[id])
        .map(([id, count]) => ({ actor, id, count, reason: '' })));
}

/** アイテムの届く相手。choose なら1人を選ぶ。 */
export function targetsOf({ actor, id }, chars) {
    const target = window.allItemData[id].effect?.target || 'single', foes = target === 'all_enemies';
    return { choose: target === 'single',
        list: chars.filter(char => char.hp > 0 && window.isPlacedCharacter(char) && (char.type === actor.type) !== foes) };
}

const KINDS = {
    instant: { title: '即時発動　各ラウンド1回', none: '使える即時発動がありません', action: '発動する', rows: instants,
        name: row => skillName(row.actor, row.id), art: row => window.allSkillData[row.id],
        foot: row => row.reason || costs(row.id).map(([type, value]) => `${type} ${value}`).join('　') || '消費なし' },
    items: { title: '所持アイテム', none: '使えるアイテムがありません', action: '使用する', rows: items,
        name: row => window.allItemData[row.id].name, art: () => ({ 分類: '補助' }), foot: row => `残り ${row.count} 個` },
};

let picked = null, target = null; // 選んだ札と、単体のアイテムの対象

export function resetSupplies() { picked = target = null; }

function element(tag, className, text = '') {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
}

function use(kind, row, redraw) {
    if (kind === 'instant') {
        socketClient.declareSkill({ actor_id: row.actor.id, target_id: row.actor.id, skill_id: row.id, commit: true, prefix: `immediate_${row.actor.id} ` });
    } else window.executeItemUse(row.actor.id, target, row.id);
    resetSupplies(); // 結果が届く前に、続けて押せないようにする
    redraw();
}

// 右の欄。使う人・効果・対象を確かめてから使う。
function detail(kind, row, chars, redraw) {
    const box = element('section', 'supply-detail'), text = element('div', 'supply-text');
    if (!row) return box;
    const { actor } = row;
    box.append(element('b', '', `${actor.name}　${KINDS[kind].name(row)}`), text);
    if (kind === 'instant') {
        text.append(...sections(window.allSkillData[row.id]).map(([tag, body]) => {
            const line = element('p', ''), content = element('span', '');
            content.innerHTML = window.formatGlossaryMarkupToHTML(body);
            line.append(element('em', '', tag), content);
            return line;
        }));
    } else {
        text.append(element('p', '', window.allItemData[row.id].description || ''));
        const { choose, list } = targetsOf(row, chars), label = element('label', '', '対象');
        if (choose) {
            const select = element('select', '');
            select.append(...list.map(char => new Option(`${char.name}　HP ${char.hp} / ${char.maxHp}　MP ${resource(char, 'MP')}`, char.id)));
            if (!list.some(char => char.id === target)) target = actor.id;
            select.value = target;
            select.onchange = () => { target = select.value; };
            label.append(select);
        } else {
            target = null;
            label.append(element('span', '', list.map(char => char.name).join('・')));
        }
        box.append(label);
    }
    const button = element('button', 'hand-main-action', KINDS[kind].action);
    button.type = 'button';
    button.disabled = !!row.reason;
    button.onclick = () => use(kind, row, redraw);
    box.append(button);
    return box;
}

/** kind は instant か items。first は宣言中の人物の id。 */
export function drawSupplies(box, kind, chars, first, redraw) {
    const { title, none, rows, name, art, foot } = KINDS[kind], list = rows(chars, first);
    const keyOf = row => `${row.actor.id}/${row.id}`;
    const chosen = list.find(row => keyOf(row) === picked);
    const key = JSON.stringify([kind, picked, list.map(row => [keyOf(row), row.reason, row.count]), chars.map(char => [char.id, char.hp, char.mp, char.post])]);
    if (box.dataset.key === key) return; // 同じ内容なら、選んでいる途中の対象と位置を保つ
    box.dataset.key = key;
    box.querySelector('b').textContent = title;
    const row = box.querySelector('.supply-cards'), scroll = row.scrollLeft;
    row.replaceChildren(...list.map(entry => {
        const card = element('button', 'skill-card supply-card');
        card.type = 'button';
        card.dataset.category = art(entry)['分類'] || '';
        card.dataset.supply = keyOf(entry);
        card.setAttribute('aria-pressed', String(entry === chosen));
        card.classList.toggle('is-off', !!entry.reason);
        card.classList.toggle('is-long', [...name(entry)].length > 8);
        card.innerHTML = cardArt(art(entry));
        card.append(element('b', '', name(entry)), element('small', '', entry.actor.name), element('small', '', foot(entry)));
        card.onclick = () => { picked = keyOf(entry); target = null; redraw(); };
        return card;
    }));
    if (!list.length) row.append(element('p', 'hand-empty', none));
    row.scrollLeft = scroll;
    box.querySelector('.supply-detail').replaceWith(detail(kind, chosen, chars, redraw));
}
