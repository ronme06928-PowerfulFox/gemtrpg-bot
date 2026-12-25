/**
 * 演出の座標（横1200・縦675）での立ち位置とカメラ。
 * 場所は人物ごとの［足元の x, 足元の y, 立ち絵の背］で表し、盤面の座標や判定には使わない。
 */

import { blend, mix, smooth } from './ease.js';
import { flightOf } from './pace.js';

export const HALF_GAP = 193.75; // 打ち合う時の、中央から足元まで
export const FLOOR = 490;       // 打ち合う時の足元の高さ
const MIDDLE = 337.5;
export const WIDE = [600, MIDDLE, 1]; // 盤面の全景。宣言の時と同じ大きさ

const zoomFor = (places, pair, boss) => (boss ? 320 : 267) / Math.max(...pair.map(key => places[key][2]));

/** 走り寄る人の着く所。pair は左右の順。 */
export function approachPoint(places, pair, lead, boss) {
    const [x, y] = places[pair.find(key => key !== lead)], sign = lead === pair[0] ? -1 : 1;
    return [x + sign * 2 * HALF_GAP / zoomFor(places, pair, boss), y];
}

/** 遠隔が動かずに撃てる間合いか。近すぎる時と、弾が立って見える時は立ち位置を取り直す。 */
export function clearShot(places, pair, shooter, boss) {
    const target = pair.find(key => key !== shooter);
    const dx = (places[target][0] - places[shooter][0]) * (shooter === pair[0] ? 1 : -1);
    return dx >= 2 * HALF_GAP / zoomFor(places, pair, boss) * .95 && Math.abs(places[target][1] - places[shooter][1]) <= dx * .45;
}

/** 撃つ側から標的へ向かう線。x・y は当たる所、reach は攻撃の絵の元の間合いとの差。 */
export function aimAt(actors, side) {
    const from = actors[side], [sx, sy] = from.home, [tx, ty, h] = actors[1 - side].home, { dir } = from;
    const size = Math.min(1.05, Math.max(.55, h / 300));
    const x = tx - dir * 40 * size, y = ty - Math.min(156 * size, h * .6);
    const dx = Math.abs(tx - sx), dy = y - (sy - 156 * size);
    return { x, y, dir, size, angle: Math.atan2(dy, Math.max(1, dx)), reach: 640 - Math.hypot(dx, dy) / size };
}

function chase(m, places, progress) {
    const [x, y] = places[m.lead];
    // 小さい人を捉えてから、ボスの耳と頭上の宝石が離れるまで視野を広げる。
    const end = zoomFor(places, m.pair, m.boss);
    const start = m.boss ? Math.max(end, 196 / places[m.lead][2]) : end;
    const scale = mix(start, end, smooth(progress));
    // 走り出す側を中央近くに捉え、接近につれて相手の入る余白を広げる。
    const ahead = (m.lead === m.pair[0] ? 1 : -1) * mix(65, HALF_GAP, progress);
    return [x + ahead / scale, y - (FLOOR - MIDDLE) / scale, scale];
}

/** 支援の画。使用者と、値の変わる人を全員収める。誰もいなければ全景。 */
export function closeUp(places, pair) {
    if (!pair.length) return WIDE;
    const all = pair.map(key => places[key]), tall = Math.max(...all.map(p => p[2]));
    const left = Math.min(...all.map(([x, , h]) => x - h / 2)), right = Math.max(...all.map(([x, , h]) => x + h / 2));
    const top = Math.min(...all.map(([, y, h]) => y - h)), foot = Math.max(...all.map(p => p[1]));
    const scale = Math.max(1, Math.min(250 / tall, 760 / (right - left), 330 / (foot - top)));
    return [(left + right) / 2, foot - (FLOOR - MIDDLE) / scale, scale];
}

