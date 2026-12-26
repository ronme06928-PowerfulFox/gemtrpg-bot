/** ある1コマの、人物・カメラ・文字の位置。同じコマなら、どの順に呼んでも同じ結果を返す。 */

import { mix, sat, smooth } from './ease.js';
import { exchangeAt } from './exchange_plan.js';
import { FLOOR, HALF_GAP, aimAt, shoot } from './lens.js';
import { numbersAt, pileOf } from './text_plan.js';
import { vitalAt } from './timeline.js';

// 二つの体の重なり具合。0は離れている、1は同じ所にいる。
function cover(a, b) {
    const h = (a.h + b.h) / 2;
    return (1 - smooth((Math.abs(a.x - b.x) / h - .24) / .34)) * (1 - smooth((Math.abs(a.ground - b.ground) / h - .3) / .5));
}

// 手前の駒と重なるほど薄くする。star は対決に出ている度合い、arrived は最後に走り寄った順。
function clearance(actors, star, arrived) {
    const list = [];
    for (const a of actors) {
        const left = actors.reduce((rest, b) => {
            if (b.key === a.key) return rest;
            const lead = star[b.key] - star[a.key], later = arrived[b.key] > arrived[a.key] ? 1 : 0;
            const front = lead >= 0 ? mix(later, 1, lead) : mix(later, 0, -lead);
            return rest * (1 - front * cover(a, b));
        }, 1);
        list[a.key] = mix(left, 1, star[a.key]);
    }
    return list;
}

const HUSH = { duel: .68, wide: .3, aid: .45 }; // 出番でない人を薄くする度合い
const ENTER = 36;  // 召喚された人が現れる長さ

// 技名の置き場所と、HPの帯の高さ。広域は駒の頭と足元にかからない所へ置く。
const DESK = { duel: { name: 100, vital: 554 }, wide: { name: 14, vital: 644 } };

function labelsOf(m, actors, sides, phase) {
    const anchor = m.scene === 'wide' ? 1 : phase(m.reveal, 30), desk = DESK[m.scene];
    return sides.map((side, id) => {
        if (!side.name) return { alpha: 0, x: 600, y: 0 };
        const a = actors[id], moving = a.key === m.lead;
        // 打ち合い中は頭上の決まった所に置き、反動や足取りを拾わない。
        const x = mix(a.x, 600 - a.dir * 194, anchor), y = mix(a.ground - a.h - 96, m.boss && m.scene === 'duel' ? desk.name - 12 : desk.name, anchor);
        // 同じ人の広域が続く間は、使用者の技名を出したままにする。
        const mine = id === m.home, open = m.again && mine ? 1 : phase(m.rollStart, moving ? 6 : 10) * side.shown;
        return { alpha: open * (1 - (m.holds && mine ? 0 : phase(m.back, 6))),
            x: Math.min(1065, Math.max(135, x)), y: m.scene === 'wide' ? y : Math.min(520, Math.max(84, y)) };
    });
}

/** 打ち合いの1コマに要る物。人物の姿勢、技名、数字、当たる所。 */
function exchangeFrame(m, f, play, actors, phase, last, reach) {
    const { beat, age } = play, blow = beat.type === 'blow', winner = blow ? beat.side : beat.winner;
    // 当たる所は、押された後の姿ではなく足元の位置から決める。
    let impact = { x: 600 + HALF_GAP, y: FLOOR, dir: 1, flip: 1, size: 1 };
    if (blow) {
        const aim = aimAt(actors, beat.side), [x, y] = actors[1 - beat.side].home, dir = actors[beat.side].dir;
        const again = m.play.beats.filter(b => b.type === 'blow' && b.side === beat.side).indexOf(beat) % 2;
        impact = { x: x - dir * 32 * aim.size, y: y - 137 * aim.size, dir, rotation: -.55, flip: again ? -1 : 1,
            size: (beat.finisher || beat.defeat ? 1.22 : 1) * aim.size * 1.1 };
    }
    const [a, b] = actors, wide = m.scene === 'wide';
    const closed = 1 - phase(m.back, last ? 24 : 6), open = phase(m.reveal + 8, wide ? 14 : 29);
    return {
        winner, impact, reach: wide ? reach : 600, desk: DESK[m.scene].vital,
        // 二人の攻撃がぶつかる所。
        meet: wide ? { x: (a.home[0] + b.home[0]) / 2, y: (a.home[1] - a.home[2] * .5 + b.home[1] - b.home[2] * .5) / 2 } : { x: 600, y: 349 },
        window: open * closed,
        windows: actors.slice(0, 2).map((_, id) => (id === m.home && m.again ? 1 : open) * (id === m.home && m.holds ? 1 : closed)),
        labels: labelsOf(m, actors, play.sides, phase),
        marks: numbersAt(m.play, f),
        struck: age < 0 ? [] : beat.wounds.filter(w => w.source !== 'barrier').map(w => w.side),
        braced: age >= -48 && age < -12,
        finale: beat.defeat && age >= 0 ? smooth(age / 5) * (1 - smooth((age - 34) / 30)) : 0,
        damage: blow ? beat.wounds.filter(w => w.side === 1 - winner).reduce((n, w) => n + w.amount - w.absorbed, 0) : 0,
        slip: beat.evade?.evaded ? Math.max(0, -play.sides[1 - winner].step) : 0,
    };
}

