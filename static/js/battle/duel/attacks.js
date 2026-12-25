/**
 * 攻撃の絵の正本。計画72で決めた形で、試写室と盤面の試作もこのファイルを読む。
 * 時計・音・画面の部品は持たず、渡されたキャンバスへ、命中を0とするコマの絵を1枚描く。
 */

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const { sin, cos, PI, abs, round } = Math;
const tau = 2 * PI;
const gold = '#ebce92';
const cream = '#fff6dd';
let c;
let seed;

function rand() {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    return seed / 4294967296;
}

function rect(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
}

function grad(x, y, X, Y, ...cols) {
    let g = c.createLinearGradient(x, y, X, Y);
    cols.forEach((v, i) => g.addColorStop(i / (cols.length - 1), v));
    return g;
}

function bloom(x, y, r, col) {
    let g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col.slice(0, 7) + '00');
    rect(x - r, y - r, r * 2, r * 2, g);
}

function path(pts, fill, stroke, w = 1, close = true) {
    c.beginPath();
    pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    if (close) c.closePath();
    if (fill) {
        c.fillStyle = fill;
        c.fill();
    }
    if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = w;
        c.stroke();
    }
}

function line(x, y, X, Y, clr = gold, w = 1) {
    path([[x, y], [X, Y]], null, clr, w, false);
}

function oval(x, y, a, b, fill, stroke, w = 1) {
    c.beginPath();
    c.ellipse(x, y, a, b, 0, 0, tau);
    if (fill) {
        c.fillStyle = fill;
        c.fill();
    }
    if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = w;
        c.stroke();
    }
}

function star(x, y, r, k = 1, col = gold) {
    path([[x - r, y], [x - r * 0.16, y - r * k * 0.16], [x, y - r * k], [x + r * 0.16, y - r * k * 0.16], [x + r, y], [x + r * 0.16, y + r * k * 0.16], [x, y + r * k], [x - r * 0.16, y + r * k * 0.16]], col);
}

function kite(x, y, r, clr = gold) {
    path([[x - r, y], [x, y - r], [x + r, y], [x, y + r]], clr);
}
const sat = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => (v = sat(v), v * v * (3 - 2 * v));
const extr = (v) => 1 - (1 - sat(v)) ** 3;
const pulse = (v) => sin(PI * sat(v));
const mix = (a, b, u) => a + (b - a) * u;

function fade(a, fn) {
    if (a <= 0) return;
    c.save();
    c.globalAlpha *= sat(a);
    fn();
    c.restore();
}

function dust(x, at, direction) {
    const t = et - at;
    if (t < 0 || t > 0.46) return;
    const q = sat(t / 0.46);
    seed = 103;
    fade((1 - q) ** 2, () => {
        for (let j = 0; j < 24; j++) {
            const X = x + direction * (25 + rand() * 142 * extr(q)), Y = 443 - (5 + rand() * 56) * pulse(q);
            const w = rand() * 5 + 1;
            path([[X, Y], [X + w, Y - w], [X + direction * w * 1.9, Y + 1]], j % 2 ? '#baeaff' : '#f4c786');
        }
        oval(x, 442, 40 + 120 * extr(q), 10, null, '#cde8faa3', 1.6);
    });
}

function flare(x, y, w, h, color) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    bloom(0, 0, 1, color);
    c.restore();
}
const downAngle = 45;

function descendingCut() {
    const angle = downAngle * PI / 180, hit = 0.68 / 1.12, x = 890, y = 287;
    const bend = Math.min(angle - 0.04, 0.7);
    const radius = 273 / bend;
    const at = (u) => {
        const phi = angle + (u - hit) * bend / hit;
        return [x + radius * (sin(phi) - sin(angle)), y + radius * (cos(angle) - cos(phi))];
    };
    const theta = (u) => {
        const [ax, ay] = at(u - 1e-4), [bx, by] = at(u + 1e-4);
        return Math.atan2(by - ay, bx - ax);
    };
    const approach = sat(1 + impactAge / (0.27 * 0.68));
    const front = impactAge < 0 ? hit * approach : hit + (1 - hit) * sat(release / 0.1188);
    return { at, theta, hit, x, y, angle, front };
}

function rimOfSwing(curve, u, k = 1) {
    const [x, y] = curve.at(u), dir = curve.theta(u);
    const h = (strong ? 47 : -40) * pulse(u) * k;
    return [x - h * sin(dir), y + h * cos(dir)];
}

function edgeContact(curve) {
    const u = curve.hit, [x, y] = rimOfSwing(curve, u);
    const [a, b] = rimOfSwing(curve, u - 1e-4), [A, B] = rimOfSwing(curve, u + 1e-4);
    return { x, y, angle: Math.atan2(B - b, A - a) };
}

function strikeForm(curve) {
    const N = 144;
    const nodes = Array.from({ length: N + 1 }, (_, i) => {
        const u = mix(0, curve.front, i / N), a = curve.theta(u);
        const [x, y] = rimOfSwing(curve, u);
        const r = u / curve.front;
        return { x, y, dx: -sin(a), dy: cos(a), r, weight: pulse(r) ** 0.94 };
    });
    const sample = ({ x, y, dx, dy }, d) => [x + dx * d, y + dy * d];
    const shade = (...cols) => grad(nodes[0].x, nodes[0].y, nodes[N].x, nodes[N].y, ...cols);
    function strip(inner, outer, col, start = 0, finish = 1) {
        const a = [], b = [];
        const first = Math.max(0, Math.round(start * N)), last = Math.min(N, Math.round(finish * N));
        if (last - first < 2) return;
        for (let i = first; i <= last; i++) {
            const s = (i - first) / (last - first);
            a.push(sample(nodes[i], inner(nodes[i], s)));
            b.push(sample(nodes[i], outer(nodes[i], s)));
        }
        path([...a, ...b.reverse()], col);
    }
    function strand(start, finish, offset, radius, col, tilt = 0, soft = 0.75) {
        const mid = (p, z) => offset(p) + tilt * (z - 0.5);
        strip((p, z) => mid(p, z) - radius * pulse(z) ** soft, (p, z) => mid(p, z) + radius * pulse(z) ** soft, col, start, finish);
    }
    const power = 0.14 + 0.86 * ease(curve.front / 0.87);
    const w = (p) => 58 * power * p.weight * (0.86 + 0.28 * p.r);
    const edge = () => 0;
    const gradient = shade('#ffc259', '#ffe391', '#fff8cc', '#ffdc77', '#ffab28');
    const whiteHot = shade('#ffe2a1', '#fffbe6', '#fffef0', '#fff2b5', '#ffd986');
    fade(0.88, () => {
        for (let k = 1; k <= 12; k++) strip(edge, (p) => w(p) * k / 12, k === 12 ? '#ffae341e' : '#ffb5380b');
        strand(0.015, 0.985, w, 0.9, '#ffdb806d');
    });
    fade(0.32, () => {
        strip(edge, w, shade('#ffd074a0', '#f88b25d9', '#efa140d9', '#ffae37b0', '#ff8c24aa'));
        strip(edge, (p) => w(p) * (0.69 - 0.29 * p.r), shade('#ffe9aa', '#ffcc5e', '#ffda7a', '#ffac39'));
        strip(edge, (p) => w(p) * (0.24 - 0.1 * p.r), whiteHot);
        strip((p) => w(p) * 0.968, w, '#ffda85a6');
    });
    strip(edge, (p) => w(p) * 0.15, gradient);
    strand(0.015, 0.845, (p) => -power * p.weight * 18, 1.24, gradient, 7);
    strand(0.17, 0.94, (p) => w(p) * 0.68 + power * p.weight * 13, 1.52, gradient, 13);
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const [r, color] of [[16, '#ff9c1810'], [10, '#ff9d1922'], [6, '#ffd4644a']]) strand(0, 1, edge, r * 0.93, color);
    c.restore();
    strand(0, 1, edge, 3.8 * 0.93, gradient, 0, 0.62);
    strand(0, 1, edge, 1.88 * 0.93, whiteHot, 0, 0.52);
}

function contactLight(curve, frames, outward) {
    edgeLight(edgeContact(curve), frames, outward);
}
const physicalFlash = { haze: '#ff9b313f', glow: '#ffce747a', streak: '#ffcd7070', center: '#fff4c2cf', outer: '#ffd36c5c', rim: '#ffedb7e3', star: '#fffdea' };

