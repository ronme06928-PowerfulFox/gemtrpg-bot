/**
 * 盤面の駒1つ。人物の状態から表示データを作り、変わった所だけを直す。
 */

import { STATUS_CONFIG } from '../utils/Constants.js';
import { flashPiece } from './arrivals.js';
import { portraitOf } from './portrait.js';

const STATUS_ORDER = Object.keys(STATUS_CONFIG);
const RESOURCES = ['凝魔', '蓄力'];
const VARIANT_MARKS = {
    '凝魔': { blood_plasma: '血' },
    '蓄力': { burst_guidance: '爆', explosion_guidance: '爆', induce_burst: '爆', induced_burst: '爆' },
};
const CANNOT_ACT = ['Bu-02', 'Bu-03', 'Bu-04', 'Bu-Immobilize'];
const SHOWN_STATUSES = 4;

// 過去に文字化けして保存された状態名
const STATUS_NAME_ALIASES = {
    '\u8703\uff7a\u9666\u0080': '出血',
    '\u9050\uff74\u966c\u30fb': '亀裂',
    '\u83a0\u0080\u966c\u30fb': '破裂',
    '\u8b0c\uff66\u8af7\u30fb': '戦慄',
    '\u95d5\u9811\uff63\u30fb': '荊棘',
};

export function normalizeStateName(name) {
    const key = String(name || '').trim();
    return STATUS_NAME_ALIASES[key] || key;
}

const whole = value => Number.parseInt(value, 10) || 0;

export const critical = (hp, max) => hp > 0 && hp * 4 <= max;

function statusesOf(char) {
    const rows = new Map();
    for (const state of char.states || []) {
        const name = normalizeStateName(state?.name), value = whole(state?.value);
        if (value && !['HP', 'MP', 'FP'].includes(name)) rows.set(name, { name, value });
    }
    for (const buff of char.special_buffs || []) {
        const name = String(buff?.name || '').trim();
        if (!RESOURCES.includes(name) || whole(buff.delay) > 0) continue;
        const count = whole(buff.count ?? buff.data?.count);
        if (count <= 0) continue;
        const row = rows.get(name) || { name, value: 0 };
        row.value += count;
        row.mark ||= VARIANT_MARKS[name][String(buff.variant || buff.data?.variant || '').trim().toLowerCase()];
        rows.set(name, row);
    }
    const order = row => (STATUS_ORDER.indexOf(row.name) + 1) || STATUS_ORDER.length + 1;
    return [...rows.values()].sort((a, b) => order(a) - order(b));
}

export function pieceView(char, side = '', isNew = false) {
    const fp = (char.states || []).find(state => state?.name === 'FP')?.value ?? char.fp;
    return {
        name: String(char.name || ''),
        side,
        color: side ? '' : String(char.color || '').trim(),
        image: char.imageOriginal || char.image || '',
        hp: whole(char.hp), maxHp: whole(char.maxHp),
        mp: whole(char.mp), maxMp: whole(char.maxMp),
        fp: Math.max(0, whole(fp)),
        statuses: statusesOf(char),
        disabled: (char.special_buffs || []).some(buff => CANNOT_ACT.includes(buff?.buff_id)
            && whole(buff.delay) === 0 && whole(buff.lasting) > 0),
        isNew,
    };
}

function element(tag, className, ...children) {
    const el = document.createElement(tag);
    el.className = className;
    el.append(...children);
    return el;
}

const drawn = new WeakMap();

export function createPiece(id) {
    const gauge = className => {
        const bar = element('i', 'piece-bar'), number = element('b', 'piece-number');
        return { bar, number, row: element('div', className, bar, number) };
    };
    const hp = gauge('piece-hp'), mp = gauge('piece-mp');
    const parts = {
        portrait: element('div', 'piece-portrait'),
        name: element('span', 'piece-name'),
        fp: element('span', 'piece-fp'),
        states: element('div', 'piece-states'),
        info: element('div', 'piece-info'),
        hp, mp,
    };
    const el = element('div', 'map-token', parts.portrait, parts.info);
    el.dataset.id = String(id);
    hp.number.addEventListener('animationend', event => {
        if (event.animationName === 'piece-star') stopNumber(hp.number);
    });
    drawn.set(el, { parts, view: null });
    return el;
}

function setGauge({ bar, number }, value, max) {
    bar.style.setProperty('--fill', `${max > 0 ? Math.max(0, Math.min(100, 100 * value / max)) : 0}%`);
    number.textContent = String(value);
    number.dataset.n = String(value);
}

function stopNumber(number) {
    number.classList.remove('is-hit');
    number.classList.remove('is-healed');
}

function moveNumber(number, name) {
    stopNumber(number);
    if (number.closest('.is-dueling')) return; // 対決の中で見せ終えている
    void number.offsetWidth; // 続けて変わった時も最初から動かす
    number.classList.add(name);
}

function statusChip({ name, value, mark }) {
    const config = STATUS_CONFIG[name];
    const chip = element('span', 'piece-state');
    chip.title = `${name} ${value}`;
    if (config) {
        const icon = element('img', '');
        icon.src = `/static/images/${config.icon}`;
        icon.alt = name;
        chip.append(icon);
    } else {
        const arrow = element('i', value > 0 ? 'is-up' : 'is-down');
        arrow.textContent = value > 0 ? '▲' : '▼';
        chip.append(arrow);
    }
    if (mark) {
        const label = element('em', '');
        label.textContent = mark;
        chip.append(label);
    }
    const count = element('b', '');
    count.textContent = String(value);
    chip.append(count);
    return chip;
}