/** 支援の1コマに要る物。値は、変わる人の外側へ上から並べる。 */
function aidFrame(m, f, people, actors, phase) {
    const pair = actors.slice(0, m.pair.length), shown = phase(m.rollStart, 14) * (1 - phase(m.back, 8));
    const caster = pair.find(a => people[a.key].id === m.play.caster);
    const middle = pair.reduce((sum, a) => sum + a.x, 0) / (pair.length || 1);
    const title = { x: Math.min(1000, Math.max(200, caster?.x ?? 600)), y: Math.max(76, (caster ? caster.y - caster.h : 300) - 58) };
    const notes = m.play.notes.flatMap(note => {
        const a = pair.find(row => people[row.key].id === note.target), age = f - note.at;
        if (!a || age < 0) return [];
        const dir = pair.length > 1 && a.x !== middle ? Math.sign(a.x - middle) : people[a.key].side === 'enemy' ? 1 : -1;
        const spot = Math.max(110, a.h * .46), x = a.x + dir * spot;
        // 画面の端では、内側へ出す。
        const out = x < 40 || x > 1160 ? -dir : dir;
        return [{ ...note, dir: out, age, alpha: shown * smooth(age / 9),
            x: a.x + out * spot, y: a.y - a.h * .78 + note.row * 34 + 12 * (1 - smooth(age / 14)) }];
    });
    return { shown, title, caster, notes, struck: [], braced: false, finale: 0 };
}

