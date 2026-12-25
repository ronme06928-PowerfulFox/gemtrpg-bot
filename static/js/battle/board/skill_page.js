/** 技1つの全文を載せた大きな札と、札に書く短い文。手札・書庫・キャラ詳細で使う。 */

import { costs, power, scopeName } from '../core/declare_rules.js';
import { sections } from './canopy.js';
import { cardArt } from './card_art.js';

export const kindsOf = skill => [skill['距離'], skill['属性']].filter(Boolean).join('・');
export const costText = id => costs(id).map(([type, value]) => `${type} ${value}`).join(' ');
export const powerText = (actor, id) => [...new Set(power(actor, id) || ['―'])].join('–');

export function fillPage(box, actor, { id, name, reason = '', foot = '' }) {
    const skill = window.allSkillData[id] || {};
    box.dataset.category = skill['分類'] || '';
    box.dataset.ownerCharId = actor?.id ?? '';
    box.innerHTML = `<div class="page-head"><h3></h3><span></span></div><div class="page-art">${cardArt(skill)}<em></em></div>`
        + '<div class="page-power"><strong></strong><span></span></div><p class="page-reason"></p><div class="page-text"></div><div class="page-foot"></div>';
    const [head, art, strength, note, text, bottom] = box.children;
    head.firstChild.textContent = name;
    head.lastChild.textContent = id;
    art.lastChild.textContent = skill['分類'] || '';
    strength.firstChild.textContent = powerText(actor, id);
    strength.lastChild.textContent = [kindsOf(skill), scopeName(id), costText(id) || '消費なし'].filter(Boolean).join('　');
    note.textContent = reason;
    text.append(...sections(skill).map(([tag, body]) => {
        const row = document.createElement('p'), label = document.createElement('em'), content = document.createElement('span');
        label.textContent = tag;
        content.innerHTML = window.formatGlossaryMarkupToHTML(body);
        row.append(label, content);
        return row;
    }));
    bottom.textContent = foot;
}
