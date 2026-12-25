/** 矢印の描画。マッチの組と味方の狙いは常に出し、敵の狙いは「触れた時・全部・出さない」で出し分ける。 */

import { arc } from './arc.js';
import { computeArrowGraph } from './arrow_graph.js';

const SVG = 'http://www.w3.org/2000/svg';
const HEAD = 'M2 0L-16 -6 -12 0 -16 6Z';
export const MODES = { hover: '触れた時', all: '全部', off: '出さない' };

/** 今の段階で出す矢印。touched は触れているか、狙っている敵の枠。 */
export function shownArrows(state, mode, touched, arrows = computeArrowGraph(state)) {
    if (state.phase !== 'select') return [];
    return arrows.map(({ id, kind, fromSlotId: from, toSlotId: to, meta }) => ({
        id, from, to, draft: !!meta.draft,
        look: kind === 'match' ? 'match' : state.slots[from]?.team === 'enemy' ? 'enemy' : 'ally',
    })).filter(({ look, from, to, draft }) => look !== 'enemy' || draft || mode === 'all'
        || (mode === 'hover' && !!touched && [from, to].includes(touched)));
}

function element(name, attributes) {
    const el = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
}

const head = (x, y, fromX, fromY) => element('path', { class: 'arrow-head', d: HEAD,
    transform: `translate(${x} ${y}) rotate(${Math.atan2(y - fromY, x - fromX) * 180 / Math.PI})` });

function arrow(row, look, line) {
    const group = element('g', { class: `arrow ${look}` });
    group.append(element('path', { class: 'arrow-edge', d: line.d }),
        element('path', { class: 'arrow-line', d: line.d, 'data-arrow-id': row.id, 'data-from': row.from, 'data-to': row.to || '' }),
        head(line.ex, line.ey, line.bx, line.cy));
    if (row.look === 'match') group.append(head(line.sx, line.sy, line.ax, line.cy));
    return group;
}

/**
 * rows を layer（盤面の枠と同じ大きさの SVG）へ描く。pair は天幕で読んでいる組。
 * aim はドラッグ中の狙い { from, to: 狙える枠 | null, at: ポインターの位置 }。
 */
export function drawArrows(layer, rows, pair, aim = null) {
    const box = layer.getBoundingClientRect(), ends = new Map();
    for (const badge of document.querySelectorAll('#map-token-layer .slot-badge')) {
        const rect = badge.getBoundingClientRect();
        ends.set(badge.dataset.slotId, { at: [rect.left + rect.width / 2 - box.left, rect.top + rect.height / 2 - box.top], r: rect.width / 2 + 4 });
    }
    const read = rows.find(({ from, to }) => pair && [from, to].includes(pair.ally) && [from, to].includes(pair.enemy));
    const drawn = rows.filter(row => row.from !== aim?.from).flatMap(row => {
        const from = ends.get(row.from), to = ends.get(row.to);
        if (!from || !to || Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]) < 2 * Math.max(from.r, to.r)) return [];
        const look = `is-${row.look}${row.draft ? ' is-draft' : ''}${read ? (row === read ? ' is-read' : ' is-dim') : ''}`;
        return [arrow(row, look, arc(from.at, to.at, (from.r + to.r) / 2))];
    });
    const from = ends.get(aim?.from), to = ends.get(aim?.to);
    if (from) drawn.push(arrow({ ...aim, id: 'aim' }, 'is-ally is-draft is-read',
        arc(from.at, to ? to.at : [aim.at[0] - box.left, aim.at[1] - box.top], from.r, !!to)));
    layer.replaceChildren(...drawn);
}
