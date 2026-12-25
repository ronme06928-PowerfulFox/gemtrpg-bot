/** 対決の舞台。盤面の駒・床・遠景を、frame.js が返す1コマの姿に合わせて動かす。 */

import { drawScenery } from '../board/backdrop.js';
import { SLOT } from '../board/formation.js';
import { currentView, project } from '../board/camera.js';
import { critical } from '../board/piece.js';
import { mix, sat, smooth } from './ease.js';
import { readings, reserveVisibility } from './frame.js';

const WIDTH = 1200, HEIGHT = 675; // 演出の座標の大きさ
const PORTRAIT = 320; // 立ち絵を組む大きさ（演出の座標）。これより大きくは映さない
const LEAVE = 500;    // 宣言の明るさへ戻す長さ（ms）

/** 横1200・縦675の演出の画面を、盤面のどこへどの大きさで置くか。 */
export function screenOf({ width, height }) {
    const pixel = Math.min(.78 * height / HEIGHT, .95 * width / WIDTH);
    return { pixel, width, left: width / 2 - WIDTH / 2 * pixel, top: height / 2 - HEIGHT / 2 * pixel };
}

/** 陣形の場所を、演出の座標での［足元の x, 足元の y, 立ち絵の背］にする。 */
export function seatOf({ x, y, w, portrait }, { pixel, left, top }) {
    return [(x + w / 2 - left) / pixel, (y + SLOT + portrait - top) / pixel, portrait / pixel];
}

// 遠くの壁には、視点の動きを少しだけ伝える。端が見える手前で滑らかに止める。
function distantView(width, height, x, y, zoom) {
    const scale = 1.12 + .24 * Math.tanh(Math.max(0, zoom - 1));
    const offset = (size, pan) => {
        const margin = size * (scale - 1) / 2, shift = pan + size * (zoom - 1) / 2;
        return margin * (.95 * Math.tanh(shift * .2 / margin) - 1);
    };
    return [offset(width, x), offset(height, y), scale];
}

// 倒れる角度。床に着いてから少しだけ弾む。
function fallAngle(age) {
    const t = Math.max(0, age / 45);
    return t >= 1 ? 70 : 70 * (t < .7 ? (t / .7) ** 2 : 1 - .07 * Math.sin((t - .7) / .3 * Math.PI));
}

const layer = (id, tag = 'canvas') => Object.assign(document.createElement(tag), { id, className: 'duel-layer' });

/** cast は board.js の castOf()。返す draw(s, k) の k は、宣言の視点（0）から演出のカメラ（1）への移り具合。 */
export function openStage({ viewport, width, height, people, places }, fell) {
    const screen = screenOf({ width, height }), { pixel, left, top } = screen;
    const map = document.getElementById('game-map'), pieces = document.getElementById('map-token-layer');
    const far = layer('duel-far'), floor = layer('duel-floor'), canvas = layer('duel-film');
    drawScenery(far, floor, { width, height, places });
    map.insertBefore(far, pieces);
    map.insertBefore(floor, pieces);
    const density = devicePixelRatio || 1;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    Object.assign(canvas.style, { left: 0, top: 0, width: '100%', height: '100%' });
    map.after(canvas);
    viewport.classList.add('is-dueling');

    const parts = people.map(({ el }) => ({ el, portrait: el.querySelector('.piece-portrait') }));
    for (const { portrait } of parts) portrait.style.setProperty('--piece-portrait', `${PORTRAIT * pixel}px`);

    function piece(s, actor, k, view, list) {
        const { key } = actor, { el, portrait } = parts[key], base = project(people[key].spot, view.s);
        const foot = [base.x + base.w / 2, base.y + SLOT + base.portrait];
        const x = mix(foot[0], left + actor.x * pixel - view.x, k), y = mix(foot[1], top + actor.y * pixel - view.y, k);
        const size = mix(base.portrait, actor.h * pixel, k) / (PORTRAIT * pixel);

        const struck = s.struck.includes(actor.id), cutout = portrait.dataset.kind === 'cutout';
        const down = s.f - (fell(key) ?? Infinity), outward = people[key].side === 'enemy' ? 1 : -1;
        // 立て札は板として扱い、傾きを抑えて、打たれた時に揺らす。倒れる時は奥へ伏せる。
        const sway = struck && !s.calm ? .15 * Math.exp(-s.age / 11) * Math.sin(s.age * .85) : 0;
        const angle = cutout ? actor.angle + outward * 1.43 * smooth(down / 42) : actor.angle * .56 + sway;
        const tip = down > 0 && !cutout ? ` perspective(2450px) rotateX(${fallAngle(down)}deg)` : '';
        const shown = s.present[key] * mix((1 - s.quiet) * s.clear[key] * reserveVisibility(actor, list), 1, s.star[key]);
        const alpha = down > 0 ? shown * (1 - smooth((down - 30) / 16)) : shown;

        portrait.style.transform = `translate3d(${(x - foot[0]).toFixed(2)}px, ${(y - foot[1] + 30 * (1 - s.present[key])).toFixed(2)}px, 0) scale(${size.toFixed(4)})${tip} rotate(${angle.toFixed(4)}rad)`;
        portrait.style.opacity = alpha.toFixed(3);
        // 出番の人を手前に（勝っている側を上に）、ほかは足元の高さの順に重ねる。
        el.style.zIndex = String(actor.lead && s.focus > 0 ? 2000 + (actor.id === s.winner ? 1 : 0) : Math.max(0, Math.round(actor.ground)));
        el.classList.toggle('is-impact', struck && s.age < 9);
        el.classList.toggle('is-braced', actor.lead && s.braced);
        el.classList.toggle('is-low', critical(s.hp[key], people[key].max));
    }

    function scenery({ camera, focus, finale }, k, view) {
        const z = camera.scale, x = left * (1 - z) + pixel * camera.x, y = top * (1 - z) + pixel * camera.y;
        const place = (node, [px, py, scale]) => {
            node.style.transform = `translate3d(${(mix(view.x, px, k) - view.x).toFixed(2)}px, ${(mix(view.y, py, k) - view.y).toFixed(2)}px, 0) scale(${mix(view.s, scale, k).toFixed(4)})`;
        };
        place(floor, [x, y, z]);
        place(far, distantView(width, height, x, y, z));
        // とどめの間は床を落として、人物だけを残す。
        floor.style.opacity = ((1 - .15 * focus) * (1 - .55 * finale)).toFixed(3);
    }

    return {
        canvas, screen,
        /** 残像に使う絵。立て札の人は出さない。 */
        picture(key) {
            const { portrait } = parts[key], img = portrait.querySelector('img');
            return portrait.dataset.kind === 'cutout' && img?.naturalWidth ? img : null;
        },
        draw(s, k) {
            const view = currentView(), list = readings(s);
            scenery(s.calm ? { ...s, focus: 0, finale: 0 } : s, sat(k), view);
            for (const actor of s.actors) piece(s, actor, sat(k), view, list);
        },
        close(at = false) {
            for (const { el, portrait } of parts) {
                portrait.removeAttribute('style');
                el.classList.remove('is-impact', 'is-braced');
            }
            canvas.remove();
            viewport.classList.remove('is-dueling');
            for (const node of [far, floor]) {
                if (at) node.remove();
                else node.animate({ opacity: [node.style.opacity || 1, 0] }, LEAVE).finished.finally(() => node.remove());
            }
        },
    };
}
