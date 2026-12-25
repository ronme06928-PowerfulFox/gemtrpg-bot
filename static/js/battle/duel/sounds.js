/** 時間割から、鳴らす音を決める。素材のある名前だけが鳴る（sound_fx.js の対応表）。 */

import { exchangeAt } from './exchange_plan.js';
import { flightOf, stopOf } from './pace.js';

/** 名前ごとの大きさ。 */
export const LEVEL = {
    roll: .42, reroll: .34, set: .3, gather: .34, charge: .4,
    rise: 1.05, cut: 1.05, sweep: 1.05, swing: .7, blow: .9, rush: .8, thrust: .9,
    circle: .36, slashFly: .6, strikeFly: .6, pierceFly: .6, slashBolt: .85, strikeBolt: .85, pierceBolt: .85,
    heavy: .42, soak: .55, evade: .5, clash: .7, flash: .6, press: .42, chip: .4, shatter: .62, guard: .58,
    fall: .55, total: .34, run: .3, 'gem-blessing': 1,
};

// 近接の音。踏み込み（命中より何コマ前か）・命中・振り抜き。
const MELEE = { slash: ['rise', 10, 'cut', 'sweep'], strike: ['swing', 15, 'blow'], pierce: ['rush', 6, 'thrust'] };

const cue = (name, at, { gain = 1, rate = 1, side } = {}) => ({ name, at, gain: LEVEL[name] * gain, rate, pan: side === undefined ? 0 : side ? .32 : -.32 });

function exchangeSounds(d) {
    const list = [];
    const add = (...args) => list.push(cue(...args));
    // 割れたダイス。全て割れた時だけ砕ける。
    const broken = (beat, side, at) => {
        if (beat.lost?.[side]?.length) add(exchangeAt(d, beat.hit).sides[side].broken === null ? 'chip' : 'shatter', at, { side });
    };
    let nth = 0; // 連撃の何打目か
    for (const beat of d.beats) {
        const { side, hit } = beat, span = beat.roll ?? beat.evadeRoll;
        if (span) {
            add(span[1] - span[0] > 40 ? 'roll' : 'reroll', span[0], { side });
            add('set', span[1], { side });
        }
        if (beat.type === 'clash') {
            const guard = d.heads.findIndex(list => (list.findLast(head => head.at <= beat.start) ?? list[0])?.skill.role === 'guard');
            if (guard >= 0) add('guard', hit, { side: guard });
            else add(d.arts.some(art => art?.magic) ? 'flash' : 'clash', hit);
            if (guard < 0 && beat.decided) add('press', hit);
            for (const one of [0, 1]) broken(beat, one, hit + (one === guard ? 10 : 0)); // 障壁は10コマ後に割れる
            continue;
        }
        nth = beat.linked ? nth + 1 : 0;
        const foe = 1 - side, evaded = !!beat.evade?.evaded, last = beat.finisher || beat.defeat, { form, magic, ranged } = beat.art;
        const own = beat.wounds.filter(wound => wound.side === foe && wound.source === 'normal'), lost = own.some(wound => wound.amount > wound.absorbed);
        const gain = last || beat.strong ? 1.15 : 1;
        if (last) add('charge', hit - 27, { side });
        add('gather', beat.take, { side, rate: 2 ** (Math.min(nth, 6) / 6) });
        if (evaded) add('evade', hit - 4, { side: foe });
        if (ranged) {
            const shot = hit - flightOf(beat.art);
            if (magic) add('circle', Math.max(d.start, shot - 24), { side });
            add(`${form}Fly`, shot, { side, gain });
            if (!evaded) add(`${form}Bolt`, hit, { gain });
        } else {
            const [near, lead, touch, out] = MELEE[form];
            add(near, hit - lead, { gain });
            if (!evaded) add(touch, hit, { gain });
            if (out) add(out, hit + (evaded ? 8 : stopOf(beat.strong)), { gain: evaded ? .55 : gain });
        }
        if (own.length && !lost) add('soak', hit, { side: foe });
        else if (lost && last) add('heavy', hit + 2, { side: foe });
        if (beat.wounds.some(wound => !['normal', 'barrier'].includes(wound.source))) add('chip', hit + 14, { side: foe, gain: .8 });
        broken(beat, foe, hit);
        if (beat.defeat) add('fall', hit + 34, { side: foe });
    }
    if (d.total) add('total', d.total.at);
    return list;
}

/** 段ごとに、時刻（コマ）の順に並べた音。 */
export function soundsOf({ matches, gems }) {
    const list = new Map();
    const put = (step, sounds) => list.set(step, [...list.get(step) ?? [], ...sounds].sort((a, b) => a.at - b.at));
    for (const m of matches) {
        if (m.scene === 'aid') continue;
        const [x, y] = m.before[m.lead], [toX, toY] = m.after[m.lead];
        put(m.step, [...(Math.hypot(toX - x, toY - y) > 40 ? [cue('run', m.depart)] : []), ...exchangeSounds(m.play)]);
    }
    // 段の中の帯（名前のない加護）は鳴らさない。
    for (const { step, at, name } of gems) if (name) put(step, [cue('gem-blessing', at + 4)]);
    return list;
}
