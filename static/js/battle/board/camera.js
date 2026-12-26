/** 盤面の視点。1倍で全員が収まり、拡大すると立ち絵・間隔・背景だけが大きくなる。人物へ寄ることもできる。 */

import { BODY, INFO, SLOT } from './formation.js';

const MAX = 2.5, NEAR = 4;    // 倍率の上限と、人物へ寄っている間の上限（寄った倍率の方が大きければ、そちら）
export const FOCUS_INFO = 1.5; // 寄った人物の、足元の情報の倍率
const PERSON = .85, MARGIN = 8, GLIDE = 360; // 立て札の中の人物の背の割合、寄った時の上下の空き（px）、寄る時間（ms）
const STEP = 1.25;
const DRAG = 4; // これより動かしたら、押した操作として扱わない（px）
const EDGE = 96, SPEED = 14; // ドラッグで視点が動き始める端からの幅と、一番速い1コマ（px）

let view = { s: 1, x: 0, y: 0 };
let near = null; // 人物へ寄っている間。{ side: 右の欄の幅, max: 倍率の上限, back: 元の視点 }
let gliding = 0;
export const currentView = () => view;

const clamp = (low, value, high) => Math.min(high, Math.max(low, value));

/** size は駒を置ける範囲。side は右に重なる欄の幅で、その下までは動ける。 */
export function clampView({ s, x, y }, { width, height, side = 0, max = MAX }) {
    s = clamp(1, s, max);
    return { s, x: clamp(width * (1 - s) - side, x, 0), y: clamp(height * (1 - s), y, 0) };
}

/** (px, py) の下にある場所を動かさずに、倍率を factor 倍する。 */
export function zoomAt({ s, x, y }, factor, px, py, size) {
    const next = clamp(1, s * factor, size.max ?? MAX), ratio = next / s;
    return clampView({ s: next, x: px - (px - x) * ratio, y: py - (py - y) * ratio }, size);
}

/** 陣形の場所を倍率に合わせて置き直す。速度の段と足元の情報の大きさは変えない。 */
export function project(place, s) {
    const portrait = place.portrait * s;
    const w = Math.max(place.w, Math.ceil(portrait * BODY));
    return { ...place, portrait, w,
        x: s * (place.x + place.w / 2) - w / 2,
        y: s * (place.y + SLOT + place.portrait) - portrait - SLOT };
}

/** 場所 place の人物の、速度から足元の情報までが、右の欄を除いた範囲の中央で大きく見える視点。framed は立て札の絵。 */
export function focusView(place, { width, height }, side) {
    const info = INFO.h * FOCUS_INFO, room = height - SLOT - info - 2 * MARGIN;
    const s = Math.max(1, room * (place.framed ? 1 : PERSON) / place.portrait);
    return { s, x: (width - side) / 2 - s * (place.x + place.w / 2), y: (height + SLOT - info) / 2 - s * (place.y + SLOT + place.portrait / 2) };
}

const bounds = size => (near ? { ...size, side: near.side, max: near.max } : size);

/** 盤面の大きさが変わった時に、外が見えない所まで戻す。 */
export function fitView(size) {
    if (!gliding) view = clampView(view, bounds(size));
}

let glide = () => {};
/** place の人物へ寄る。右の side pxは欄に使う。at は「すぐに」。 */
export function lookAt(place, size, side, at = false) {
    const to = focusView(place, size, side);
    near = { side, max: Math.max(NEAR, to.s), back: near?.back ?? view };
    glide(clampView(to, bounds(size)), at);
}

/** 寄る前の視点へ戻る。 */
export function lookBack() {
    if (!near) return;
    const { back } = near;
    near = null;
    glide(back);
}

/** 盤面の中の (x, y) が端に近ければ、その方向へ視点を動かす量。 */
export function edgePan({ x, y }, { width, height }) {
    const pull = (at, end) => SPEED * (clamp(0, 1 - at / EDGE, 1) - clamp(0, 1 - (end - at) / EDGE, 1));
    return { x: pull(x, width), y: pull(y, height) };
}

let pull = () => {};
/** ドラッグ中に毎コマ呼ぶ。拡大している時だけ、端へ寄せた方へ視点を動かす。 */
export const pullView = (clientX, clientY) => pull(clientX, clientY);

/** size() は駒を置ける範囲の大きさ。onChange は視点が変わった後に呼ぶ。 */
export function bindCamera(viewport, size, onChange) {
    view = { s: 1, x: 0, y: 0 };
    near = null;
    cancelAnimationFrame(gliding);
    gliding = 0;
    let frame = 0;
    glide = (to, at = false) => {
        cancelAnimationFrame(gliding);
        const from = view, start = performance.now();
        const time = at || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : GLIDE;
        const step = now => {
            const k = time ? clamp(0, (now - start) / time, 1) : 1, ease = 1 - (1 - k) ** 3;
            view = Object.fromEntries(['s', 'x', 'y'].map(key => [key, from[key] + (to[key] - from[key]) * ease]));
            gliding = k < 1 ? requestAnimationFrame(step) : 0;
            if (!gliding) view = clampView(to, bounds(size()));
            onChange();
        };
        gliding = requestAnimationFrame(step);
    };
    const move = next => {
        cancelAnimationFrame(gliding);
        gliding = 0;
        view = clampView(next, bounds(size()));
        frame ||= requestAnimationFrame(() => { frame = 0; onChange(); });
    };
    pull = (clientX, clientY) => {
        const box = viewport.getBoundingClientRect(), by = edgePan({ x: clientX - box.left, y: clientY - box.top }, size());
        if (view.s > 1 && (by.x || by.y)) move({ s: view.s, x: view.x + by.x, y: view.y + by.y });
    };
    const zoom = factor => () => move(zoomAt(view, factor, (size().width - (near?.side ?? 0)) / 2, size().height / 2, bounds(size())));
    document.getElementById('zoom-in-btn').onclick = zoom(STEP);
    document.getElementById('zoom-out-btn').onclick = zoom(1 / STEP);
    document.getElementById('reset-view-btn').onclick = () => move({ s: 1, x: 0, y: 0 });

    const map = document.getElementById('game-map');
    viewport.addEventListener('wheel', event => {
        if (!map.contains(event.target)) return; // 解決の窓の中では、窓を動かす
        event.preventDefault();
        const box = viewport.getBoundingClientRect();
        move(zoomAt(view, Math.exp(-event.deltaY * .0015), event.clientX - box.left, event.clientY - box.top, bounds(size())));
    }, { passive: false });

    map.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary || view.s <= 1 || event.target.closest('.map-token')) return;
        const from = { ...view, px: event.clientX, py: event.clientY };
        let moved = false;
        map.setPointerCapture(event.pointerId);
        map.onpointermove = ({ clientX, clientY }) => {
            const dx = clientX - from.px, dy = clientY - from.py;
            if (!moved && Math.hypot(dx, dy) < DRAG) return;
            moved = true;
            viewport.classList.add('is-panning');
            move({ s: view.s, x: from.x + dx, y: from.y + dy });
        };
        map.onpointerup = map.onpointercancel = () => {
            map.onpointermove = map.onpointerup = map.onpointercancel = null;
            viewport.classList.remove('is-panning');
            if (!moved) return;
            // 離した時の click で、選んでいる途中の対象が外れないようにする。
            const stop = click => click.stopImmediatePropagation();
            window.addEventListener('click', stop, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', stop, { capture: true }));
        };
    });
}
