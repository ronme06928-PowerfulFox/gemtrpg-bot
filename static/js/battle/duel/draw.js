/**
 * 打ち合い（対決と広域）の絵と、進み具合の石。人物の手前に、攻撃・ダメージ・見出し・HPを描く。
 * 出す値は frame.js が記録から求めたものだけを使い、ここでは計算しない。
 */

import { drawAid } from './aid_draw.js';
import { drawAttack, drawBolt, drawSlash } from './attacks.js';
import { RATE } from './clock.js';
import { mix, sat, smooth } from './ease.js';
import { statesAt } from './exchange_plan.js';
import { damagePosition } from './frame.js';
import { GOLD, PAPER, TEAMS, barrier, dustOf, fracture, goldNumber, inkOf } from './ink.js';
import { HALF_GAP, aimAt } from './lens.js';
import { flightOf, stopOf } from './pace.js';
import { inscription, regalia } from './regalia.js';

const SOURCES = { fissure: '亀裂', thorns: '荊棘', rupture: '破裂', extra: '追加' };
const ABSORBED = '#a9e8ff';
const NAME = '22px "Zen Antique","Yu Mincho",serif';

const spent = dice => dice.every(die => ['breaking', 'broken'].includes(die.state));

/** people は時間割と同じ並びの人物。screen は演出の座標の置き場所。pictureOf(key) は残像に使う立ち絵で、なければ null。 */
export function createPainter(canvas, people, screen, pictureOf) {
    const c = canvas.getContext('2d'), ink = inkOf(c), craft = regalia(ink), dust = dustOf(c);
    const { paint, path, line, ellipse, bloom, diamond, star, type, sparks } = ink;

    // 武器は刃を交え、魔法は光、遠隔は弾をぶつける。
    function cross({ match: { arts }, actors: [a, b], age, winner, play, meet: { x: mx, y: my } }) {
        paint(smooth((age + 13) / 11) * (1 - smooth((age - 4) / 12)), () => {
            c.globalCompositeOperation = 'lighter';
            const gap = 72 * (1 - smooth((age + 13) / 12));
            for (const [i, d] of [[0, 1], [1, -1]]) {
                if (arts[i]?.ranged) continue;
                const x = mx - d * gap, magic = arts[i]?.magic;
                path([[x - 58 * d, my - 64], [x + d * 46, my + 58], [x + d * 58, my + 67], [x + d * 52, my + 43]], magic ? '#947aff' : TEAMS[i]);
                line(x - 58 * d, my - 64, x + d * 58, my + 67, magic ? '#dcfaff' : '#fff8df', 3);
            }
        });
        [a, b].forEach(({ home: [x, y, h], dir }, i) => {
            if (arts[i]?.ranged) drawBolt(c, age, x + dir * h * .4, y - h * .5, mx, my, arts[i].magic, Math.max(.75, Math.min(1, h / 250)));
        });
        if (arts.some(art => art?.magic) && age >= 0) paint(1 - smooth((age - 3) / 15), () => {
            c.globalCompositeOperation = 'lighter';
            bloom(mx, my, 150, 110, '#8a72ffb0');
            for (const n of [0, 5]) if (age > n) ellipse(mx, my, 22 + (age - n) * 8, 22 + (age - n) * 8, null, '#bfe2ffb0', 2.5);
        });
        sparks(mx, my, age, winner === 1 ? -1 : 1);
        if (!play.beat.decided || age < 0 || age > 26) return;
        // 決着の溜め。押し合う間だけ光を強くする。
        paint(1 - smooth((age - 13) / 13), () => {
            c.globalCompositeOperation = 'lighter';
            bloom(mx, my, 90 + age * 5, 64 + age * 2, '#ffc94c99');
            bloom(mx, my, 240, 9, '#fff4b6ee');
            ellipse(mx, my, 30 + age * 3.4, 30 + age * 3.4, null, '#ffda85aa', 2);
            star(mx, my, 24 + 8 * Math.sin(age * .9));
        });
    }

    function guard({ match, actors, age, play }, side) {
        const [x, y, h] = actors[side].home, d = side ? 1 : -1, art = match.arts[1 - side];
        const size = match.far ? Math.min(1, h / 250) : 1;
        if (art?.ranged) {
            const [sx, sy, sh] = actors[1 - side].home;
            drawBolt(c, age, sx + d * sh * .4, sy - sh * .5, x - d * 172 * size, y - 140 * size, art.magic, Math.max(.75, size));
        }
        paint(1, () => {
            // 障壁は、間合いを詰めた時と同じだけ守る人の前に置く。
            c.translate(x, y);
            c.scale(size, size);
            c.translate(-d * (HALF_GAP - 22), -140);
            barrier(ink, side, age, spent(play.sides[side].dice));
        });
    }

    function numbers({ marks, actors, play: { total }, window, reach }) {
        for (const { side, age, alpha, items, evaded, heavy } of marks) {
            if (age < 0) continue;
            const out = side ? 1 : -1, at = damagePosition(actors[side], out, age, reach);
            // 語は数字より長い。駒に近い端を揃え、外へ伸ばす。
            const word = (value, y, px, color, serif) => type(value, at.x - out * 22, y, px, color, side ? 'left' : 'right', serif);
            paint(alpha, () => {
                if (evaded) return word('回避', at.y, 36, TEAMS[side], true);
                let { y } = at;
                for (const { source, amount, absorbed } of items) {
                    const lost = amount - absorbed;
                    if (source === 'barrier') {
                        word(`バリア ＋${amount}`, y, 27, TEAMS[side]);
                        y += 34;
                    } else if (source === 'normal') {
                        bloom(at.x, y, 103, 77, lost ? '#fd51465c' : '#4fc8ff5c');
                        if (lost) type(`−${lost}`, at.x, y, (heavy ? 80 : 66) + 11 * Math.sin(Math.PI * sat(age / 12)), '#ffbbb0', 'center', true);
                        if (absorbed && lost) type(`吸収 ${absorbed}`, at.x, y + 47, 23, ABSORBED);
                        else if (absorbed) word(`吸収 ${absorbed}`, y, 32, ABSORBED);
                        y += lost && absorbed ? 78 : 50;
                    } else if (lost) {
                        word(`${SOURCES[source] ?? '追加'} −${lost}`, y, 27, '#ffcf9c');
                        y += 31;
                    }
                }
            });
        }
        if (total) paint(smooth(total.age / 8) * window, () => {
            bloom(600, 330, 128, 84, '#071326ee');
            type('合計ダメージ', 600, 289, 19, GOLD, 'center', true);
            type(total.amount, 600, 336, 54 + 7 * Math.sin(Math.PI * sat(total.age / 14)), PAPER, 'center', true);
            if (total.absorbed) type(total.absorbed === total.amount ? '全て吸収' : `吸収 ${total.absorbed}`, 600, 379, 20, ABSORBED);
        });
    }

    function combat(s) {
        const { beat, sides } = s.play, { actors, impact } = s;
        if (beat.type === 'clash') {
            const side = sides.findIndex(p => p.role === 'guard');
            if (side < 0) cross(s);
            else guard(s, side);
        }
        // 次の打が始まっても、前の打の余韻と次の詠唱は消さない。
        const blows = s.match.play.beats.filter(b => b.type === 'blow');
        for (const [n, blow] of blows.entries()) {
            const since = s.f - blow.hit;
            if (since < -66 || since > 66) continue;
            const missed = blow.evade?.evaded, heavy = blow.strong && !missed;
            const slash = blow.art.form === 'slash' && !blow.art.ranged && !blow.art.magic;
            if (!slash || heavy) {
                const again = blows.filter((b, i) => i < n && b.side === blow.side).length % 2;
                drawAttack(c, since, { aim: aimAt(actors, blow.side), from: actors[blow.side], to: actors[1 - blow.side],
                    look: blow.art, heavy, flight: flightOf(blow.art), stop: stopOf(heavy), flip: slash && again ? -1 : 1 });
            } else if (blow === beat) drawSlash(c, since, impact);
            if (blow !== beat || missed || blow.art.magic) continue;
            sparks(impact.x, impact.y, s.age, impact.dir);
            if (beat.finisher || beat.defeat) sparks(impact.x, impact.y, s.age - 3, -impact.dir);
        }
        numbers(s);
    }

    // 避けた人の残像。立ち絵のない人は出さない。
    function afterimages({ actors, winner, age, slip }) {
        const a = actors[1 - winner], picture = pictureOf(a.key);
        if (!picture) return;
        const fade = (1 - smooth((age - 1) / 11)) * sat(slip / 32), w = a.h * picture.naturalWidth / picture.naturalHeight;
        for (const k of [1, .7, .4]) paint(fade * (.14 + k * .18), () => {
            c.globalCompositeOperation = 'lighter';
            c.filter = 'sepia(1) hue-rotate(140deg) saturate(3)';
            c.translate(a.x + a.dir * slip * k, mix(a.y, a.ground, k));
            c.rotate(a.angle * (1 - k));
            c.drawImage(picture, -w / 2, -a.h, w, a.h);
        });
    }

    // 使った物は金の芯、割れた物は×。色だけに頼らない。
    function die(x, y, { state, face, age, active }, color) {
        paint(1, () => {
            c.translate(x, y);
            if (state === 'broken') {
                diamond(0, 0, 13, '#261e2b', '#a47079', 15);
                line(-6, -6, 6, 6, '#ff948b', 2.5);
                line(-6, 6, 6, -6, '#ff948b', 2.5);
            } else if (state === 'spent') {
                diamond(0, 0, 13, '#342b24', GOLD, 15);
                diamond(0, 0, 6, GOLD, '#fff6cd', 8);
            } else if (state === 'breaking') {
                c.scale(.42, .42);
                fracture(ink, age, .35, color, x < 600 ? -1 : 1);
            } else if (state === 'idle') diamond(0, 0, 14, '#041932c9', '#7892a6', 17);
            else {
                if (state === 'rolling') c.rotate(.22 * Math.sin(face * 2.1 + x));
                if (active) bloom(0, 0, 34, 34, '#ffcf758a');
                diamond(0, 0, active ? 20 : 17, '#0d243e', active ? GOLD : color, active ? 21 : 19);
                type(face, 0, 1, 20, active ? GOLD : PAPER);
            }
        });
    }

    function caption(s, i, side) {
        const { beat, age } = s.play, tag = s.labels[i], d = s.actors[i].dir, color = TEAMS[i];
        const y = tag.y + (1 - tag.alpha) * 10, at = inscription(tag.x, d), pitch = 39, row = y + 55;
        const spot = n => at.center + d * 20 + (n - (side.dice.length - 1) / 2) * pitch;
        craft.caption(at, y, color, side.name, s.match.slots[i] ?? '·', side.min, side.max);
        type(`基礎 ${side.base}`, at.center - d * (18 + side.dice.length * pitch / 2 + 16), row, 15, color);
        side.dice.forEach((v, n) => die(spot(n), row, v, color));

        const striking = beat.type === 'blow' && beat.side === i, taken = striking ? s.f - beat.take : Infinity;
        const pulse = striking ? Math.sin(Math.PI * sat(taken / 13))
            : beat.type === 'clash' ? Math.sin(Math.PI * sat((age + 23) / 13)) : 0;
        paint(side.broken === null ? 1 : 1 - smooth((side.broken - 33) / 4), () => {
            c.translate(at.stone, y);
            if (side.broken !== null) return fracture(ink, side.broken, beat.decided ? .8 : .5, color, -d);
            c.scale(.81 + .14 * pulse, .81 + .14 * pulse);
            if (pulse) bloom(0, 0, 104, 94, '#ffdf9f66');
            craft.crystal(i, side.power);
        });
        if (striking && beat.note) type(beat.note, at.stone, y + 58, 19, GOLD, 'center', true);
        // 使う出目を宝石まで運んでから、威力を更新する。
        if (striking && taken >= -14 && taken < 0) {
            const k = smooth((taken + 14) / 14), x = mix(spot(beat.die - 1), at.stone, k), h = mix(row, y, k);
            bloom(x, h, 36, 36, '#ffcb6999');
            type(`＋${beat.face}`, x, h, 24, GOLD, 'center', true);
        }
    }

    // 名前・HPの帯・HPの数字。
    function plate(cx, cy, { name, max }, color, v, since, calm) {
        const ghost = v.loss * (1 - smooth((since - 8) / 23));
        bloom(cx, cy + 10, 193, 89, '#020612e8');
        type(name, cx, cy - 17, 22, color, 'center', true, 260, NAME);
        craft.gauge(cx, cy + 9, v.hp / max, (v.hp + ghost) / max, color);
        type('HP', cx - 95, cy + 34, 17, PAPER, 'left');
        goldNumber(ink, cx - 19, cy + 34, v.hp, v.hp > 0 && v.hp * 4 <= max, since, -v.loss, v.heavy, calm);
    }

    function fallen(cx, y, since) {
        paint(smooth((since - 10) / 14), () => {
            bloom(cx, y, 104, 27, '#4a0b14e0');
            type('戦闘不能', cx, y, 25, '#ffb3a8', 'center', true);
        });
    }

    function vitals(s, i, side) {
        const { key, dir: d } = s.actors[i], v = s.vitals[i], since = s.f - v.at;
        const cx = 600 - d * 213, cy = s.desk;
        plate(cx, cy, people[key], TEAMS[i], v, since, s.calm);
        if (side.barrier) type(`バリア ${side.barrier}`, cx + 63, cy + 34, 17, ABSORBED);
        // この対決で変わった状態は、HPの帯の外側へ積む。
        statesAt(s.match.play, i, s.f).slice(-3).forEach((state, n) => {
            const age = s.f - state.at, x = cx - d * (124 + 22 * (1 - smooth(age / 9))), y = cy - 14 + n * 27;
            paint(smooth(age / 7), () => {
                bloom(x - d * 42, y, 78, 17, '#020612d8');
                diamond(x, y, 6 + 4 * (1 - smooth(age / 16)), state.name === 'FP' ? GOLD : state.value ? '#ff9a7a' : '#8fa3b5', '#ffe5c4');
                type(`${state.name}${state.value ? `  ${state.value}` : '  解除'}`, x - d * 15, y, 19,
                    state.value ? '#ffd9c2' : '#b9c8d6', d > 0 ? 'right' : 'left');
            });
        });
        if (v.hp <= 0 && v.at >= 0) fallen(cx, cy + 73, since);
    }

    function titles(s) {
        const { sides, label, labelAge } = s.play;
        for (const [i, side] of sides.entries()) {
            const { alpha } = s.labels[i], a = s.actors[i];
            if (side.name) paint(alpha, () => caption(s, i, side));
            // 走り寄る間は、足元の名前だけを見せる。
            paint(alpha * (1 - s.windows[i]), () => {
                const y = Math.min(s.desk + 86, a.ground + 24);
                bloom(a.x, y, 74, 20, '#020612c8');
                type(people[a.key].name, Math.min(530 + s.reach, Math.max(670 - s.reach, a.x)), y, 22, TEAMS[i], 'center', true, 260, NAME);
            });
            paint(s.windows[i], () => vitals(s, i, side));
        }
        if (label) paint(s.window * smooth(labelAge / 16), () => {
            const won = label === '勝　利', x = won ? 600 - s.actors[s.match.play.winner].dir * 213 : 600, y = s.desk + 73;
            bloom(x, y, 110, 28, '#f6bd5466');
            type(label, x, y, 25, GOLD, 'center', true);
            for (const sign of [-1, 1]) star(x + sign * (won ? 65 : 80), y, 6, GOLD);
        });
    }

    function guide({ f, index, done, match, raised }, matches) {
        paint(1 - smooth((f - matches.at(-1).back) / 20), () => {
            c.translate(0, -88 * raised);
            craft.guide(`${match.title}  ${match.order.join(' / ')}`, matches.length, done ? -1 : index,
                matches.map(({ play }) => (f >= play.last ? TEAMS[play.winner] ?? GOLD : null)));
        });
    }

    function exchange(s) {
        const { age, play: { beat } } = s;
        const shake = s.damage && age >= 0 ? 4 * (1 - sat(age / 15)) : 0;
        const contact = beat.type === 'clash' && age >= 0 ? Math.sin(age * 2.1) * 4 * (1 - sat(age / 9)) : 0;
        const jolt = s.calm ? 0 : Math.sin(age * 2.38) * shake + contact;
        paint(1, () => {
            c.translate(jolt, -.55 * jolt);
            if (s.slip) afterimages(s);
            combat(s);
        });
        titles(s);
    }

    return function draw(s, matches) {
        const { width, height } = canvas, unit = screen.pixel * width / screen.width;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, width, height);
        c.setTransform(unit, 0, 0, unit, screen.left * width / screen.width, screen.top * width / screen.width);
        if (!s.calm) dust(s.camera, s.f / RATE);
        if (!s.homeward && s.match.scene === 'aid') drawAid(ink, s, people, plate, fallen);
        else if (!s.homeward) exchange(s);
        guide(s, matches);
    };
}
