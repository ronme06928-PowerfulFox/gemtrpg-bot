/**
 * 盤面の背景。遠景・遠近法の床・陣営の灯り・接地影を1枚の絵にまとめ、その上に塵を漂わせる。
 * 遠景のぼかしは絵を作る時に1度だけ掛ける。CSSで掛けると、GPUのない環境で拡大のたびに計算し直して重くなる。
 */

import { parts } from './formation.js';

const MOTES = 46, INTERVAL = 33;
const GROUND = '#0e1219';
const RUIN = '/static/images/backgrounds/暗い遺跡洞窟.webp';

function seeded(seed) {
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function sized(canvas, width, height, density = devicePixelRatio || 1) {
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    const g = canvas.getContext('2d');
    g.setTransform(density, 0, 0, density, 0, 0);
    return g;
}

const feetOf = places => places.map(place => { const { y, h } = parts(place).portrait; return y + h; });

function horizonOf(places, height) {
    if (!places.length) return Math.round(height * .45);
    const feet = feetOf(places), top = Math.min(...feet), bottom = Math.max(...feet);
    return Math.round(Math.max(height * .2, Math.min(height * .6, top - 50 - (bottom - top) * .3)));
}

// 遠景は水平線のあたりで床に溶ける。
function paintFar(g, picture, width, height, horizon) {
    g.fillStyle = GROUND;
    g.fillRect(0, 0, width, height);
    if (picture.naturalWidth) {
        const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight) * 1.04;
        const w = picture.naturalWidth * scale, h = picture.naturalHeight * scale;
        g.filter = 'blur(1.6px) brightness(.6) saturate(.8)';
        g.drawImage(picture, (width - w) / 2, (height - h) * .3, w, h);
        g.filter = 'none';
    }
    const fade = g.createLinearGradient(0, horizon - 10, 0, horizon + 70);
    fade.addColorStop(0, `${GROUND}00`);
    fade.addColorStop(1, GROUND);
    g.fillStyle = fade;
    g.fillRect(0, horizon - 10, width, height);
}

// side は、画面の左右の外まで描き足す幅。
function paintGround(g, width, height, horizon, side = 0) {
    const deep = height - horizon, ground = g.createLinearGradient(0, horizon, 0, height);
    for (const [at, color] of [[0, 'rgba(34,45,60,0)'], [.14, 'rgba(30,39,52,.9)'], [.5, 'rgba(24,31,42,.97)'], [1, 'rgba(14,18,25,1)']]) {
        ground.addColorStop(at, color);
    }
    g.fillStyle = ground;
    g.fillRect(-side, horizon, width + 2 * side, deep);
    // 中央の消失点へ集まる目地と、手前ほど間隔の広がる横の目地。
    const vx = width / 2, vy = horizon - deep * 1.1, joint = g.createLinearGradient(0, horizon, 0, height);
    joint.addColorStop(0, 'rgba(160,185,210,0)');
    joint.addColorStop(.35, 'rgba(160,185,210,.07)');
    joint.addColorStop(1, 'rgba(160,185,210,.15)');
    g.strokeStyle = joint;
    g.beginPath();
    for (let i = -22; i <= 22; i++) {
        const bx = vx + i * width / 10;
        g.moveTo(vx + (bx - vx) * (horizon - vy) / (height - vy), horizon);
        g.lineTo(bx, height);
    }
    for (let k = 1; k <= 14; k++) {
        const y = horizon + deep * (k / 14) ** 1.9;
        g.moveTo(-side, y);
        g.lineTo(width + side, y);
    }
    g.stroke();
    // 石の粒。毎回同じ並びにする。
    const random = seeded(73);
    for (let i = 0; i < 900; i++) {
        const t = random();
        g.fillStyle = `rgba(${random() < .5 ? '200,215,230' : '0,0,0'},${.03 + t * .06})`;
        g.fillRect(random() * (width + 2 * side) - side, horizon + deep * t ** 1.4, 1 + t * 2.5, 1 + t * 1.5);
    }
}