function edgeLight({ x, y, angle }, frames, outward, light = physicalFlash) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    const f = impactAge * 60;
    const p = sat((f - 4) / (frames - 4));
    const core = outward ? 1 - ease((f - 4) / Math.min(5, (frames - 4) * 0.45)) : 1 - ease((f - 4) / 9);
    const edge = 1.36 * (0.78 * p + 0.22 * ease(p)) - 0.3;
    function sweep(col, r) {
        if (!outward || p <= 0) return col;
        const g = c.createLinearGradient(-r, 0, r, 0);
        const opacity = (d) => ease((d - edge) / 0.3);
        for (let j = -24; j <= 24; j++) {
            let a = opacity(Math.abs(j) / 24) * (col.length === 9 ? parseInt(col.slice(7), 16) : 255);
            g.addColorStop((j + 24) / 48, col.slice(0, 7) + Math.round(a).toString(16).padStart(2, '0'));
        }
        return g;
    }
    c.scale(0.12 + 0.88 * extr(f / 3) + 0.12 * ease((f - 3) / 9), (0.5 + 0.5 * extr(f / 2)) * (outward ? 1 - 0.52 * ease(p) : 1 - 0.8 * ease((f - 4) / 9)));
    fade(core, () => {
        c.globalCompositeOperation = 'lighter';
        flare(0, 0, 148, 90, light.haze);
        flare(0, 0, 85, 52, light.glow);
        flare(0, 0, 203, 23, light.streak);
        flare(0, 0, 38, 30, light.center);
    });
    fade(outward ? 1 - 0.42 * ease(p) : 1 - ease(p), () => {
        for (const [r, w, clr] of [[191, 11, light.outer], [188, 6, light.rim], [185, 3.2, '#ffffff']]) {
            path([[-r, 0], [-24, -w], [0, -w * 1.13], [24, -w], [r, 0], [0, w]], sweep(clr, r));
        }
    });
    fade(core, () => star(0, 0, 10, 4.9, light.star));
    c.restore();
}
let fullArc;
let maskedArc;

function fixedStroke(curve, vanish) {
    const left = 558, top = 68, width = 482, height = 418, scale = 2;
    const world = c;
    if (!fullArc) {
        fullArc = makeCanvas(width * scale, height * scale);
        maskedArc = makeCanvas(width * scale, height * scale);
        c = fullArc.getContext('2d');
        try {
            c.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
            strikeForm({ ...curve, front: 1 });
        } finally {
            c = world;
        }
    }
    const g = maskedArc.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width * scale, height * scale);
    g.drawImage(fullArc, 0, 0);
    g.save();
    g.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    g.globalCompositeOperation = 'destination-in';
    const exiting = vanish > 0;
    const u = exiting ? vanish : curve.front;
    const [x, y] = rimOfSwing(curve, u);
    const dir = curve.theta(u) + (exiting ? -0.53 : 0.34);
    const dx = cos(dir), dy = sin(dir);
    const a = exiting ? -92 : -29 + 32 * u;
    const b = exiting ? 94 * u : 4 + 31 * u;
    const mask = g.createLinearGradient(x + a * dx, y + a * dy, x + b * dx, y + b * dy);
    mask.addColorStop(0, exiting ? '#0000' : '#000');
    mask.addColorStop(1, exiting ? '#000' : '#0000');
    if (exiting || curve.front < 1) {
        g.fillStyle = mask;
        g.fillRect(left, top, width, height);
    }
    g.restore();
    world.drawImage(maskedArc, left, top, width, height);
}
let strong = false;
let kind = 0;
let metal = false;
let reach = 0;
let gate = 1;
let impactAge;
let release;
let after;
let et;
let hold = 15;
let scene = { contact: 114, stop: 8 };
const attack = { infused: false };
let caster;
const forms = { slash: 0, strike: 1, pierce: 2 };
const pose = () => caster;
attack.pose = () => ({ ...caster, x: caster.x - 60 });
const plainPose = (i) => ({ x: i ? 920 : 280, y: 443, ang: 0, up: 0, h: 322 });
const metals = [[42, 25, 9], [168, 102, 30], [232, 168, 66], [255, 216, 133], [255, 251, 234]];
const metalInk = new Map();

// 遠隔の物理は、魔法の形を白金色に置き換えた絵。
function tone(color) {
    if (!metal) return color;
    if (!metalInk.has(color)) {
        const [r, g, b] = [1, 3, 5].map((i2) => parseInt(color.slice(i2, i2 + 2), 16));
        const light = (0.3 * r + 0.59 * g + 0.11 * b) / 255 * 4;
        const i = Math.min(3, Math.floor(light));
        metalInk.set(color, '#' + metals[i].map((v, j) => Math.round(mix(v, metals[i + 1][j], light - i)).toString(16).padStart(2, '0')).join('') + color.slice(7));
    }
    return metalInk.get(color);
}

// 接近は15コマ。人物側の時計だけ1.5倍で進む。
function clock(age, stop, heavy) {
    strong = heavy;
    impactAge = age / 60;
    release = (age - stop) / 60;
    after = Math.max(0, release);
    et = 2.4 + Math.min(0, age) * 0.025 + after;
    hold = heavy ? 24 : 15;
}

/** 近接・物理の通常の斬撃。固定した軌道の接点を、当たる所 (x, y) へ合わせる。age は命中を0とするコマ。 */
export function drawSlash(context, age, { x, y, dir, rotation, flip = 1, size = 1 }) {
    if (age <= -11 || age >= 33) return;
    c = context;
    clock(age, 8, false);
    release = Math.max(0, release);
    const curve = descendingCut();
    const hit = edgeContact(curve);
    const exit = sat((age - 21.15) / 11);
    const vanish = 0.66 * exit + 0.34 * ease(exit);
    c.save();
    c.translate(x, y);
    c.scale(dir * size, flip * size);
    c.rotate(rotation);
    c.translate(-hit.x, -hit.y);
    fade(ease((age + 11) / 2) * (1 - ease((vanish - 0.79) / 0.21)), () => fixedStroke(curve, vanish));
    if (age >= 0 && age < 18) fade(0.5 + 0.5 * extr(age / 2), () => contactLight(curve, 18, true));
    c.restore();
}

/** ほかの攻撃。aim は lens.js の aimAt の結果。from・to は画面の人物で、絵の元の座標（標的 920, 443）へ写して使う。 */
export function drawAttack(context, age, { aim, from, to, look, heavy, flight, stop, flip = 1 }) {
    if (age < -66 || age > 66) return;
    c = context;
    kind = forms[look.form];
    metal = look.ranged && !look.magic;
    attack.infused = look.magic && !look.ranged;
    scene = { contact: 99 + (flight || 15), stop };
    clock(age, stop, heavy);
    reach = aim.reach;
    gate = ease(((from.home[0] - 600) * aim.dir + 142 * aim.size + 520) / 90);
    const place = (a) => ({
        x: 880 + (a.x - aim.x) * aim.dir / aim.size,
        y: 287 + (a.y - aim.y) / aim.size,
        h: a.h / aim.size,
        ang: (a.angle || 0) * aim.dir,
        up: 0
    });
    caster = place(from);
    const target = place(to);
    c.save();
    c.translate(aim.x, aim.y);
    c.scale(aim.dir * aim.size, aim.size);
    c.rotate(aim.angle);
    if (flip < 0) c.scale(1, -1);
    c.translate(-880, -287);
    if (look.ranged) drawMagic(age, true, target);
    else if (attack.infused) {
        fade(0.5, () => enchantAura(caster, age));
        drawEnchantment(age, true, target);
    } else if (kind === 0) drawPowerSlash(age, true, target);
    else if (kind === 1) (heavy ? drawPowerStrike : drawImpact)(age, true, target);
    else (heavy ? drawPowerPierce : drawPierce)(age, true, target);
    c.restore();
}

/** マッチ進行でぶつける弾。(x,y) から (X,Y) へ、age 0 で届く。 */
export function drawBolt(context, age, x, y, X, Y, magic, size = 1) {
    if (age <= -18 || age >= 12) return;
    c = context;
    metal = !magic;
    const u = sat((age + 18) / 18), travel = 0.55 * u + 0.45 * u * u;
    const angle = Math.atan2(Y - y, X - x);
    const tail = 64 + 90 * u;
    c.save();
    c.translate(mix(x, X, travel), mix(y, Y, travel));
    c.rotate(angle);
    c.scale(size, size);
    fade(ease((age + 18) / 6) * (1 - ease(age / 11)), () => {
        c.globalCompositeOperation = 'lighter';
        bloom(0, 0, 74, tone('#8881fbaa'));
        path([[-tail, 0], [-18, -13], [20, 0], [-18, 13]], grad(-tail, 0, 20, 0, tone('#8063ff00'), tone('#947affcc'), tone('#a6dbff')));
        path([[-tail * 0.7, 0], [-10, -5], [17, 0], [-10, 5]], grad(-tail, 0, 17, 0, tone('#ffffff00'), tone('#f5ffff')));
    });
    c.restore();
}

