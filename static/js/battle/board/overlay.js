/** 駒の上に重ねる物。触れている速度とドラッグ中の狙いを覚え、矢印と天幕を描く。 */

import { computeArrowGraph } from './arrow_graph.js';
import { drawArrows, MODES, shownArrows } from './arrows.js';
import { canopy } from './canopy.js';
import { pairing } from './pairing.js';

let state = null, hover = null, aim = null, mode = 'hover';

/** next は盤面に描いた状態。省けば、触れている速度や視点だけが変わったとして描き直す。 */
export function drawOverlay(next = state) {
    state = next;
    const layer = document.getElementById('map-arrow-layer');
    if (!layer || !state) return;
    if (state.phase !== 'select' || !state.slots?.[hover]) hover = null;
    const arrows = computeArrowGraph(state);
    const pair = state.phase === 'select' ? pairing(state, hover, arrows) : null;
    drawArrows(layer, shownArrows(state, mode, hover || pair?.enemy, arrows), pair, aim);
    canopy.update(state, pair);
}

/** ドラッグ中の狙い。{ from, to, at }。to は狙える相手の枠か null、at はポインターの位置。やめる時は null。 */
export function showAim(next) {
    aim = next;
    hover = next?.to ?? null;
    drawOverlay();
}

export function bindOverlay(viewport) {
    hover = aim = null;
    const touch = id => {
        if (aim || id === hover) return;
        hover = id;
        drawOverlay();
    };
    viewport.addEventListener('pointerover', ({ target }) => touch(target.closest('.slot-badge')?.dataset.slotId ?? null));
    viewport.addEventListener('pointerleave', () => touch(null));
}

/** ドックの「敵の狙い」。押すたびに次の段階へ進める。 */
export function bindArrowButton(button) {
    const steps = Object.keys(MODES);
    const show = () => {
        button.dataset.mode = mode;
        button.title = `敵の狙い：${MODES[mode]}`;
        button.setAttribute('aria-label', button.title);
    };
    button.onclick = () => {
        mode = steps[(steps.indexOf(mode) + 1) % steps.length];
        show();
        drawOverlay();
    };
    show();
}

if (typeof window !== 'undefined') window.bindArrowButton = bindArrowButton;
