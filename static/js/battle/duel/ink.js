/** キャンバスへ描く小さな図形と、文字・光。戦闘の内容は知らない。 */

import { mix, sat, smooth } from './ease.js';

export const GOLD = '#efd092', PAPER = '#fff5dc';
export const TEAMS = ['#8be8ff', '#ff9985'];
const { sin, cos, PI } = Math;

export function inkOf(c) {
    function paint(alpha, fn) {
        if (alpha <= 0) return;
        c.save();
        c.globalAlpha *= sat(alpha);
        fn();
        c.restore();
    }

    function gradient(x, y, X, Y, ...colors) {
        const g = c.createLinearGradient(x, y, X, Y);
        colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
        return g;
    }

    function shape(fill, stroke, width = 1) {
        if (fill) {
            c.fillStyle = fill;
            c.fill();
        }
        if (stroke) {
            c.lineWidth = width;
            c.strokeStyle = stroke;
            c.stroke();
        }
    }

    function path(points, fill, stroke, width) {
        c.beginPath();
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        if (fill) c.closePath();
        shape(fill, stroke, width);
    }

    const line = (x, y, X, Y, color, width) => path([[x, y], [X, Y]], null, color, width);

    function ellipse(x, y, w, h, fill, stroke, width) {
        c.beginPath();
        c.ellipse(x, y, w, h, 0, 0, 2 * PI);
        shape(fill, stroke, width);
    }

    function bloom(x, y, w, h, color) {
        c.save();
        c.translate(x, y);
        c.scale(w, h);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, color);
        g.addColorStop(1, `${color.slice(0, 7)}00`);
        c.fillStyle = g;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
    }

    const diamond = (x, y, r, fill, edge, h = r) => path([[x, y - h], [x + r, y], [x, y + h], [x - r, y]], fill, edge);

    function star(x, y, r, color = PAPER) {
        path(Array.from({ length: 8 }, (_, i) => {
            const a = i * PI / 4, d = i % 2 ? .21 : 1;
            return [x + cos(a) * d * r, y + sin(a) * d * r * 1.4];
        }), color);
    }

    function type(value, x, y, px, color = PAPER, align = 'center', serif = false, width = 1200, font = '') {
        c.font = font || `bold ${px}px ${serif ? 'Georgia,"Yu Mincho",serif' : '"Yu Gothic UI",Meiryo,sans-serif'}`;
        c.textBaseline = 'middle';
        c.textAlign = align;
        c.lineJoin = 'round';
        c.strokeStyle = '#090d19db';
        c.lineWidth = Math.max(2, px / 9);
        c.strokeText(value, x, y, width);
        c.fillStyle = color;
        c.fillText(value, x, y, width);
    }

    function sparks(x, y, age, dir) {
        if (age < 0 || age > 30) return;
        const v = age / 30;
        paint(1 - smooth(v), () => {
            c.globalCompositeOperation = 'lighter';
            bloom(x, y, 138, 76, '#ffc75691');
            for (let i = 0; i < 32; i++) {
                const angle = i * 2.39996, r = (1 - (1 - v) ** 3) * (44 + (i * 19 % 120));
                const dx = cos(angle) * dir, dy = sin(angle);
                const px = x + r * dx, py = y + r * dy + v * v * 66;
                line(px, py, px + dx * 18 * (1 - v), py + dy * 18 * (1 - v), i % 2 ? '#ffad50' : '#fff5b0', i % 3 + 1);
            }
            star(x, y, 29 * (1 - v) ** 4);
        });
    }

    return { c, paint, gradient, path, line, ellipse, bloom, diamond, star, type, sparks };
}

// 隣り合う破片は同じ亀裂で切り分ける。
const SEAMS = [[0, -45], [27, -18], [45, 0], [18, 27], [0, 45], [-25, 20], [-45, 0], [-16, -29]].map(([x, y], i) => {
    const bend = i % 2 ? .18 : -.13;
    return [[0, 0], [x * .35 + y * bend, y * .35 - x * bend], [x * .66 - y * bend, y * .66 + x * bend], [x, y]];
});

/** 宝石が割れて散る。age は割れてからのコマ数、force は飛ぶ勢い。 */
export function fracture({ c, paint, path, bloom, star }, age, force, color, dir) {
    if (age > 33) return;
    const p = age / 33, travel = (1 - (1 - p) ** 2) * (1 + force * .55);
    paint(1 - smooth(p * 3), () => {
        bloom(0, 0, 134, 95, '#fff3bddd');
        bloom(0, 0, 210, 6, '#fff9d8ee');
        star(0, 0, 39);
    });
    paint(1 - smooth((p - .23) / .77), () => {
        SEAMS.forEach((edge, i) => {
            const next = SEAMS[(i + 1) % SEAMS.length];
            const dx = (edge[3][0] + next[3][0]) / 2, dy = (edge[3][1] + next[3][1]) / 2;
            c.save();
            c.translate((dx * 2.1 + dir * 39) * travel, dy * travel * 1.8 + p * p * 158);
            c.rotate((i % 2 ? -1 : 1) * (3 + i * .53) * p);
            c.scale(1 - p, 1 - p);
            path([...edge, ...next.slice().reverse()], i % 2 ? color : '#314260', PAPER, 1.6);
            path([edge[2], edge[3], next[3]], i % 3 ? '#fffde0ce' : color);
            c.restore();
        });
        for (let i = 0; i < 22; i++) {
            const angle = i * 2.4, radius = travel * (48 + i % 7 * 14);
            star(cos(angle) * radius + dir * travel * 40, sin(angle) * radius + p * p * 95, 2 + i % 4, i % 3 ? color : GOLD);
        }
    });
}