function drawImpact(age, flash) {
    if (age < 0 || age >= 26) return;
    c.save();
    c.translate(835, 302);
    c.globalCompositeOperation = 'lighter';
    const spread = extr(age / 22);
    const energy = 1 - ease((age - 4) / 17);
    const light = '#fff9da';
    const rim = '#ffc35b';
    c.rotate(-0.12);
    for (const lag of [0, 3]) {
        const u = sat((age - lag) / 17);
        if (u <= 0) continue;
        const radius = 30 + 134 * extr(u);
        fade((1 - u) ** 1.6, () => {
            const x = 28 * u;
            oval(x, 0, radius * 0.57, radius, null, '#ffaf3555', 20 * (1 - u));
            oval(x, 0, radius * 0.57, radius, null, lag ? rim : light, 6 * (1 - u));
        });
    }
    seed = 731;
    for (let j = 0; j < 32; j++) {
        const angle = (j + rand() * 0.78) * tau / 32;
        const length = 55 + rand() * 134;
        const reach2 = 17 + length * spread;
        const width = 1.5 + rand() * 5;
        const tail = reach2 - length * (0.2 + 0.55 * energy);
        fade(energy, () => {
            c.save();
            c.rotate(angle);
            path(
                [[tail, 0], [reach2 - 14, -width], [reach2, 0], [reach2 - 18, width * 0.5]],
                grad(tail, 0, reach2, 0, '#ffb12d00', rim, light)
            );
            c.restore();
        });
    }
    if (flash) fade(1 - ease((age - 2) / 11), () => {
        bloom(0, 0, 119, '#ffb339d0');
        bloom(0, 0, 69, light);
        star(0, 0, 98, 0.68, light);
        c.rotate(0.87);
        star(0, 0, 61, 1.2, '#fff3af');
    });
    c.restore();
}

const axis = { x: 841, y: 309, angle: -0.113 };

function drawPierce(age, flash, target) {
    if (age < -4 || age >= 31) return;
    c.save();
    c.translate(axis.x, axis.y);
    c.rotate(axis.angle);
    c.globalCompositeOperation = 'lighter';
    drawPierceTrail(age);
    if (flash && age >= 0) fade(1 - ease((age - 1) / 7), () => {
        bloom(0, 0, 76, '#ffc75cbd');
        star(0, 0, 29, 2.6, '#fff3bb');
        star(0, 0, 64, 0.42, '#fffdf2');
    });
    if (age < 19) drawPierceShards(age);
    c.restore();
}

function torsoOnAxis(target) {
    const dx = target.x - axis.x;
    const dy = target.y - axis.y;
    const x = dx * cos(axis.angle) + dy * sin(axis.angle);
    const y = dy * cos(axis.angle) - dx * sin(axis.angle);
    const center = x + y * Math.tan(target.ang - axis.angle);
    const width = target.h / 3;
    return { center, width };
}

function coverBody(target, ratio) {
    const { center, width } = torsoOnAxis(target);
    const hole = new Path2D();
    hole.ellipse(center, 0, width * ratio / 2, 55, 0, 0, tau);
    return hole;
}

function drawPierceTrail(age) {
    const progress = sat((age - 6) / 25);
    const flow = 68 * (2 * progress - progress * progress);
    const head = (age < 0 ? age * 64 : 353 * extr(age / 6)) + flow;
    const start = mix(-280, 191, ease((age - 9) / 16)) + flow;
    const length = head - start;
    if (length <= 0) return;
    const thin = ease(progress / 0.75);
    const w = Math.min(1, length / 320) * (1 - 0.63 * thin);
    const ridge = head - Math.min(85, length * 0.38);
    const opacity = (1 - progress) * (1 - ease((progress - 0.55) / 0.45));
    fade(ease((age + 4) / 3) * opacity, () => {
        const blade = (size, color) => {
            const y = size * w;
            path([[start, 0], [ridge, -y], [head, 0], [ridge, y]], color);
        };
        blade(39, grad(start, 0, head, 0, '#ffc24000', '#ffb02043', '#ffba3610'));
        blade(14, grad(start, 0, head, 0, '#ffad2600', '#e18c24af', '#ffbf46'));
        blade(5, '#fffde3');
        for (const side of [-1, 1]) {
            for (const layer of [0, 1]) {
                const y = side * w * (19 + 15 * layer);
                const x = start + length * (0.11 + 0.19 * layer);
                const tint = grad(x, 0, head, 0, '#ffd66100', '#ffc452b0', '#fff7dd');
                path([[x, y], [ridge, y * 0.31], [head, 0], [ridge, y * 0.45]], tint);
            }
        }
        blade(1.6, '#ffffff');
        path([
            [head - 117 * w, 0],
            [head - 53 * w, -9 * w],
            [head, 0],
            [head - 53 * w, 9 * w]
        ], '#fff5ce');
    });
}

function drawPierceShards(age) {
    if (age >= 2) {
        seed = 277;
        for (let j = 0; j < 23; j++) {
            const travel = sat((age - 2 - 2 * rand()) / (9 + 6 * rand()));
            const x = 145 + extr(travel) * (72 + rand() * 212);
            const y = (rand() - 0.5) * (20 + 246 * extr(travel));
            const size = 1 + rand() * 3;
            fade(ease(travel / 0.13) * (1 - ease(travel)), () => {
                c.translate(x, y);
                c.rotate(Math.atan2(y, x - 116));
                path(
                    [[-size * 11, 0], [0, -size], [size * 3, 0], [0, size]],
                    j % 3 ? '#ffe189' : '#fffef4'
                );
            });
        }
    }
}

function drawPowerSlash(age, flash, target) {
    drawCrescent(age, flash);
    dust(203 + reach, 2.14, -1);
    dust(target.x, 2.89, 1);
    const land = sat((after - 0.49) / 0.25);
    fade(pulse(land) * 0.75, () => {
        oval(target.x, 437, 55 + 113 * extr(land), 9 + 8 * land, null, '#ffda92', 3 * (1 - land));
    });
}

function finishedWidth(u) {
    return 74 * 0.52 * pulse(u) ** 0.9 * ease((1 - u) / 0.115) * ease(u / 0.18);
}
const crescentProfile = Array.from({ length: 161 }, (_, i) => [i / 160, finishedWidth(i / 160)]);

function revealCrescent(start, end) {
    const visible = [[start, 0]];
    for (const [u, width] of crescentProfile) {
        if (u <= start || u >= end) continue;
        const limit = 205 * Math.min(end - u, u - start);
        const ratio = Math.min(1, limit / (2 * width));
        visible.push([u, width * ratio * (2 - ratio)]);
    }
    visible.push([end, 0]);
    return visible;
}

function drawCrescent(age, flash) {
    if (age <= -10) return;
    const elapsed = release * 60;
    const exit = ease((elapsed - 8 - hold * 0.48) / 18);
    if (exit >= 1) return;
    const bite = 0.038 * extr(age / scene.stop);
    const hit = 0.58;
    const advance = ease(sat(elapsed / 8) ** 0.63);
    const front = age < 0 ? hit * ((age + 10) / 10) ** 1.6 : hit + bite + (1 - hit - bite) * advance;
    const angle = (u) => 0.79 + (u - hit) * 1.99;
    const radius = 304;
    const cx = 910 - radius * sin(0.79);
    const cy = 269 + radius * cos(0.79);
    const point = (u, inset) => [cx + (radius - inset) * sin(angle(u)), cy - (radius - inset) * cos(angle(u))];
    const [x, y] = point(hit + bite, 0);
    const force = ease(age / scene.stop) * (1 - ease(elapsed / 6));
    fade(ease((age + 10) / 3) * (1 - exit ** 2), () => {
        const nodes = revealCrescent(exit, front);
        const band = (outer, inner, color) => {
            const left = [], right = [];
            for (const [u, width] of nodes) {
                left.push(point(u, outer * width));
                right.push(point(u, inner * width));
            }
            path(left.concat(right.reverse()), color);
        };
        band(-0.21, 1.14, '#ffbc3825');
        band(-0.07, 1, grad(540, 180, 985, 420, '#ffb03025', '#ed8a26b8', '#ffcd6266'));
        band(0, 0.73, grad(585, 200, 950, 373, '#ffc74866', '#ffed99', '#ffa72890'));
        band(0, 0.29, '#ffe394');
        band(0, 0.12, '#fffef5');
        band(0.93, 0.96, '#ffd875');
    });
    if (age < 0) return;
    if (flash) {
        const burst = pulse((elapsed + 1) / 10);
        fade(0.54 * (1 - ease(age / 7)) + force + burst, () => {
            c.translate(x, y);
            c.rotate(angle(hit + bite));
            bloom(0, 0, 88 - 44 * force + 42 * burst, '#ffb62cb8');
            bloom(0, 0, 44, '#fff5ab');
            star(0, 0, 67 + 61 * burst - 32 * force, 0.42, '#fffef0');
        });
    }
    if (age < scene.stop) {
        fade(pulse(age / scene.stop), () => {
            for (let j = 0; j < 11; j++) {
                const a = j * 2.4;
                const r = (85 + 23 * sin(j)) * (1 - force);
                kite(x + r * cos(a), y + r * sin(a), 3.2, cream);
            }
        });
    }
    if (elapsed >= 0) cutSparks({ x, y, angle: angle(hit + bite) }, elapsed, 32);
}

