// 判定の舞台。目盛りとダイスを、経過時間だけから描く。通信とルームの状態は知らない（E02「探索の判定」）。
window.CheckStage = (() => {
    const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
    const mix = (a, b, k) => a + (b - a) * k;
    const span = (t, a, b) => clamp((t - a) / (b - a));
    const out = k => 1 - (1 - k) ** 3;
    const glide = (t, a, b) => { const k = span(t, a, b); return k * k * (3 - 2 * k); };
    const pulse = (t, a, b, c, d) => glide(t, a, b) * (1 - glide(t, c, d));

    /** 1人分の再生の時刻（秒）。出目の数だけで決まる。 */
    function timeline(count) {
        const step = Math.min(.32, 1.2 / count);
        const settle = Array.from({ length: count }, (_, i) => 1.25 + i * step);
        const level = settle.at(-1) + .4, verdict = level + .6;
        return { settle, level, verdict, end: verdict + 1.6 };
    }

    /** 目盛りに積む区間。出目1つずつと技能Lv。 */
    function gaugeParts({ dice, skill_level: level }) {
        let at = 0;
        return [...dice.map(n => ['die', n]), ['level', level]].map(([kind, n]) => {
            const from = at;
            at += n;
            return { kind, n, from };
        });
    }

    const gaugeTop = (check, level) => Math.max(check.dice_count * 6 + level, check.difficulty || 0) + 1;

    function gaugeMarkup(check, level, result) {
        const top = gaugeTop(check, level), at = n => `${100 * n / top}%`;
        const parts = result ? gaugeParts(result) : [];
        return `<div class="check-gauge" style="--check-unit:${100 / top}%">${parts.map(part =>
            `<i class="check-part" data-kind="${part.kind}" style="left:${at(part.from)};width:${at(Math.max(0, part.n))}">
                <b>${part.kind === 'level' ? `Lv${part.n}` : part.n}</b></i>`).join('')}
            ${check.difficulty ? `<i class="check-target" style="left:${at(check.difficulty)}"></i>` : ''}</div>`;
    }

    /** 1行分の目盛り・合計・成否を、時刻 t の姿にする。 */
    function paintRow(row, result, t) {
        const times = timeline(result.dice.length);
        const shown = [...times.settle.map(at => out(span(t, at, at + .25))), out(span(t, times.level, times.level + .3))];
        const parts = gaugeParts(result);
        row.querySelectorAll('.check-part').forEach((el, i) => {
            el.style.transform = `scaleX(${shown[i]})`;
            el.style.opacity = shown[i] ? 1 : 0;
        });
        row.querySelector('.check-total').textContent = shown[0] ? Math.round(parts.reduce((sum, part, i) => sum + part.n * shown[i], 0)) : '–';
        const verdict = row.querySelector('.check-verdict'), k = glide(t, times.verdict, times.verdict + .25);
        verdict.style.opacity = k;
        verdict.style.transform = `scale(${mix(1.25, 1, out(k))})`;
        row.classList.toggle('is-reached', result.success === true && t >= times.verdict);
    }

    // ---- 6面体 ----
    const FACES = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0] };
    const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
        5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
    const UPRIGHT = { 1: [[1, 0, 0], 0], 6: [[1, 0, 0], Math.PI], 2: [[1, 0, 0], -Math.PI / 2], 5: [[1, 0, 0], Math.PI / 2],
        3: [[0, 0, 1], Math.PI / 2], 4: [[0, 0, 1], -Math.PI / 2] };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    function turn(v, axis, angle) {
        const s = Math.sin(angle), n = Math.cos(angle), q = cross(axis, v), d = dot(axis, v) * (1 - n);
        return v.map((e, i) => e * n + q[i] * s + axis[i] * d);
    }

    function die(c, x, y, size, value, tumble, yaw) {
        const place = v => turn(turn(turn(turn(v, ...UPRIGHT[value]), [0, 1, 0], yaw), [.62, .35, .7], tumble * Math.PI * 2), [1, 0, 0], .98);
        c.save();
        c.translate(x, y);
        for (const side of [1, 2, 3, 4, 5, 6]) {
            const n = place(FACES[side]), r = size / 2;
            if (n[2] <= .02) continue;
            const base = FACES[side][1] ? [1, 0, 0] : [0, 1, 0], u = place(base), v = place(cross(FACES[side], base));
            c.save();
            c.transform(u[0], -u[1], v[0], -v[1], n[0] * r, -n[1] * r);
            c.beginPath();
            c.roundRect(-r, -r, size, size, r * .22);
            c.fillStyle = '#f7ecd2';
            c.fill();
            c.fillStyle = `rgba(12,8,30,${clamp(.62 - n[2] * .42 - n[1] * .28) * .9})`;
            c.fill();
            c.strokeStyle = '#b98a3c';
            c.lineWidth = size * .035;
            c.stroke();
            c.fillStyle = '#3a2a14';
            for (const [a, b] of PIPS[side]) {
                c.beginPath();
                c.arc(a * r * .5, b * r * .5, side === 1 ? r * .2 : r * .14, 0, 7);
                c.fill();
            }
            c.restore();
        }
        c.restore();
    }

    // k: 0=手元 1=停止。弾みながら止まる。
    function thrownDie(c, from, to, k, size, value, index) {
        const x = mix(from[0], to[0], out(k)), y = mix(from[1], to[1], out(k));
        const hop = Math.abs(Math.cos(k * Math.PI * 2.5)) * (1 - k) ** 1.5 * 150;
        c.save();
        c.globalAlpha *= clamp(k * 8);
        c.fillStyle = 'rgba(0,0,0,.5)';
        c.beginPath();
        c.ellipse(x, y + size * .42, size * .62 * (1 - hop / 420), size * .2, 0, 0, 7);
        c.fill();
        die(c, x, y - hop, size, value, -((1 - k) ** 2) * (3 + index * .7), .35 + index * .5);
        c.restore();
    }

    function sweat(c, x, y, t) {
        const k = pulse(t, 0, .15, 1.2, 1.6);
        if (!k) return;
        c.save();
        c.globalAlpha = k;
        c.translate(x, y + 8 * span(t, 0, 1.6));
        c.beginPath();
        c.arc(0, 0, 18, 0, 7);
        c.fillStyle = '#fff8e8';
        c.fill();
        c.strokeStyle = '#d99a4a';
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = '#3f8fcf';
        c.fill(new Path2D('M0 -12Q10 2 6 8A7 7 0 0 1 -6 8Q-10 2 0 -12'));
        c.restore();
    }

    function sparks(c, x, y, k) {
        if (k <= 0 || k >= 1) return;
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 1 - k;
        c.fillStyle = '#ffe29a';
        for (let i = 0; i < 24; i++) {
            const a = i * 2.4, d = (60 + (i * 53) % 90) * out(k), r = (2 + i % 3) * (1 - k * .5);
            c.beginPath();
            c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * .8, r, 0, 7);
            c.fill();
        }
        c.restore();
    }

    /** 1人分のダイスと反応を描く。box は人物の場所、area は舞台の大きさ。成否の分からない時は反応を描かない。 */
    function drawThrow(c, area, box, result, t) {
        const count = result.dice.length, times = timeline(count), size = 46;
        const pitch = Math.min(64, (area.width - size * 2) / count), half = (count - 1) / 2 * pitch;
        const x = clamp(box.x, size + half, area.width - size - half), y = clamp(box.bottom + 40, size, area.height - size);
        c.save();
        c.globalAlpha = 1 - glide(t, times.end - .4, times.end);
        result.dice.forEach((value, i) => thrownDie(c, [box.x, mix(box.top, box.bottom, .5)], [x - half + i * pitch, y],
            span(t, times.settle[i] - 1, times.settle[i]), size, value, i));
        c.restore();
        if (result.success === false) sweat(c, box.x + box.width * .3, box.top + 18, t - times.verdict);
        if (result.success) sparks(c, box.x, mix(box.top, box.bottom, .45), span(t, times.verdict, times.verdict + .9));
    }

    /** 人物の動き。投げる時に反り、成功で跳ね、失敗で小さくうつむく。 */
    function gesture(result, t) {
        const { verdict } = timeline(result.dice.length);
        const jump = result.success ? Math.sin(span(t, verdict, verdict + .45) * Math.PI) * 22 : 0;
        const droop = result.success === false ? 2.5 * pulse(t, verdict, verdict + .15, verdict + 1.1, verdict + 1.6) : 0;
        return { lift: 14 * pulse(t, .18, .3, .32, .5) + jump, lean: -5 * pulse(t, 0, .2, .3, .5) - droop };
    }

    return { timeline, gaugeParts, gaugeMarkup, paintRow, drawThrow, gesture };
})();