function paintLights(g, places, width, height, horizon, side = 0) {
    g.globalCompositeOperation = 'lighter';
    for (const [team, color] of [['ally', '90,175,210'], ['enemy', '225,125,85']]) {
        const own = places.filter(place => place.side === team).map(place => parts(place).portrait);
        if (!own.length) continue;
        const cx = own.reduce((sum, r) => sum + r.x + r.w / 2, 0) / own.length;
        const cy = own.reduce((sum, r) => sum + r.y + r.h, 0) / own.length;
        const light = g.createRadialGradient(cx, cy, 10, cx, cy, width * .3);
        light.addColorStop(0, `rgba(${color},.2)`);
        light.addColorStop(1, `rgba(${color},0)`);
        g.fillStyle = light;
        g.fillRect(-side, horizon, width + 2 * side, height - horizon);
    }
    g.globalCompositeOperation = 'source-over';
}

// 両陣営を囲む円陣。
function paintCircle(g, places, width, horizon) {
    const feet = feetOf(places), cx = width / 2, cy = (Math.min(...feet) + Math.max(...feet)) / 2 + 14;
    const ry = Math.max(40, (Math.max(...feet) - horizon) * .62);
    const ring = (scale, alpha) => {
        g.strokeStyle = `rgba(246,215,149,${alpha})`;
        g.beginPath();
        g.ellipse(cx, cy, width * .47 * scale, ry * scale, 0, 0, Math.PI * 2);
        g.stroke();
    };
    g.lineWidth = 2;
    ring(1, .13);
    g.setLineDash([3, 9]);
    ring(.9, .1);
    g.setLineDash([]);
    g.fillStyle = 'rgba(246,215,149,.16)';
    for (let i = 0; i < 12; i++) {
        const x = cx + Math.cos(i * Math.PI / 6) * width * .45, y = cy + Math.sin(i * Math.PI / 6) * ry * .95;
        g.beginPath();
        g.moveTo(x, y - 5);
        g.lineTo(x + 4, y);
        g.lineTo(x, y + 5);
        g.lineTo(x - 4, y);
        g.fill();
    }
}

function paintFog(g, width, height, horizon, side = 0) {
    const deep = height - horizon, fog = g.createLinearGradient(0, horizon - 10, 0, horizon + deep * .3);
    fog.addColorStop(0, 'rgba(110,140,165,0)');
    fog.addColorStop(.3, 'rgba(110,140,165,.12)');
    fog.addColorStop(1, 'rgba(110,140,165,0)');
    g.fillStyle = fog;
    g.fillRect(-side, horizon - 10, width + 2 * side, deep * .3 + 10);
}

// 接地影。奥の人物ほど薄い。
function paintShadows(g, places) {
    for (const place of places) {
        const r = parts(place).portrait, x = r.x + r.w / 2, y = r.y + r.h - 2;
        const shadow = g.createRadialGradient(0, 0, 2, 0, 0, r.h * .36);
        shadow.addColorStop(0, `rgba(0,0,0,${place.row ? .45 : .6})`);
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        g.save();
        g.translate(x, y);
        g.scale(1, .2);
        g.fillStyle = shadow;
        g.fillRect(-r.h * .4, -r.h * .4, r.h * .8, r.h * .8);
        g.restore();
    }
}

const still = () => window.Fx?.getLevel() === 'light';