function cutSparks(hit, age, count) {
    seed = 541;
    for (let j = 0; j < count; j++) {
        const u = sat((age - rand() * 6) / (20 + rand() * 19));
        const angle = hit.angle + (rand() - 0.5) * 1.9;
        const distance = (75 + rand() * 170) * extr(u);
        const size = 1 + rand() * 4;
        fade(pulse(u) ** 0.7, () => {
            c.translate(hit.x + distance * cos(angle), hit.y + distance * sin(angle) + u * u * 37);
            c.rotate(angle);
            path([[-size * 7, 0], [0, -size], [size * 2, 0], [0, size]], j % 2 ? gold : cream);
        });
    }
}

function drawPowerStrike(age, flash, target) {
    dust(217 + reach, 2.15, -1);
    if (age < 0) return;
    const elapsed = age - scene.stop;
    if (elapsed >= 29) {
        dust(target.x, 2.89, 1);
        const landing = sat((after - 0.49) / 0.25);
        fade(0.8 * pulse(landing), () => {
            oval(target.x, 438, 53 + 126 * extr(landing), 10 + 10 * landing, null, gold, 4 * (1 - landing));
        });
    }
    if (elapsed >= 30) return;
    c.save();
    c.translate(830, 307);
    c.rotate(-0.12);
    c.globalCompositeOperation = 'lighter';
    if (elapsed < 0) compressImpact(age / scene.stop, flash);
    else releaseImpact(elapsed, flash);
    c.restore();
}

function compressImpact(u, flash) {
    const squeeze = ease(u);
    const radius = 101 - 80 * squeeze;
    fade(extr(u * 5), () => {
        oval(0, 0, radius * 0.61, radius, null, '#ffc35377', 7 - 4 * squeeze);
        oval(0, 0, radius * 0.61, radius, null, '#fff3be', 1.6);
        seed = 135;
        for (let j = 0; j < 22; j++) {
            const angle = (j + rand()) * tau / 22;
            const r = 12 + (1 - squeeze) * (65 + rand() * 76);
            const tail = r + 4 + 30 * pulse(u);
            c.save();
            c.rotate(angle);
            path([[r, 0], [r + 6, -2], [tail, 0], [r + 6, 2]], j % 2 ? gold : cream);
            c.restore();
        }
    });
    if (flash) {
        bloom(0, 0, 92 - 48 * squeeze, '#ffad308f');
        bloom(0, 0, 46 - 18 * squeeze, '#fff8d3');
        star(0, 0, 22 + 30 * (1 - extr(u * 4)), 1.4, cream);
    }
}

function releaseImpact(elapsed, flash) {
    for (const lag of [0, 4]) {
        const u = (elapsed - lag) / 21;
        if (u < 0 || u >= 1) continue;
        const r = 21 + (lag ? 162 : 209) * extr(u);
        fade((1 - u) ** 1.45, () => {
            const x = 45 * extr(u);
            const width = r * (lag ? 0.58 : 0.76);
            oval(x, 0, width, r, null, '#ffac303e', lag ? 27 : 15);
            oval(x, 0, width, r, null, '#ffc356af', lag ? 12 : 6);
            oval(x, 0, width, r, null, '#fffadb', lag ? 5 : 2);
        });
    }
    seed = 604;
    for (let j = 0; j < 44; j++) {
        const a = (j + rand()) * tau / 44;
        const u = sat((elapsed - rand() * 3) / (12 + rand() * 15));
        const reach2 = 16 + (95 + rand() * 149) * extr(u);
        const w = 1 + 5 * rand();
        fade(pulse(u) ** 0.72, () => {
            c.translate(46 * extr(u), 49 * u * u);
            c.rotate(a);
            const tail = reach2 - (1 - u) * w * 18;
            path(
                [[tail, 0], [reach2 - w, -w], [reach2 + 9, 0], [reach2 - w, w]],
                grad(tail, 0, reach2, 0, '#ffaf3200', '#ffc465', '#fffce6')
            );
        });
    }
    if (flash) fade(1 - ease(elapsed / 14), () => {
        const size = extr(elapsed / 4);
        bloom(0, 0, 96 + 68 * size, '#ffb23fce');
        bloom(0, 0, 52 + 29 * size, '#fff2c2');
        star(0, 0, 66 + 82 * size, 0.59, '#fffced');
        c.rotate(0.82);
        star(0, 0, 46 + 36 * size, 1.4, '#ffdf9e');
    });
}
const powerCover = 0.3;
const pierceStep = 385;

function powerPiercePose(i, t) {
    const p = plainPose(i, Math.min(t, 1.7));
    const d = t - 2.4;
    if (i) {
        const recoil = extr((d - 0.055) / 0.18) * (1 - ease((d - 0.34) / 0.54));
        p.x += 126 * recoil;
        p.ang = 0.119 * recoil - 0.047 * pulse((d - 0.38) / 0.24);
        p.up = 11 * pulse((d - 0.055) / 0.32);
        p.y += 7 * pulse((d - 0.375) / 0.15) - p.up;
        return p;
    }
    const launch = ease(sat((t - 2.025) / 0.375) ** 2.75);
    const brace = ease((t - 1.7) / 0.255) * (1 - launch);
    const back = sat((d * 60 - 8 - hold) / 28);
    const reach2 = launch * (1 - ease(back));
    p.x += pierceStep * reach2 - 84 * brace + 27 * pulse(d / 0.22);
    p.ang = -0.14 * brace + (0.25 - 0.074 * ease(d / 0.29)) * reach2;
    p.up = 5 * pulse(launch) + 16 * pulse(back);
    p.y += 25 * brace + 12 * reach2 - p.up;
    return p;
}

function drawPowerPierce(age, flash, target) {
    dust(205 + reach, 2.17, -1);
    dust(target.x, 2.775, -1);
    const f = age - scene.stop;
    if (age < -5 || f >= 32) return;
    c.save();
    c.translate(axis.x, axis.y);
    c.rotate(axis.angle);
    c.globalCompositeOperation = 'lighter';
    const pressure = sat(age / scene.stop);
    const advance = sat(f / 6);
    const flow = sat((f - 6) / 26);
    const slide = 69 * (2 * flow - flow ** 2);
    const lead = age < 0 ? (powerPiercePose(0, et).x - (280 + pierceStep)) / cos(axis.angle) : 0;
    const head = age < 0 ? lead : f < 0 ? 60 * extr(pressure) : 60 + 318 * extr(advance) + slide;
    const tail = lead + mix(-225, 197, ease((f - 4) / 10)) + slide;
    const alpha = (1 - flow) * (1 - ease((flow - 0.54) / 0.46));
    fade(ease((age + 5) / 4) * alpha, () => {
        const length = head - tail;
        const size = sat(length / 244) * (1 - 0.72 * ease(flow / 0.77));
        const ridge = head - Math.min(length * 0.34, 83);
        const blade = (width, color) => {
            const y = width * size;
            path([[tail, 0], [ridge, -y], [head, 0], [ridge, y]], color);
        };
        blade(43, grad(tail, 0, head, 0, '#ffae2400', '#ffb63340', '#ffc54314'));
        if (powerCover && age >= 0) {
            const body = coverBody(target, powerCover);
            c.save();
            c.clip(body);
            blade(17, '#ffbc4826');
            c.restore();
            body.rect(-300, -100, 800, 200);
            c.clip(body, 'evenodd');
        }
        blade(15, grad(tail, 0, head, 0, '#ffb71e00', '#fca121cf', '#ffda74'));
        blade(4.8, '#fffce5');
        for (const sign of [-1, 1]) {
            for (const layer of [0, 1]) {
                const y = sign * size * (26 + layer * 22) * (1 - 0.53 * pressure + 0.42 * advance);
                const x = tail + length * (0.08 + layer * 0.21);
                path(
                    [[x, y], [ridge, 0.28 * y], [head, 0], [ridge, 0.4 * y]],
                    grad(x, 0, head, 0, '#ffac2800', '#ffcf59aa', '#fffce9')
                );
            }
        }
    });
    if (age >= 0 && f < 7) {
        const r = 76 - 56 * ease(pressure);
        fade(1 - ease(f / 7), () => {
            oval(0, 0, r * 0.31, r, null, '#ffd981c9', 2.7);
            if (flash) {
                bloom(0, 0, 88 - pressure * 43, '#ffbc3bc0');
                star(0, 0, 34 + 24 * pulse(age / 6), 1.34, cream);
            }
        });
    }
    if (f >= 1 && f < 22) {
        const { center, width } = torsoOnAxis(target);
        const exit = center + width * 0.53;
        drawExitCone(f - 1, flash, exit, head - exit);
    }
    c.restore();
}

