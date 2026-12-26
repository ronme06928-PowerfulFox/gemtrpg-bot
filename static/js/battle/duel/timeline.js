/** 1ラウンドの時間割。並びは解決の記録のまま使い、判定や並べ替えはしない。 */

import { planAid } from './aid_plan.js';
import { planExchange } from './exchange_plan.js';
import { GEM } from './gem.js';
import { WIDE, approachPoint, clearShot, closeUp, shotKeys } from './lens.js';
import { PLAIN, leadOf, restOf, runUp, runner, weigh } from './pace.js';
import { placeWords, readWords, readingTime } from './text_plan.js';

const FIRST = 48, HOME = 46, RETURN = 68; // 最初の段が動き出すまで・後の段が動き出すまで・駒が帰る長さ

// 走り寄った駒はその場に残る。ほかの駒は動かさない。
function footing(homes) {
    let spots = homes;
    return {
        get spots() { return spots; },
        meet(pair, lead, far, boss) {
            const before = spots;
            const [x, y] = far ? before[lead] : approachPoint(before, pair, lead, boss);
            spots = before.map((p, key) => (key === lead ? [x, y, p[2]] : p));
            return { before, after: spots, move: [lead, x, y] };
        },
    };
}

/** 出目が回り始めてからの、回る長さ・最初の接触・最初の命中。 */
function opening(scene, far, walk, first, art) {
    if (scene === 'wide') return [30, 56, 34 + leadOf(art)];
    // 走り寄る間に最初の出目を読ませる。遠隔は走らないので、目が決まったらすぐに撃つ。
    return [54, ...(far ? [97, 78 + leadOf(art)] : runUp(walk, first).map(n => n + 39))];
}

/**
 * rows は段（script.js の castRow）。people は盤面の人物、homes はこの画面での場所、
 * lanes は決まった大きさの盤面に並べた時の場所、reach は盤面の半分の幅（演出の座標）。
 */
export function buildTimeline(rows, people, homes, lanes, reach = 600) {
    const ground = footing(homes), lane = footing(lanes);
    const max = Object.fromEntries(people.map(p => [p.id, p.max]));
    const matches = [], ranges = new Map(), gems = [];
    let from = 0;

    // 打ち合い。対決と広域。
    function exchangeOf({ step, scene, title, exchange, fired, pair: declared, slots, names, arts: own, order, nameOf }, start, prev) {
        const { attacker, defender } = exchange, wide = scene === 'wide';
        // 広域は、技の距離によらず立ち位置から撃つ。
        const looks = wide ? own.map((art, i) => (art || !i ? { ...(art ?? PLAIN), ranged: true } : art)) : own;
        const sides = people[declared[0]].side === 'enemy' ? [1, 0] : [0, 1];
        const ordered = list => sides.map(i => list[i]);
        const pair = ordered(declared), arts = ordered(looks), boss = pair.some(key => people[key].boss);
        // 守りを先に宣言していても、駆け寄るのは攻める側。遠隔は立ち位置から撃つ。
        const run = wide ? 0 : runner([attacker.role, defender?.role], looks);
        const lead = declared[run ?? (attacker.role === 'attack' ? 0 : 1)];
        const far = wide || (run === null && clearShot(lane.spots, pair, lead, boss));
        const walk = lane.meet(pair, lead, far, boss);

        // 同じ人の広域が続く間は、構えを省いて次の相手へ移る。
        const again = wide && prev?.scene === 'wide' && prev.caster === declared[0] && prev.slots[prev.home] === slots[0];
        const roll = start - (again ? HOME - 5 : 39);
        const [spin, clash, blow] = opening(scene, far, walk, !matches.length, arts[sides[0]]);
        const words = readWords(exchange, fired), rest = restOf(weigh(exchange, max));
        const play = planExchange(exchange, { sides, names: ordered(names), arts, nameOf, roll, spin, clash: roll + clash, blow: roll + blow,
            pace: readingTime(words, wide ? { ...rest, tail: Math.min(rest.tail, 14) } : rest, wide) });
        play.words = placeWords(words, play, exchange.opening.start);
        const m = { step, scene, title, order, pair, lead, boss, far, arts, slots: ordered(slots), play, again, caster: declared[0], home: sides[0],
            ...ground.meet(pair, lead, far, boss),
            rollStart: roll, depart: roll + 7, reveal: roll + (wide ? 12 : 26), arrive: play.contact - 22,
            contact: play.contact, back: play.back };
        if (far) m.shots = wide ? [[-Infinity, WIDE]] : shotKeys(m);
        return m;
    }

    // 打ち合いのない段。使用者と、値の変わる人へ寄る。
    function aidOf({ step, scene, title, exchange, pair, name, slot, order }, start) {
        const play = planAid(exchange, start - HOME), { spots } = ground;
        return { step, scene, title, order, pair, lead: pair[0], far: true, name, slot, play, before: spots, after: spots,
            rollStart: start - 39, depart: start - 14, arrive: play.contact, contact: play.contact, back: play.back,
            shots: [[-Infinity, closeUp(spots, pair)]] };
    }

    for (const row of rows) {
        if (row.scene === 'gem') {
            const to = from + GEM.lead + GEM.full * row.gems.length;
            row.gems.forEach((gem, n) => gems.push({ ...gem, step: row.step, at: from + GEM.lead + GEM.full * n }));
            ranges.set(row.step, [from, to]);
            from = to;
            continue;
        }
        const wait = row.gems?.length ? GEM.band : 0, start = from + wait + (matches.length ? HOME : FIRST);
        const m = { ...(row.scene === 'aid' ? aidOf : exchangeOf)(row, start, matches.at(-1)), from };
        const left = people[row.pair[0]]?.side === 'enemy' ? 1 : 0;
        if (wait) row.gems.forEach(side => gems.push({ step: row.step, at: from, side: side === 'attacker' ? left : 1 - left }));
        if (matches.length) matches.at(-1).holds = !!m.again;
        matches.push(m);
        ranges.set(row.step, [from, m.back]);
        from = m.back;
    }
    const last = matches.at(-1), reform = from + (last ? HOME : 0), end = last ? reform + RETURN : from;
    if (last) ranges.get(last.step)[1] = end;
    const enters = people.map(({ id }) => matches.find(m => id in m.play.enters)?.play.enters[id]);
    return { matches, people, homes, reach, ranges, gems, enters, reform, end };
}

/** ある時刻のHP。記録のない間は直前の値を保つ。 */
export function vitalAt(t, key, f) {
    const { id, hp } = t.people[key];
    let now = { at: -1, hp, loss: 0 };
    for (const { from, play } of t.matches) {
        if (from > f) break;
        now = play.vitals[id]?.findLast(v => v.at <= f && (v.at >= 0 || v.hp !== now.hp)) ?? now;
    }
    return now;
}

/** HPが0になった時刻。 */
export function fellAt(t, key) {
    for (const { play } of t.matches) {
        const row = play.vitals[t.people[key].id]?.find(v => v.at >= 0 && v.hp <= 0);
        if (row) return row.at;
    }
    return undefined;
}