/** 遠隔の画。二人を収める・撃つ側に寄る・標的に寄るの3つを、弾に合わせてつなぐ。 */
export function shotKeys(m) {
    const near = zoomFor(m.before, m.pair, m.boss);
    const [a, b] = m.pair.map(key => m.before[key]);
    const scale = Math.min(near, Math.max(1, 820 / Math.abs(b[0] - a[0])));
    const both = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - (482 - MIDDLE) / scale, scale];
    const on = (side, gap, zoom) => {
        const [x, y] = m.before[m.pair[side]];
        return [x + (side ? -1 : 1) * gap / zoom, y - (FLOOR - MIDDLE) / zoom, zoom];
    };
    const { beats } = m.play, [first] = beats;
    let now = first.type === 'clash' ? both : on(first.side, 215, mix(scale, near, .5));
    const keys = [[-Infinity, now]];
    const go = (from, to, next) => {
        if (next === now) return;
        keys.push([Math.max(from, keys.at(-1)[0]), now], [to, next]);
        now = next;
    };
    for (const beat of beats) {
        if (beat !== first && now !== both) go(beat.start, beat.start + 30, both);
        if (beat.type === 'clash') continue;
        go(beat.hit - flightOf(beat.art) - 10, beat.hit + 3, beat.follow ? both : on(1 - beat.side, HALF_GAP, near));
    }
    return keys;
}

function shotAt({ shots: keys }, f) {
    const i = keys.findLastIndex(key => key[0] <= f);
    if (i + 1 === keys.length || i <= 0) return keys[Math.max(0, i)][1];
    return blend(keys[i][1], keys[i + 1][1], smooth((f - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
}

const opening = m => (m.far ? shotAt(m, -1) : chase(m, m.before, 0));
const closing = m => (m.far ? shotAt(m, Infinity) : chase(m, m.after, 1));

function between(from, to, f) {
    const v = smooth((f - from.back) / (to.depart - from.back)), a = closing(from), b = opening(to);
    const view = blend(a, b, v);
    view[2] -= Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1]) / 530) * (view[2] - 1) * .2 * Math.sin(Math.PI * v);
    return view;
}

// 演出の「軽め」では、滑らせずに構図を切り替える。
function lookAt(t, m, index, f, places, run, calm) {
    const prev = t.matches[index - 1], next = t.matches[index + 1];
    if (calm) return f >= m.back && !next ? WIDE : closing(m);
    if (f < m.depart) return prev ? between(prev, m, f) : blend(WIDE, opening(m), smooth((f - m.from) / (m.depart - m.from)));
    if (f >= m.back) return next ? between(m, next, f) : blend(closing(m), WIDE, smooth((f - m.back) / 90));
    if (m.far) return shotAt(m, f);
    // 前進にわずかに遅れて視線が追いつく。
    const lag = Math.sin(Math.PI * run) * .075, [x, y, scale] = chase(m, places, run);
    const [dx, dy] = [0, 1].map(i => (m.after[m.lead][i] - m.before[m.lead][i]) * lag);
    return [x - dx, y - dy, scale];
}

/** カメラと、画面の上での人物の場所。poses は足元からの動き、places は今の立ち位置。 */
export function shoot(t, m, index, f, poses, places, run, calm) {
    const [cx, cy, scale] = lookAt(t, m, index, f, places, run, calm);
    const camera = { scale, x: 600 - cx * scale, y: MIDDLE - cy * scale };
    // 攻撃・回避の踏み込みと反動だけを、静止した姿との差として足す。
    const attack = smooth((f - m.contact + 24) / 13) * (1 - smooth((f - m.back + 16) / 16));
    // 引いた画面では、足運びの幅も同じだけ縮める。
    const ratio = m.far && m.pair.length ? scale / zoomFor(m.before, m.pair, m.boss) : 1;
    const actors = poses.map((pose, id) => {
        const [x, y, h] = places[pose.key], moving = pose.key === m.lead && !m.far;
        const weight = pose.lead ? attack : 0, ground = y * scale + camera.y;
        const stride = moving ? Math.sin(run * Math.PI * 4) ** 2 : 0;
        const lean = moving ? pose.dir * .13 * Math.sin(run * Math.PI) : 0;
        return { ...pose, id, ground, h: h * scale, home: [x * scale + camera.x, ground, h * scale],
            x: x * scale + camera.x + pose.dx * weight * ratio,
            y: ground - stride * 10 + pose.dy * weight * ratio,
            angle: lean + pose.angle * weight };
    });
    return { actors, camera };
}