function drawExitCone(age, flash, exit, length) {
    if (length <= 0) return;
    const spread = extr(age / 12);
    const radius = 13 + 91 * spread;
    fade(1 - ease((age - 3) / 16), () => {
        c.translate(exit, 0);
        for (const sign of [-1, 1]) {
            const height = sign * radius;
            const tip = Math.min(length, 202 * extr(age / 5));
            c.beginPath();
            c.moveTo(tip, 0);
            c.quadraticCurveTo(43, height * 0.24, -32 * spread, height);
            c.quadraticCurveTo(-8, height * 0.21, tip, 0);
            c.fillStyle = grad(0, height, 0, 0, '#fffadbce', '#ffcf5985', '#ffac3100');
            c.fill();
        }
        oval(0, 0, radius * 0.28, radius, null, '#ffdc8e', 3);
        if (flash) fade(1 - ease((age - 2) / 9), () => {
            bloom(0, 0, 82, '#ffb43396');
            star(0, 0, 26, 2.28, '#ffe8a6');
            star(0, 0, Math.min(57, length), 0.35, '#fffef2');
        });
    });
    c.save();
    c.translate(exit - 145, 0);
    drawPierceShards(age + 1);
    c.restore();
}
const mana = '#a6dbff';
const pearl = '#f5ffff';
const iris = '#947aff';

function spellGate(launchAge) {
    const charge = ease((launchAge + 24) / 9);
    fade(charge * (1 - ease((launchAge - 3) / 22)), () => {
        c.translate(reach + (strong ? 449 : 422), 289);
        bloom(0, 0, 126, tone('#796bfa77'));
        c.scale(0.66, 1);
        const r = 48 + 49 * charge + 18 * extr(launchAge / 13);
        oval(0, 0, r, r, tone('#25185765'), tone(pearl), 3);
        oval(0, 0, r * 0.54, r * 0.54, null, tone(mana), 2);
        c.save();
        c.rotate((15 - launchAge) * 0.035);
        for (let i = 0; i < 24; i++) {
            c.rotate(PI / 12);
            line(r - 14, 0, r - 9, 0, tone(pearl), 2);
        }
        c.restore();
        oval(0, 0, r - 6, r - 6, null, tone('#ddd9ffb0'), 1);
        c.rotate((launchAge - 15) * 0.032);
        const points = Array.from({ length: 8 }, (_, i) => [r * cos(i * PI / 4), r * sin(i * PI / 4)]);
        for (const offset of [0, 1]) path(points.filter((_, i) => i % 2 === offset), null, tone('#e1deffed'), 2.2);
        for (let i = 0; i < 8; i++) {
            c.rotate(PI / 4);
            path([[r - 6, 0], [r, -4], [r + 11, 0], [r, 4]], tone(pearl));
        }
    });
}

function crescent(age) {
    c.rotate(-0.47);
    c.shadowColor = tone(iris);
    c.shadowBlur = 17;
    c.beginPath();
    c.moveTo(-74, -125);
    c.bezierCurveTo(42, -74, 42, 74, -74, 125);
    c.bezierCurveTo(-8, 48, -8, -48, -74, -125);
    const edge = 213 - 350 * ease((age - 2) / 10);
    c.fillStyle = grad(0, edge - 340, 0, edge, tone(iris), tone(mana), tone(pearl), tone('#f5ffff00'));
    c.fill();
    c.strokeStyle = grad(0, edge - 80, 0, edge, tone(pearl), tone('#f5ffff00'));
    c.lineWidth = 2;
    c.lineJoin = 'round';
    c.stroke();
}

function hammerGem() {
    path(
        [[-142, -8], [-126, -14], [-26, -11], [-26, 11], [-126, 14], [-142, 8]],
        grad(0, -12, 0, 12, tone(pearl), tone(iris), tone('#403079')),
        tone(mana),
        2
    );
    path([[-145, 0], [-131, -19], [-117, 0], [-131, 19]], tone(mana), tone(pearl), 2);
    path([[-39, -52], [39, -52], [39, 52], [-39, 52]], tone('#58469a'), tone(pearl), 2);
    path([[-34, -39], [0, -24], [0, 24], [-34, 39]], tone('#8273db'));
    path([[34, -39], [0, -24], [0, 24], [34, 39]], tone('#9cbcff'));
    path([[0, -28], [23, 0], [0, 28], [-23, 0]], tone('#50429b'), tone(pearl), 2);
    path([[0, -19], [14, 0], [0, 19], [-14, 0]], tone(pearl));
    for (const sign of [-1, 1]) {
        c.save();
        c.scale(1, sign);
        path(
            [[-39, 37], [39, 37], [54, 49], [54, 64], [-54, 64], [-54, 49]],
            grad(0, 37, 0, 64, tone(iris), tone(mana), tone(pearl)),
            tone(pearl),
            2
        );
        line(-54, 49, 54, 49, tone('#51468d'), 2);
        c.restore();
    }
}

function magicNeedle(x, age, target, origin = 396 + reach, empoweredThrust = false) {
    const length = 65 + 270 * ease((age + 15) / 15) - 137 * ease((age - 4) / 23);
    const tail = Math.max(origin, x - length);
    const gap = target.x - 19;
    c.save();
    c.beginPath();
    c.rect(-600, 0, gap - 15 + 600, 600);
    c.rect(gap + 15, 0, 1200, 600);
    c.clip();
    c.translate(x, 287);
    const burst = empoweredThrust ? ease(age / 5) * (1 - ease((age - 8) / 12)) : 0;
    if (strong) c.scale(1, 1.12 + 1.05 * burst);
    c.shadowColor = tone(iris);
    c.shadowBlur = 12;
    c.scale(Math.min(1, (x - tail) / 92), 1);
    const left = Math.min(-92, tail - x);
    if (strong) {
        const trail = Math.max(left, -246);
        for (const side of [-1, 1]) {
            path(
                [[trail, side * 12], [-86, side * 6], [-49, 0], [-92, side * 10]],
                grad(trail, 0, 0, 0, tone('#d3bcff00'), tone('#fff1ba'), tone(pearl))
            );
        }
        flare(-84, 0, 59, 15, tone('#9872ff96'));
    }
    if (burst > 0) {
        const base = Math.max(left, -171);
        for (const side of [-1, 1]) {
            const edge = side * (10 + 10 * burst);
            path(
                [[base, side * 3], [-111, edge], [0, 0], [-67, side * 8]],
                grad(base, 0, 0, 0, tone('#8063ff00'), tone(iris), tone(mana)),
                tone('#dcfaff'),
                burst
            );
        }
    }
    path([[left, 0], [-67, -12], [0, 0], [-67, 12]], grad(left, 0, 0, 0, tone('#9885ff00'), tone(iris), tone(mana)));
    path([[left, 0], [-67, -5], [0, 0], [-67, 5]], grad(left, 0, 0, 0, tone('#ffffff00'), tone(pearl), tone(pearl)));
    c.restore();
}

function cutFlash(age) {
    fade(1 - ease(age / 10), () => {
        flare(0, 0, 112, 93, tone('#b9afffec'));
        flare(0, 0, 64, 56, tone(pearl));
    });
    fade(1 - ease((age - 18) / 12), () => {
        c.rotate(-0.47);
        const tip = 29 + 138 * ease(age / 12);
        const gap = tip * ease((age - 12) / 18);
        const taper = strong ? ease((age - 7) / 14) : 0;
        const wide = (strong ? 1.32 - 0.62 * taper : 1) * (4 + 3 * ease(age / 6) - 4 * ease((age - 16) / 14));
        for (const sign of [-1, 1]) {
            c.save();
            c.scale(1, sign);
            const mid = gap + (tip - gap) * 0.22;
            c.shadowColor = tone('#9c83ff');
            c.shadowBlur = 14 - 6 * taper;
            path([[0, gap], [-wide * 2, mid], [0, tip], [wide * 2, mid]], tone('#a6dbffac'));
            path([[0, gap], [-wide, mid], [0, tip], [wide, mid]], tone('#ffffff'));
            c.restore();
        }
        fade(1 - ease(age / 9), () => {
            path([[-93, 0], [0, -7], [93, 0], [0, 7]], tone(pearl));
        });
    });
}