function drawStatuses(row, statuses) {
    const chips = statuses.slice(0, SHOWN_STATUSES).map(statusChip);
    const rest = statuses.slice(SHOWN_STATUSES);
    if (rest.length) {
        const more = element('span', 'piece-state-more');
        more.textContent = `＋${rest.length}`;
        more.title = rest.map(status => `${status.name} ${status.value}`).join('\n');
        chips.push(more);
    }
    row.replaceChildren(...chips);
}

function drawPortrait(box, picture, name) {
    box.dataset.kind = picture.kind;
    if (picture.kind === 'initial') {
        const initial = element('span', 'piece-initial');
        initial.textContent = Array.from(name)[0] || '？';
        box.replaceChildren(initial);
        return;
    }
    const img = element('img', '');
    img.alt = '';
    img.draggable = false;
    img.src = picture.src;
    box.replaceChildren(img);
}

export function updatePiece(el, view, pictures = portraitOf) {
    const state = drawn.get(el), before = state.view, { parts } = state;
    const changed = (...keys) => !before || keys.some(key => JSON.stringify(before[key]) !== JSON.stringify(view[key]));
    state.view = view;

    if (changed('name')) {
        parts.name.textContent = view.name;
        parts.name.title = view.name;
        const initial = parts.portrait.querySelector('.piece-initial');
        if (initial) initial.textContent = Array.from(view.name)[0] || '？';
    }
    if (changed('side', 'color')) {
        el.dataset.side = view.side;
        if (view.color) el.style.setProperty('--team', view.color);
        else el.style.removeProperty('--team');
    }
    if (changed('image')) {
        if (!view.image) drawPortrait(parts.portrait, { kind: 'initial' }, view.name);
        else pictures(view.image).then(picture => {
            // 待っている間に別の絵へ替わっていたら捨てる。
            if (state.view.image !== view.image) return;
            drawPortrait(parts.portrait, picture, state.view.name);
            if (before) flashPiece(parts.portrait);
        });
    }
    if (changed('hp', 'maxHp')) {
        setGauge(parts.hp, view.hp, view.maxHp);
        el.classList.toggle('is-low', critical(view.hp, view.maxHp));
        if (before && before.hp !== view.hp) moveNumber(parts.hp.number, view.hp < before.hp ? 'is-hit' : 'is-healed');
    }
    if (changed('mp', 'maxMp')) setGauge(parts.mp, view.mp, view.maxMp);
    if (changed('fp')) {
        parts.fp.textContent = String(view.fp);
        parts.fp.title = `FP ${view.fp}`;
    }
    if (changed('statuses')) drawStatuses(parts.states, view.statuses);
    if (changed('disabled')) el.classList.toggle('is-disabled', view.disabled);
    if (changed('isNew')) {
        const rows = [parts.name, parts.hp.row, parts.mp.row, parts.fp, parts.states];
        if (view.isNew) {
            const mark = element('span', 'new-passive-badge');
            mark.textContent = 'New!!';
            mark.setAttribute('aria-label', 'パッシブが公開されました');
            rows.push(mark);
        }
        parts.info.replaceChildren(...rows);
    }
}

/** 画面の (x, y) が、下にそろえて収めた絵のどの画素か。絵の外なら null。 */
export function pixelAt({ left, top, width, height }, imageWidth, imageHeight, x, y) {
    const scale = Math.min(width / imageWidth, height / imageHeight);
    const px = Math.floor((x - left - (width - imageWidth * scale) / 2) / scale);
    const py = Math.floor((y - top - (height - imageHeight * scale)) / scale);
    return px >= 0 && py >= 0 && px < imageWidth && py < imageHeight ? [px, py] : null;
}

let probe = null;
function painted(img, x, y) {
    const at = pixelAt(img.getBoundingClientRect(), img.naturalWidth, img.naturalHeight, x, y);
    if (!at) return false;
    probe ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1);
    probe.drawImage(img, ...at, 1, 1, 0, 0, 1, 1);
    return probe.getImageData(0, 0, 1, 1).data[3] > 16;
}

/** 画面の (x, y) に見えている駒。枠なしの絵の透明な所では、後ろの駒を探す。絵が届く前は、絵の枠で受ける。 */
export function pieceAt(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
        const piece = el.closest('#map-token-layer .map-token'), box = piece && el.closest('.piece-portrait');
        if (!piece || el === piece || (el === box && box.firstElementChild)) continue;
        if (!box || !el.naturalWidth || box.dataset.kind !== 'cutout' || painted(el, x, y)) return piece;
    }
    return null;
}

/** formation() の1人分の場所へ置く。 */
export function placePiece(el, { x, y, w, portrait, infoWidth, row, boss }) {
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, zIndex: String(10 - row) });
    el.style.setProperty('--piece-portrait', `${portrait}px`);
    el.style.setProperty('--piece-info', `${infoWidth}px`);
    el.classList.toggle('is-back', row > 0);
    el.classList.toggle('is-boss', !!boss);
}
