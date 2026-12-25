/** 準備画面の陣形。盤面と同じ駒と並びを、準備画面の広さに合わせて描く。 */

import { bindDrag } from '../board/drag.js';
import { formation } from '../board/formation.js';
import { createPiece, pieceView, placePiece, updatePiece } from '../board/piece.js';

const WIDE = 900; // これより狭い時は、この幅で並べてから縮める

// 敵がいない時は、敵の側を空けたまま味方を大きく並べる。敵の数を並びから読み取らせない。
function layout(allies, foes, boss, width, height) {
    const alone = !foes;
    const scale = alone ? Math.min(1.45, width / 720, height / 420) : Math.min(1, width / WIDE);
    const w = width / scale, h = height / scale;
    const spots = formation({ allies, enemies: foes, width: alone ? w * 1.62 : w, height: h, boss: boss && !alone });
    if (alone && spots.length) {
        const left = Math.min(...spots.map(spot => spot.x)), right = Math.max(...spots.map(spot => spot.x + spot.w));
        const shift = Math.round(Math.min(w * .47 - (left + right) / 2, w * .76 - right));
        spots.forEach(spot => { spot.x += shift; });
    }
    return { spots, scale, width: w, height: h };
}

/** canMove(row)・onPick(row)・onSwap(row, 相手の key)。row は draw に渡した1人分。 */
export function createStage(host, { canMove, onPick, onSwap }) {
    const layer = document.createElement('div');
    layer.className = 'prep-stage';
    host.append(layer);
    const pieces = new Map(), rows = new Map();
    let scale = 1;

    function create(key) {
        const el = createPiece(key), pick = () => onPick(rows.get(key));
        el.addEventListener('click', pick);
        el.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            pick();
        });
        bindDrag(el, {
            canDrag: () => canMove(rows.get(key)),
            scale: () => scale,
            accepts: piece => piece.dataset.side === el.dataset.side,
            onDrop: piece => { if (piece?.dataset.side === el.dataset.side) onSwap(rows.get(key), piece.dataset.id); },
        });
        layer.append(el);
        pieces.set(key, el);
        return el;
    }

    function gem(el, ready) {
        let mark = el.querySelector('.prep-gem');
        if (ready === undefined) { mark?.remove(); return; }
        if (!mark) {
            mark = document.createElement('i');
            el.append(mark);
        }
        mark.className = `prep-gem${ready ? ' is-ready' : ''}`;
        mark.title = ready ? '準備完了' : '準備中';
    }

    /** ally・foe は並びの順の { key, char, ready }。shade なら敵を影で出す。 */
    return function draw({ allies, foes, boss, shade, picked, mine }) {
        if (!host.clientWidth || !host.clientHeight) return;
        const view = layout(allies.length, foes.length, boss, host.clientWidth, host.clientHeight);
        scale = view.scale;
        Object.assign(layer.style, { width: `${view.width}px`, height: `${view.height}px`, transform: `scale(${scale})` });
        rows.clear();
        for (const spot of view.spots) {
            const ally = spot.side === 'ally', row = (ally ? allies : foes)[spot.post], hidden = !ally && !!shade;
            rows.set(row.key, row);
            const el = pieces.get(row.key) ?? create(row.key);
            updatePiece(el, pieceView(row.char, spot.side));
            placePiece(el, spot);
            el.classList.toggle('is-shade', hidden);
            el.classList.toggle('is-picked', row.key === picked);
            el.classList.toggle('is-mine', !!mine?.(row));
            el.classList.toggle('is-movable', canMove(row));
            gem(el, row.ready);
            if (hidden) ['role', 'tabindex', 'aria-label'].forEach(name => el.removeAttribute(name));
            else Object.entries({ role: 'button', tabindex: 0, 'aria-label': row.char.name }).forEach(pair => el.setAttribute(...pair));
        }
        for (const [key, el] of pieces) {
            if (!rows.has(key)) { el.remove(); pieces.delete(key); }
        }
    };
}