function magicImpact(age, flash, x, y) {
    const u = extr(age / 19);
    c.save();
    c.translate(x, y);
    if (flash && kind === 0) cutFlash(strong ? age * 0.84 : age);
    else if (flash) fade(1 - ease(age / 11), () => {
        flare(0, 0, 140, 102, tone('#d0cbffc9'));
        flare(0, 0, 26, 93, tone(pearl));
        flare(0, 0, 142, 14, tone(pearl));
    });
    fade(1 - ease(age / 18), () => {
        if (kind === 1 && !attack.infused) {
            for (const k of [1, 0.71]) oval(0, 10 + 28 * u, k * (22 + 136 * u), 8 + 29 * u, null, tone(mana), 5 * (1 - u) + 1);
        } else if (kind === 2) {
            oval(0, 0, 7 + 16 * u, 16 + 56 * u, null, tone(pearl), 3);
        }
    });
    const broken = kind === 1;
    const scatter = broken ? Math.max(0, age - scene.stop) : age;
    if (!scatter || strong && kind === 2) {
        c.restore();
        return;
    }
    for (let i = 0; i < 18; i++) {
        const t = sat(scatter / (18 + i % 5 * 3));
        const r = (51 + i * 43 % 113) * extr(t);
        const angle = i * 2.4;
        let dx = cos(angle), dy = sin(angle);
        if (kind === 1) dy *= 0.53;
        if (kind === 2) {
            dx = 1.35;
            dy *= 0.32;
        }
        fade(1 - ease(t), () => {
            c.translate(r * dx, r * dy + (kind === 1 ? 91 : 25) * t * t);
            c.rotate(Math.atan2(dy, dx) + t * (kind === 2 ? 0 : 1.4));
            const size = 5 + i % 4 * 3;
            const width = broken ? 4 + i % 6 : 2.6;
            path([[-size, 0], [0, -width], [size, 0], [0, width]], i % 3 ? tone(pearl) : tone(mana));
            if (broken) path([[-size, 0], [0, width], [size, 0]], tone(iris));
        });
    }
    c.restore();
}

function swingHammer(flight, charge, age) {
    const lift = ease(flight / 0.52);
    const swing = sat((flight - 0.52) / 0.48);
    const angle = mix(-0.38, -1.91, lift) + 1.91 * swing ** 3.1;
    const size = charge * (0.46 + (strong ? 0.67 : 0.54) * ease(flight / 0.48));
    const pivotX = mix(reach + (strong ? 435 : 410), strong ? 821 : 828, ease(flight));
    const pivotY = mix(296, 223, ease(flight)) + 21 * pulse(flight / 0.88) - 55 * swing ** 4 * (1 - swing);
    const centerY = strong ? 288 - 43 * ease(flight) - 19 * pulse(flight) - 12 * pulse(swing ** 7) : pivotY + 52 * size * sin(angle);
    c.translate(pivotX + 52 * size * cos(angle), centerY);
    c.rotate(angle);
    c.scale(size, size);
    fade(1 - ease((age - scene.stop) / 20), () => {
        bloom(0, 0, 108, tone('#8881fb99'));
        hammerGem();
        if (strong) hammerInlay();
    });
}

function drawMagic(age, flash, target) {
    const travelFrames = scene.contact - 99;
    const launchAge = age + travelFrames;
    if (launchAge < -24 || age >= (kind === 1 ? scene.stop + 30 : strong ? 36 : 30)) return;
    const charge = ease((launchAge + 9) / 9);
    const flight = sat(launchAge / travelFrames);
    const travel = 0.65 * flight + 0.35 * flight ** 2;
    const x = mix(reach + (strong ? 459 : 432), kind === 2 ? 855 : 880, travel);
    if (strong) fade(metal ? 0 : gate, () => gatherMagic(launchAge));
    fade(metal ? 0 : gate, () => spellGate(launchAge));
    if (strong && age >= 0) magicRelease(age, target);
    if (kind === 1) {
        fade(charge, () => swingHammer(flight, charge, age));
        if (age >= 0) magicImpact(age, flash, 880, strong ? 317 : 287);
        return;
    }
    const drift2 = extr(age / (strong ? 32 : 25));
    const opacity = charge * (1 - ease((age - 4) / (strong ? 32 : 23)));
    fade(opacity, () => {
        if (kind === 2) {
            magicNeedle(x + (strong ? 197 : 238) * extr(age / 9) + 61 * drift2, age, target);
            return;
        }
        const sweep = ease((age - 2) / 8);
        const slide = 12 * sat(age / 2) + 239 * sweep;
        c.translate(x + slide, 300 - 13 * flight - (strong ? 35 : 77) * slide / 251);
        const size = (0.18 + 0.82 * charge) * (0.8 + (strong ? 0.35 : 0.2) * flight);
        c.scale(size, size);
        fade(1 - ease((age - 3) / 10), () => {
            bloom(0, 0, 108, tone('#8881fb99'));
            crescent(age);
        });
    });
    if (age >= 0) magicImpact(age, flash, kind === 2 ? 855 : 880, 287);
}
const glint = '#ffeaac';

function prism(size) {
    path([[0, -size], [size * 0.44, 0], [0, size], [-size * 0.44, 0]], tone(mana), tone(pearl), 1);
    path([[0, -size], [0, size], [-size * 0.44, 0]], tone(glint));
    path([[0, 0], [size * 0.44, 0], [0, size]], tone(iris));
}

function gatherMagic(t) {
    const charge = ease((t + 24) / 10);
    fade(charge * (1 - ease((t - 1) / 20)), () => {
        c.translate(454 + reach, 289);
        const r = 80 + 44 * charge + 14 * extr(t / 14);
        bloom(0, 0, 176, tone('#8b61fc99'));
        c.save();
        c.scale(0.72, 1);
        c.rotate(-t * 0.04);
        oval(0, 0, r, r, null, tone(glint), 2);
        for (let i = 0; i < 8; i++) {
            c.rotate(PI / 4);
            c.beginPath();
            c.arc(0, 0, r - 6, 0.09, PI / 4 - 0.09);
            c.strokeStyle = tone(mana);
            c.lineWidth = 3;
            c.stroke();
            c.save();
            c.translate(0, -r);
            prism(i % 2 ? 10 : 17);
            c.restore();
        }
        c.restore();
        for (let i = 0; i < 22; i++) {
            const u = sat((t + 24 - i % 8) / 18);
            fade(pulse(u), () => {
                const a = i * 2.4 + u * 0.86;
                const dist = 147 * (1 - u * u);
                c.translate(cos(a) * dist * 0.74, sin(a) * dist);
                c.rotate(a + PI / 2);
                prism(5 + i % 6);
            });
        }
        fade(pulse((t + 12) / 20), () => {
            flare(0, 0, 88, 105, tone('#cbc1ffdc'));
            flare(0, 0, 89, 9, tone(pearl));
        });
    });
}

function hammerInlay() {
    for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        path([[30, -35], [39, -35], [39, 35], [30, 35], [35, 0]], tone(glint));
        line(-51, side * 58, 51, side * 58, tone(glint), 4);
        c.restore();
    }
    bloom(0, 0, 31, tone('#fff2bbcc'));
    prism(18);
}

function magicRelease(age, target) {
    const u = extr(age / 26);
    fade(1 - ease((age - 7) / 25), () => {
        if (kind === 0) {
            c.translate(880, 287);
            c.rotate(-0.47);
            for (let i = 0; i < 12; i++) {
                const t = sat((age - i % 4) / 24);
                fade(pulse(t), () => {
                    const side = i % 2 ? 1 : -1;
                    c.translate(side * (53 + i % 5 * 18) * extr(t), (i - 5.5) * 27 * u);
                    c.rotate(side * (0.6 + t * 1.8));
                    prism(9 + i % 6);
                });
            }
        } else if (kind === 1) {
            c.translate(880, 317);
            for (const side of [-1, 1]) {
                for (let i = 0; i < 5; i++) {
                    const t = sat((age - i) / 23);
                    const x = side * (40 + 34 * i) * extr(t);
                    const y = (i % 2 ? -1 : 1) * pulse(t) * (31 + 9 * i);
                    fade(pulse(t), () => {
                        c.translate(x, y);
                        c.rotate(side * (0.32 + t * 0.83));
                        prism(12 + i * 2);
                    });
                }
            }
            oval(0, 32 * u, 210 * u, 44 * u, null, tone(glint), 4 - 3 * u);
        } else {
            const t = sat((age - 3) / 27);
            if (!t) return;
            c.translate(target.x + 43, 287);
            const size = extr(t);
            fade(pulse(t), () => flare(0, 0, 39, 83, tone('#ffdf9799')));
            oval(0, 0, 22 * size, 86 * size, null, tone(glint), 3 - 2 * t);
            for (let i = 0; i < 9; i++) {
                const x = size * (44 + i % 3 * 18);
                const y = (i - 4) * size * 18;
                path([[0, 0], [x * 0.6, y * 0.6 - 3.5], [x, y], [x * 0.6, y * 0.6 + 3.5]], i % 2 ? tone(mana) : tone(glint));
            }
        }
    });
}