function drift(canvas) {
    const random = seeded(19);
    const dots = Array.from({ length: MOTES }, () => (
        { x: random(), y: random(), r: .6 + random() * 1.7, v: .00012 + random() * .00035, phase: random() * 6.3 }));
    let last = 0, g, width = 0, height = 0;
    const tick = time => {
        if (!canvas.isConnected) return;
        requestAnimationFrame(tick);
        canvas.hidden = still();
        if (time - last < INTERVAL || !canvas.clientWidth) return;
        last = time;
        if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
            ({ clientWidth: width, clientHeight: height } = canvas);
            g = sized(canvas, width, height);
        }
        g.clearRect(0, 0, width, height);
        for (const dot of dots) {
            dot.y -= dot.v * INTERVAL;
            if (dot.y < -.02) dot.y = 1.02;
            g.fillStyle = `rgba(255,222,165,${.18 + .22 * Math.sin(time / 800 + dot.phase)})`;
            g.beginPath();
            g.arc((dot.x + Math.sin(time / 2400 + dot.phase) * .012) * width, dot.y * height, dot.r, 0, Math.PI * 2);
            g.fill();
        }
    };
    requestAnimationFrame(tick);
}

/** 塵を漂わせ、GMが背景の絵を選べるようにする。 */
export function bindBackdrop() {
    drift(document.getElementById('map-motes'));
    document.getElementById('battle-bg-settings-btn').onclick = () => window.openImagePicker(({ url }) => window.socket.emit(
        'request_update_battle_background', { room: currentRoomName, imageUrl: url, scale: 1, offsetX: 0, offsetY: 0 }), 'background');
}

let picture = null, painted = '';

function paint({ width, height, places }) {
    const floor = document.getElementById('map-floor');
    const horizon = horizonOf(places, height), g = sized(floor, width, height);
    paintFar(g, picture, width, height, horizon);
    paintGround(g, width, height, horizon);
    paintLights(g, places, width, height, horizon);
    if (places.length) paintCircle(g, places, width, horizon);
    paintFog(g, width, height, horizon);
    paintShadows(g, places);
}

/** 対決の間の背景。寄っても引いても端が見えないよう、遠景と広い床を別々の絵にする。 */
export function drawScenery(far, floor, { width, height, places }) {
    const horizon = horizonOf(places, height), side = Math.ceil(width * .55), span = width + 2 * side;
    paintFar(sized(far, width, height), picture, width, height, horizon);
    // 寄った時に粗く見えない細かさ。大きな画面では、描く量に上限を付ける。
    const g = sized(floor, span, height, Math.min(2 * (devicePixelRatio || 1), 6144 / span, Math.sqrt(6e6 / (span * height))));
    g.translate(side, 0);
    paintGround(g, width, height, horizon, side);
    paintLights(g, places, width, height, horizon, side);
    paintCircle(g, places, width, horizon);
    paintFog(g, width, height, horizon, side);
    // 遠景と別々に動くので、床の奥の端を溶かす。
    const deep = height - horizon, fade = g.createLinearGradient(0, horizon, 0, horizon + deep * .2);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(1, '#000');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = fade;
    g.fillRect(-side, 0, span, height);
    // 画面の左上を中心に拡大する。
    Object.assign(floor.style, { left: `${-side}px`, width: `${span}px`, transformOrigin: `${side}px 0` });
}

/** 背景を今の並びに合わせる。大きさも並びも絵も同じなら描き直さない。 */
export function drawBackdrop({ width, height, places, image }) {
    document.getElementById('battle-bg-settings-btn').hidden = window.currentUserAttribute !== 'GM';
    const viewport = document.getElementById('map-viewport'), floor = document.getElementById('map-floor');
    if (!width || !height || !floor) return;
    // 手前の柱は遺跡の時だけ。端の駒に重なる並びでは出さない。
    const near = width * .035;
    viewport.classList.toggle('has-pillars', !image && places.every(({ x, w }) => x > near && x + w < width - near));

    const src = image || RUIN, key = JSON.stringify([width, height, places, src]);
    if (key === painted && floor.dataset.painted) return;
    painted = key;
    floor.dataset.painted = 'true';
    if (picture?.dataset.src !== src) {
        if (picture) picture.onload = null;
        picture = new Image();
        picture.dataset.src = src;
        picture.src = src;
    }
    picture.onload = () => paint({ width, height, places });
    paint({ width, height, places });
}
