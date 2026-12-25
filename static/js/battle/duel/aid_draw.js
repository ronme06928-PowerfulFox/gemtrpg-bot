/** 支援・自身への技の絵。足元の光、技名、変わった値とHPを描く。打ち合いの絵は使わない。 */

import { sat, smooth } from './ease.js';
import { GOLD, TEAMS } from './ink.js';

const TONES = { heal: '#8dffc4', guard: '#a9e8ff', state: '#ffe0a6', loss: '#ffb09f' };
const LIGHT = 24; // 光が使用者から対象へ届く長さ

/** plate・fallen は draw.js の、HPの帯と「戦闘不能」。 */
export function drawAid({ c, paint, ellipse, bloom, diamond, star, type }, s, people, plate, fallen) {
    const { f, match, caster, shown, title, notes } = s, { play } = match, pair = s.actors.slice(0, match.pair.length);
    const side = a => (people[a.key].side === 'enemy' ? 1 : 0), color = caster ? TEAMS[side(caster)] : GOLD;

    // 使用者の足元に、回る光の輪。
    if (caster) paint(shown, () => {
        c.globalCompositeOperation = 'lighter';
        bloom(caster.x, caster.ground, caster.h * .62, caster.h * .17, `${color}88`);
        for (const [r, turn] of [[.4, .03], [.31, -.045]]) {
            ellipse(caster.x, caster.ground, caster.h * r, caster.h * r * .27, null, color, 2);
            for (let i = 0; i < 8; i++) {
                const angle = i * Math.PI / 4 + (s.calm ? 0 : f * turn);
                diamond(caster.x + Math.cos(angle) * caster.h * r, caster.ground + Math.sin(angle) * caster.h * r * .27, 4, i % 2 ? '#fff4c5' : color);
            }
        }
    });

    // 光の粒が対象へ渡り、届いた所で輪が開く。
    const targets = pair.filter(a => a !== caster || pair.length === 1);
    const age = f - play.first;
    for (const a of targets) {
        const x = a.x, y = a.y - a.h * .52;
        if (caster && a !== caster && age > -LIGHT && age < 6 && !s.calm) for (let i = 0; i < 14; i++) {
            const k = smooth((age + LIGHT - i * .6) / (LIGHT - 6));
            const sx = caster.x, sy = caster.y - caster.h * .55, lift = Math.sin(Math.PI * k) * (46 + i % 4 * 12);
            paint(Math.sin(Math.PI * k) * shown, () => star(sx + (x - sx) * k, sy + (y - sy) * k - lift, 5 + i % 3 * 2, i % 2 ? '#fff6d8' : color));
        }
        if (age >= 0 && age < 34) paint((1 - age / 34) * shown, () => {
            c.globalCompositeOperation = 'lighter';
            bloom(x, y, a.h * .55, a.h * .6, `${color}aa`);
            ellipse(x, y, a.h * (.18 + age * .014), a.h * (.18 + age * .014), null, '#fff6d8', 2.5);
        });
        if (age >= 0 && !s.calm) for (let i = 0; i < 16; i++) {
            const t = (age - i * 2.5) / 44;
            if (t <= 0 || t >= 1) continue;
            paint(Math.sin(Math.PI * t) * shown, () => star(x + Math.sin(i * 2.4) * a.h * .36, a.ground - a.h * (.05 + t * .85), 3 + i % 4, i % 3 ? color : '#fff6d8'));
        }
    }

    paint(shown, () => {
        bloom(title.x, title.y, 230, 46, '#030816d8');
        type(match.name, title.x, title.y, 31, '#fff1c4', 'center', true, 400);
        for (const sign of [-1, 1]) star(title.x + sign * Math.min(212, 22 + match.name.length * 16), title.y, 6, GOLD);
    });

    // HPの変わる人の足元に、名前とHPを出す。
    pair.forEach((a, i) => {
        const v = s.vitals[i], rows = play.vitals[people[a.key].id] ?? [];
        if (!rows.some(row => row.at >= 0)) return;
        const cx = Math.min(1080, Math.max(120, a.x)), cy = Math.min(600, a.ground + 34), since = f - v.at;
        paint(shown, () => plate(cx, cy, people[a.key], TEAMS[side(a)], v, since, s.calm));
        if (v.hp <= 0 && v.at >= 0) fallen(cx, a.y - a.h * .4, since);
    });

    for (const { x, y, dir, tone, text, alpha, age: since } of notes) paint(alpha, () => {
        bloom(x + dir * 56, y, 104, 24, '#020612d8');
        type(text, x, y, 27 + 5 * Math.sin(Math.PI * sat(since / 14)), TONES[tone], dir > 0 ? 'left' : 'right');
    });
}