function enchantHand(p, age) {
    const reach2 = ease((age + 8) / 8);
    const lift = kind === 0 ? 78 * pulse((age + 19) / 21) : 0;
    return [p.x + 94 + sin(p.ang) * p.h * 0.46 + 28 * reach2, p.y - p.h * 0.46 - lift];
}

function castingSeal(age) {
    fade(ease((age + 39) / 6) * (1 - ease((age + 22) / 7)), () => {
        c.translate(280 + reach, 426);
        for (const side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
                c.save();
                c.translate(side * (115 + i * 23), -36 + i * 13);
                const h = 82 - i * 21;
                const beam = grad(0, -h, 0, 0, '#af9eff00', '#b4b5ff59', '#e0faffc9');
                path([[-7, 0], [-2, -h], [2, -h], [7, 0]], beam);
                c.translate(0, -h * 0.72);
                prism(8 - i);
                c.restore();
            }
        }
        c.scale(1, 0.28);
        if (strong) crystalCrown();
        bloom(0, 0, 215, '#8062ffdb');
        oval(0, 0, 166, 166, '#5545ab48', pearl, 4);
        oval(0, 0, 156, 156, null, mana, 2);
        oval(0, 0, 92, 92, null, pearl, 3);
        for (let i = 0; i < 8; i++) {
            c.rotate(PI / 4);
            line(0, -146, 146, 0, '#d4e4ffed', 3);
            path([[0, -182], [9, -159], [0, -134], [-9, -159]], pearl);
            for (let j = 1; j <= 3; j++) {
                const a = PI * j / 16;
                line(143 * cos(a), 143 * sin(a), 152 * cos(a), 152 * sin(a), mana, 3);
            }
        }
    });
}

function manaSpiral(p, age, front) {
    const [x, y] = enchantHand(p, age);
    if (age <= -39 || age >= -4) return;
    const t = (age + 39) / 35;
    const at = (u) => {
        const a = u * PI * 3.7 - 0.48;
        const gather = ease((u - 0.65) / 0.35);
        const radius = 149 * (1 - gather);
        const chest = p.y - p.h * 0.46;
        const height = mix(p.y - 10, chest, u) - 35 * sin(PI * u) + (y - chest) * ease((u - 0.81) / 0.19);
        return [
            mix(p.x, x, gather) + radius * cos(a),
            height + radius * 0.17 * sin(a),
            sin(a) > 0
        ];
    };
    fade(pulse(t), () => {
        const start = Math.max(0, t - 0.4);
        const end = Math.min(1, t + 0.24);
        c.shadowBlur = 7;
        c.shadowColor = iris;
        for (let i = 0; i < 54; i++) {
            const u = i / 54;
            const [a, b, foreground] = at(mix(start, end, u));
            if (foreground !== front) continue;
            const [d, e] = at(mix(start, end, (i + 1) / 54));
            const w = 6 * sin(PI * u);
            line(a, b, d, e, '#a9afffbb', w + 1);
            line(a, b - 3, d, e - 3, pearl, 0.6 + w * 0.35);
            if (i % 12 === 8) {
                c.save();
                c.translate(a, b);
                prism(7);
                c.restore();
            }
        }
    });
}

function enchantAura(p, age) {
    if (age <= -39 || age >= 15) return;
    castingSeal(age);
    if (strong) drawManaSurge(p, age);
    manaSpiral(p, age, false);
    const charge = ease((age + 39) / 12);
    fade(charge * (1 - ease(age / 15)), () => {
        bloom(p.x, p.y - 130, 178, '#9274ffc9');
        for (let i = 0; i < 17; i++) {
            const u = (age + 39 + 3 * i) % 32 / 32;
            const side = i % 2 ? 1 : -1;
            fade(pulse(u), () => {
                c.translate(p.x + side * (94 + 42 * sin(i * 7 + u * 2)), p.y - 288 * u);
                c.rotate(u * PI);
                prism(5 + i % 5);
            });
        }
    });
}

function chargeFacets(x, y, age) {
    fade(ease((age + 24) / 7) * (1 - ease((age + 4) / 5)), () => {
        const u = ease((age + 19) / 18);
        for (let i = 0; i < 6; i++) {
            const a = i * PI / 3 + u * 1.6;
            c.save();
            if (kind === 1) {
                c.translate(x + (64 - 49 * u) * cos(a), y + (64 - 49 * u) * sin(a));
                c.rotate(a + PI / 2);
            } else {
                c.translate(x - 22 + 16 * i, y + (i % 2 ? 1 : -1) * (39 - 38 * u));
                c.rotate(PI / 2);
            }
            prism(10 - 4 * u);
            c.restore();
        }
    });
}
const enchantFlash = {
    haze: '#988aff3f',
    glow: '#becaff7a',
    streak: '#a6dbff70',
    center: '#eff7ffcf',
    outer: '#a99bff5c',
    rim: '#d4eaffe3',
    star: pearl
};
const enchantArc = { cx: 657, cy: 387, radius: 213, contact: 1.02 };

function enchantRim(angle, inset = 0) {
    const r = enchantArc.radius - inset;
    return [enchantArc.cx + r * sin(angle), enchantArc.cy - r * cos(angle)];
}

function enchantedCut(age, x) {
    if (strong) return empoweredCut(age);
    const pass = extr(age / 10);
    const lead = age < 0 ? mix(0.21, enchantArc.contact, ease((age + 8) / 8)) : enchantArc.contact + 0.72 * pass;
    const tail = 0.19 + 0.16 * ease((age - 8) / 13);
    const span = lead - tail;
    c.save();
    const follow = 1 - ease((age + 6) / 6);
    c.translate((x - 712) * follow, 52 * follow);
    const width = 32 * Math.min(1, span / 1.3) * (1 - 0.75 * ease((age - 6) / 15));
    const outside = [], inside = [];
    for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        outside.push(enchantRim(tail + span * u));
        inside.push(enchantRim(lead - span * u, width * sin(PI * u)));
    }
    c.shadowBlur = 16;
    c.shadowColor = iris;
    c.lineJoin = 'round';
    const blade = outside.concat(inside);
    path(blade, grad(708, 182, 890, 375, iris, mana, pearl), pearl, 2);
    c.restore();
}

function enchantedStrike(x, y, age) {
    const compress = ease((age + 14) / 13);
    fade(1 - ease((age - 4) / 9), () => {
        c.translate(x, y);
        const r = 40 - 15 * compress;
        bloom(0, 0, r * 2.6, '#9784ffdc');
        const corners = Array.from({ length: 6 }, (_, i) => [r * cos(i * PI / 3), r * sin(i * PI / 3)]);
        path(corners, iris, pearl, 2);
        for (let i = 0; i < 6; i++) {
            path([[0, 0], corners[i], corners[(i + 1) % 6]], [mana, pearl, '#7062c9'][i % 3]);
        }
        flare(0, 0, r, r, pearl);
    });
    if (age < 0) return;
    fade(1 - ease((age - 6) / 19), () => {
        c.translate(843, 300);
        const u = extr(age / 23);
        for (const k of [1, 0.7]) oval(33 * u, 0, k * (13 + 64 * u), k * (25 + 107 * u), null, mana, 5 - 4 * u);
        for (let i = 0; i < 10; i++) {
            const a = i * PI / 5;
            const dx = cos(a), dy = sin(a);
            const r = 30 + u * (94 + 24 * (i % 2));
            path([
                [dx * r, dy * r],
                [dx * r * 0.68 - dy * 6, dy * r * 0.68 + dx * 6],
                [dx * r * 0.38, dy * r * 0.38],
                [dx * r * 0.68 + dy * 6, dy * r * 0.68 - dx * 6]
            ], pearl);
        }
    });
}

