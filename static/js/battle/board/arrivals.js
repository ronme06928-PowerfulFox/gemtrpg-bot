/** 戦闘中に盤面へ出る人と、盤面からいなくなる人の見せ方。説明の文字は出さない。 */

import { sound } from '../duel/sounds.js';

const ENTER = 600, LEAVE = 700; // 長さ（ms）

const light = () => window.Fx?.getLevel?.() === 'light';

/** 出入りの音。何人いても1回で、入れ替わりは現れた方だけを鳴らす。 */
export function announce(arrived, left) {
    if (arrived || left) sound(arrived ? 'appear' : 'vanish');
}

/** 召喚された人は足元から、ほかの人は自分の陣営の外側から出る。 */
export function enterPiece(el, { summoned, side }) {
    const from = summoned ? '0 28px' : `${side === 'enemy' ? 70 : -70}px 0`, still = light();
    el.animate({
        opacity: [0, 1],
        translate: still ? ['0 0', '0 0'] : [from, '0 0'],
        filter: still ? ['none', 'none'] : ['brightness(2.2)', 'brightness(1)'],
    }, { duration: ENTER, easing: 'ease-out' });
}

/** 盤面の駒としては先に外し、色を失わせて消す。 */
export function leavePiece(el) {
    delete el.dataset.id;
    el.style.pointerEvents = 'none';
    el.animate({ opacity: [1, 0], filter: ['grayscale(0)', 'grayscale(1) brightness(.5)'] }, { duration: LEAVE, easing: 'ease-in', fill: 'forwards' })
        .finished.finally(() => el.remove());
}

/** 絵が替わった時の光。 */
export function flashPiece(portrait) {
    if (!light()) portrait.animate({ filter: ['brightness(2.4)', 'brightness(1)'] }, { duration: ENTER, easing: 'ease-out' });
}