/** calm は演出の「軽め」。長さは変えず、カメラの動きと揺れだけを省く。 */
export function frameAt(t, f, { calm = false } = {}) {
    const { matches, people } = t, last = matches.at(-1);
    // 段が終わってから7コマは、前の二人の余韻を見せる。
    const index = matches.findLastIndex((_, i) => !i || f >= matches[i - 1].back + 7), m = matches[index];
    const phase = (start, length) => smooth((f - start) / length);
    const next = matches[index + 1], done = f >= last.back, aid = m.scene === 'aid';

    // 遠いほど前半で距離を稼ぐ。残りをダイスが回る間に詰める。
    const travel = phase(m.depart, m.arrive - m.depart);
    const run = m.far ? 0 : 1 - (1 - travel) ** (1.55 + Math.abs(m.before[m.lead][0] - m.after[m.lead][0]) / 440);
    const lock = index ? phase(m.rollStart, 7) : phase(m.from, m.depart - m.from);
    const exit = phase(m.back, next ? 7 : 38), reform = phase(t.reform, 68);
    const places = m.before.map((point, key) => (key === m.lead ? point.map((n, i) => mix(n, m.after[key][i], run)) : point)
        .map((n, i) => mix(n, t.homes[key][i], reform)));

    const play = aid ? null : exchangeAt(m.play, f), still = { dir: 0, dx: 0, dy: 0, angle: 0 };
    const rest = people.map((_, key) => key).filter(key => !m.pair.includes(key));
    const poses = [
        ...m.pair.map((key, id) => {
            if (aid) return { ...still, key, lead: true };
            const dir = id ? -1 : 1, { step, lift } = play.sides[id];
            return { key, lead: true, dir, dx: dir * step, dy: -lift, angle: dir * step / (step > 0 ? 970 : 400) };
        }),
        ...rest.map(key => ({ ...still, key, lead: false })),
    ];
    const { actors, camera } = shoot(t, m, index, f, poses, places, run, calm);

    // 場面の切り替わりをまたいで、出番の度合いを前の人から次の人へ渡す。
    const [gone, comes] = f >= m.back ? [m, next] : [matches[index - 1], m], left = gone?.back ?? 0;
    const hand = smooth((f - left) / ((comes?.depart ?? t.reform) - left));
    const star = people.map((_, key) => mix(gone?.pair.includes(key) ? 1 : 0, comes?.pair.includes(key) ? 1 : 0, hand));
    const arrived = people.map((_, key) => matches.findLastIndex((at, i) => i <= index && !at.far && at.lead === key));
    const first = matches[0], wide = scene => (scene?.scene === 'wide' ? 1 : 0);

    return {
        f, match: m, index, done, play, age: play?.age ?? -Infinity, actors, camera, star, calm, exit,
        ...(aid ? aidFrame(m, f, people, actors, phase) : exchangeFrame(m, f, play, actors, phase, !next, t.reach)),
        focus: lock * (1 - exit) * (aid ? .6 : 1),
        // 出番でない人は、段が替わる間も薄いまま保つ。
        quiet: phase(first.from, first.depart - first.from) * (1 - (done ? exit : 0))
            * mix(HUSH[(gone ?? comes).scene], HUSH[(comes ?? gone).scene], hand),
        // 進み具合の石を、広域の間だけ上へよける。
        raised: mix(wide(gone ?? comes), wide(comes ?? gone), hand),
        clear: clearance(actors, star, arrived),
        present: t.enters.map(at => (at === undefined ? 1 : smooth((f - at) / ENTER))),
        hp: people.map((_, key) => vitalAt(t, key, f).hp),
        vitals: m.pair.map(key => vitalAt(t, key, f)),
        homeward: f >= t.reform,
    };
}

/** ダメージの数字を置く場所。dir は外側の向き、reach は置ける幅（中央から）。 */
export function damagePosition(target, dir, age, reach = 600) {
    // 小さく映る時も、数字を体に重ねない。
    const x = target.x + dir * Math.max(118, target.h * .53);
    const rise = 1 - (1 - sat(age / 16)) ** 3;
    // 画面の端で横に出せない分は、頭の上へ逃がす。
    const edge = Math.max(692 - reach, Math.min(508 + reach, x));
    return { x: edge, y: target.y - target.h * (.53 + .09 * rise) - .6 * target.h * smooth(Math.abs(x - edge) / 24) };
}

/** 読ませる物の矩形（中心・半分の幅と高さ）と、出ている度合い。描く場所（draw.js・aid_draw.js）と揃える。 */
export function readings(s) {
    const { match, marks, labels, actors, windows, desk, reach, title, notes, shown } = s;
    const list = match.scene === 'aid' ? [
        { x: title.x, y: title.y, w: 190, h: 34, show: shown },
        ...notes.map(note => ({ x: note.x + note.dir * 60, y: note.y, w: 74, h: 18, show: note.alpha })),
    ] : [
        ...marks.map(({ side, hit, alpha }) => ({ ...damagePosition(actors[side], side ? 1 : -1, s.f - hit, reach), w: 84, h: 44, show: alpha })),
        ...[0, 1].flatMap(side => {
            const { x, dir, rows } = pileOf(s, side);
            return rows.map(row => ({ x: x + dir * 140, y: row.y, w: 150, h: row.height / 2, show: row.alpha }));
        }),
        ...labels.flatMap((label, i) => [
            { x: label.x, y: label.y + 12, w: 190, h: 68, show: label.alpha },
            { x: 600 - actors[i].dir * 213, y: desk + 12, w: 112, h: 40, show: windows[i] },
        ]),
    ];
    return list.filter(item => item.show > 0);
}

/** 控えの体が読ませる物に近づくほど薄くする。境界での明滅を避ける。 */
export function reserveVisibility(actor, list) {
    return list.reduce((left, { x, y, w, h, show }) => {
        const dx = Math.abs(actor.x - x) - actor.h * .42 - w;
        const dy = Math.abs(actor.y - actor.h / 2 - y) - actor.h / 2 - h;
        return Math.min(left, 1 - show * (1 - smooth(Math.max(dx, dy) / 52)));
    }, 1);
}