function drawEnchantment(age, flash, target) {
    if (age < -39 || age >= (strong ? 46 : 32)) return;
    const caster2 = pose(0, et);
    const [x, y] = enchantHand(caster2, age);
    manaSpiral(caster2, age, true);
    if (kind !== 0) chargeFacets(x, y, age);
    else fade(pulse((age + 20) / 14), () => {
        bloom(x, y, 54, '#987effd9');
        for (let i = 0; i < 4; i++) {
            c.save();
            c.translate(x + 9 * i, y - 12 * i);
            c.rotate(0.57);
            prism(8 + i * 2);
            c.restore();
        }
    });
    const release2 = ease((age + 5) / 5);
    const decay = strong ? age - 10 : age;
    if (kind === 0) {
        fade(ease((age + 8) / 4) * (1 - ease((decay - 6) / 16)), () => enchantedCut(age, x));
    } else if (kind === 1) {
        if (strong) crystalBlow(x, y, age, release2);
        else fade(ease((age + 24) / 9), () => enchantedStrike(age < 0 ? x + 56 * release2 : 843, mix(y, 300, release2), age));
    } else {
        fade(ease((age + 16) / 7) * (1 - ease((decay - 6) / 25)), () => {
            const thrust = Math.max(0, age - scene.stop);
            const travel = strong ? 235 * extr(thrust / 11) + 148 * (1 - (1 - sat(thrust / 26)) ** 1.25) : 210 * extr(age / 9) + 64 * extr(age / 28);
            const tip = age < 0 ? x + 35 + 29 * release2 : 873 + travel;
            const tail = x - 17 + (strong ? 206 * ease(thrust / 21) : 0);
            c.translate(0, (y - 287) * (1 - release2));
            magicNeedle(tip, strong && age >= 0 ? thrust : age, target, tail, strong);
        });
    }
    if (age < 0) return;
    if (strong) releaseEnchantment(age, target);
    if (kind === 0) {
        const duration = strong ? 30 : 22;
        if (flash && age < duration) {
            const angle = enchantArc.contact;
            const [x2, y2] = enchantRim(angle);
            edgeLight({ x: x2, y: y2, angle }, duration, true, enchantFlash);
        }
        return;
    }
    magicImpact(age, flash, kind === 1 ? 843 : 866, kind === 1 ? 300 : 287);
    if (kind === 2 && !strong) {
        fade(pulse((age - 3) / 24), () => {
            const u = extr((age - 3) / 23);
            for (let i = -2; i <= 2; i++) {
                c.save();
                c.translate(target.x + 42 + 75 * u, 287 + i * 27 * u);
                c.rotate(PI / 2 + i * 0.26);
                prism(13 - 5 * u);
                c.restore();
            }
        });
    }
}

function crystalCrown() {
    c.save();
    oval(0, 0, 212, 212, null, mana, 3);
    oval(0, 0, 198, 198, null, '#c7adffab', 2);
    for (let i = 0; i < 12; i++) {
        c.rotate(PI / 6);
        path([[-31, -189], [0, -228], [31, -189], [0, -171]], '#a288ff66', pearl, 2);
        path([[0, -228], [11, -192], [0, -171], [-11, -192]], mana);
    }
    c.restore();
}

function drawManaSurge(p, age) {
    for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
            const t = sat((age + 39 - i * 2) / 26);
            fade(pulse(t), () => {
                const r = 116 + i * 20;
                const converge = ease((t - 0.45) / 0.55);
                c.translate(
                    mix(280 + side * r + reach, p.x + side * 76, converge),
                    416 - (176 + 31 * (i % 3)) * extr(t) + 55 * converge
                );
                c.rotate(side * (0.15 + t * 0.53));
                const size = 19 + 13 * pulse(t);
                path([[-4, 0], [0, 138], [5, 0]], grad(0, 0, 0, 138, mana, '#907aff00'));
                bloom(0, 0, 39, '#a095ffba');
                prism(size);
            });
        }
    }
    fade(pulse((age + 16) / 21), () => {
        const prev = attack.pose(0, et - 0.15);
        for (let i = 0; i < 4; i++) {
            const y = p.y - 65 - 49 * i;
            const x = prev.x - 93 - 33 * (i % 2);
            path(
                [[x, y + 22], [p.x, y - 10], [p.x, y + 10]],
                grad(x, y, p.x, y, '#997aff00', '#b9bcff99', pearl)
            );
        }
    });
}

function crystalBlow(x, y, age, release2) {
    fade(ease((age + 24) / 8) * (1 - ease((age - 13) / 9)), () => {
        c.translate(age < 0 ? x + 56 * release2 : 843, mix(y, 300, release2));
        const lock = ease((age + 18) / 18);
        bloom(0, 0, 90, '#a491ffda');
        for (let i = 0; i < 6; i++) {
            c.rotate(PI / 3);
            const r = 59 - 18 * lock;
            path(
                [[0, -r], [19, -r + 12], [0, -12], [-19, -r + 12]],
                i % 2 ? '#7463e4' : mana,
                pearl,
                1.8
            );
            path([[0, -r], [0, -12], [-19, -r + 12]], '#eeffff87');
        }
        flare(0, 0, 28, 28, pearl);
    });
    if (age < 0) return;
    fade(1 - ease((age - 16) / 21), () => {
        const surge = extr((age - 12) / 24);
        const r = 33 + 24 * extr(age / 10);
        c.translate(843 + 61 * surge, 300);
        flare(0, 0, 44 + 91 * surge, 36, '#9d86ffd9');
        for (let i = 0; i < 12; i++) {
            const scatter = extr((age - 12 - i * 7 % 5) / 19);
            const a = i * PI / 6 + 0.19 * sin(i * 4) * scatter;
            const distance = r * (i % 2 ? 0.79 : 1) + (54 + i * 23 % 52) * scatter;
            c.save();
            c.translate(cos(a) * distance * 0.89, sin(a) * distance * 0.78 + 18 * scatter ** 3);
            c.rotate(a + 0.74 * sin(i * 5) * scatter);
            const w = 12 - 5 * scatter;
            const length = 8 + (7 + i * 13 % 16) * scatter;
            path([[length, 0], [0, -w], [-length, 0], [0, w]], mana, pearl, 1);
            path([[length, 0], [0, w], [-length, 0]], iris);
            c.restore();
        }
    });
}

function empoweredCut(age) {
    const start = -0.21;
    const span = enchantArc.contact + 0.94 - start;
    const hit = (enchantArc.contact - start) / span;
    const elapsed = Math.max(0, age - scene.stop);
    const front = age < 0 ? hit * sat((age + 8) / 8) ** 1.6 : mix(hit, 1, ease(elapsed / 8));
    const exit = ease((elapsed - 9) / 10);
    if (front <= exit) return;
    const outside = [], inside = [];
    for (const [u, width] of revealCrescent(exit, front)) {
        const angle = start + u * span;
        outside.push(enchantRim(angle));
        inside.push(enchantRim(angle, width * 1.66));
    }
    c.save();
    c.shadowBlur = 16;
    c.shadowColor = iris;
    c.lineJoin = 'round';
    polishedEdge(outside.concat(inside.reverse()), 64, age);
    c.restore();
}

function polishedEdge(blade, width, age) {
    const { cx, cy, radius } = enchantArc;
    const steel = c.createRadialGradient(cx, cy, radius - width, cx, cy, radius);
    steel.addColorStop(0, '#6344c7');
    steel.addColorStop(0.36, iris);
    steel.addColorStop(0.68, mana);
    steel.addColorStop(0.87, pearl);
    steel.addColorStop(1, '#ffffff');
    path(blade, steel, pearl, 2);
    const [x, y] = enchantRim(-0.15 + 2.2 * ease((age + 5) / 28), width * 0.45);
    const sheen = c.createRadialGradient(x, y, 0, x, y, 94);
    sheen.addColorStop(0, '#ffffff');
    sheen.addColorStop(0.35, '#f5ffffda');
    sheen.addColorStop(1, '#c6edff00');
    c.shadowBlur = 0;
    path(blade, sheen);
}

function releaseEnchantment(age, target) {
    if (kind === 0) {
        const [x, y] = enchantRim(enchantArc.contact);
        fade(pulse((age - scene.stop) / 25), () => {
            c.translate(x, y);
            c.rotate(enchantArc.contact);
            const spread = extr((age - scene.stop) / 26);
            for (let i = 0; i < 14; i++) {
                c.save();
                c.translate((i - 6.5) * 21 * spread, (i % 2 ? -1 : 1) * (34 + 15 * (i % 4)) * spread);
                c.rotate(i * 2.4 + spread);
                prism(5 + i % 7);
                c.restore();
            }
        });
    } else if (kind === 2) {
        const t = sat((age - scene.stop - 1) / 28);
        fade(pulse(t), () => {
            c.translate(target.x + 45, 287);
            const reach2 = extr(t);
            oval(0, 0, 17 * reach2, 81 * reach2, null, mana, 2);
            flare(0, 0, 22, 95, '#cab6ffbe');
            for (let i = -4; i <= 4; i++) {
                c.save();
                const length = (65 + 20 * cos(i * 4)) * reach2;
                c.translate(length, i * 24 * reach2);
                c.rotate(PI / 2 + i * 0.21);
                prism(16 - 9 * t);
                c.restore();
            }
        });
    }
}