/** 防御の障壁。side は守る側、since は触れてからのコマ数。原点は障壁の中央。 */
export function barrier({ c, paint, path, line, bloom, diamond, star, sparks }, side, since, broken) {
    const d = side ? 1 : -1, color = TEAMS[side], shade = side ? '#ba3421' : '#315fba';
    const open = smooth((since + 16) / 14), split = broken ? sat((since - 10) / 22) : 0;
    paint(open * (1 - (broken ? split : smooth((since - 18) / 24))), () => {
        c.scale(d * open, open);
        bloom(0, 0, 113, 190, `${color}ba`);
        const rim = [[0, -146], [48, -83], [44, 68], [0, 146], [-44, 68], [-48, -83]];
        rim.forEach((p, i) => {
            const q = rim[(i + 1) % rim.length];
            paint(1, () => {
                c.translate((100 + p[0] * 2) * split, (p[1] + q[1]) * .56 * split + 82 * split ** 2);
                c.rotate((i % 2 ? 1 : -1) * split * 1.7);
                path([[0, 0], p, q], i % 2 ? `${color}94` : `${shade}ab`, color, 1.6);
                line(...p, ...q, PAPER, 3);
            });
        });
        if (!split) {
            diamond(0, 0, 32, `${shade}99`, color, 92);
            star(0, 0, 22);
        }
    });
    sparks(-32 * d, -1, since, d);
    if (broken) sparks(0, -1, since - 10, d);
}

/** 金細工のHPの数字。減った時は揺れ、残りわずかなら赤くする。盤面の駒の数字と同じ動き。 */
export function goldNumber({ c, star }, x, y, value, low, age, delta, heavy, calm) {
    const t = age / (heavy ? 27 : 18), hit = delta < 0 && t >= 0 && t < 1, kick = hit && !calm ? (1 - t) ** 2 : 0;
    const red = low || hit;
    const colors = red ? ['#ffe9d8', '#ff9d73', '#a32a18', '#ff7a52', '#ffd0b0'] : ['#fffbe2', '#ffe08a', '#b8741f', '#ffd571', '#fff0b8'];
    c.save();
    c.translate(x - (heavy ? 6 : 3) * cos(6 * PI * t) * kick, y);
    c.scale(1 + (heavy ? .45 : .2) * kick, 1 + (heavy ? .45 : .2) * kick);
    c.font = '900 29px Cinzel,Georgia,serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.strokeStyle = red ? '#2b0806' : '#2a1606';
    c.lineWidth = 5;
    c.strokeText(value, 0, 0);
    const metal = c.createLinearGradient(0, -15, 0, 15);
    colors.forEach((color, i) => metal.addColorStop([.18, .42, .54, .62, .82][i], color));
    c.fillStyle = metal;
    c.fillText(value, 0, 0);
    if (!calm && delta && age >= 0 && age < 36) {
        const w = c.measureText(value).width, u = .2 + age / 60, shine = c.createLinearGradient(-w, 0, w, 0);
        shine.addColorStop(u - .12, '#fff0');
        shine.addColorStop(u, '#fff');
        shine.addColorStop(u + .12, '#fff0');
        c.fillStyle = shine;
        c.fillText(value, 0, 0);
        c.translate(w / 2, -10);
        c.rotate(age * .018);
        star(0, 0, sin(age * PI / 36) * 8, '#fff');
    }
    c.restore();
}

/** 漂う塵。演出の間は、盤面の塵の代わりに演出のキャンバスへ描いて、画面の層を増やさない。 */
export function dustOf(c) {
    let seed = 19;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dots = Array.from({ length: 46 }, () => (
        { x: random(), y: random(), r: .6 + random() * 1.7, v: .00012 + random() * .00035, phase: random() * 6.3 }));
    return ({ scale, x: left, y: top }, time) => {
        for (const d of dots) {
            const rise = d.y - d.v * time;
            const x = ((d.x + sin(time / 2400 + d.phase) * .012) * 1600 - 200) * scale + left;
            const y = ((rise - Math.floor(rise)) * 900 - 110) * scale + top;
            // キャンバスの端で切れて見えないように消す。
            const edge = Math.min(x, 1200 - x, y, 675 - y) / 70;
            if (edge <= 0) continue;
            c.fillStyle = `rgba(255,222,165,${mix(0, .18 + .22 * sin(time / 800 + d.phase), Math.min(1, edge))})`;
            c.beginPath();
            c.arc(x, y, d.r * scale, 0, 2 * PI);
            c.fill();
        }
    };
}
