/** 時間割から、鳴らす音を決める。素材は sound_fx.js の対応表。 */

import { exchangeAt } from './exchange_plan.js';
import { flightOf, stopOf } from './pace.js';

/** 名前ごとの大きさ。 */
export const LEVEL = {
    roll: .42, reroll: .34, charge: .6,
    rise: 1.05, cut: 1.05, sweep: 1.05, swing: .7, blow: .9, rush: .8, thrust: .9,
    cutStrong: 1.05, blowStrong: .9, thrustStrong: .9,
    circle: .85, bladeFly: .85, hammerFly: .85, needleFly: .85, bladeBolt: .85, hammerBolt: .85, needleBolt: .85,
    slashFly: .85, strikeFly: .85, pierceFly: .85, slashBolt: .75, strikeBolt: .85, pierceBolt: .85,
    heavy: .55, soak: .55, evade: .5, clash: .7, flash: .6, chip: .4, shatter: .62, guard: .58,
    fall: .7, run: .5, round: .75, speed: .5, enter: .75, ready: .6, resolve: .75, victory: .75, defeat: .75, 'gem-blessing': .63,
    pick: .4, aim: .4, commit: .5, cancel: .4, deny: .5,
    aid: .55, wide: .65, appear: .5, vanish: .45,
};

/** 再生の外の音を1回鳴らす。wait は鳴らすまで（ms）、take は何種類目か。演出の「軽め」でも鳴らす。返り値は鳴らすのをやめる関数。 */
export const sound = (name, { wait = 0, ...how } = {}) => window.SoundFx?.playNamed?.(name, performance.now() + wait, { gain: LEVEL[name], ...how });

// 近接の音。踏み込み（命中より何コマ前か）・命中・振り抜き。
const MELEE = { slash: ['rise', 10, 'cut', 'sweep'], strike: ['swing', 15, 'blow'], pierce: ['rush', 6, 'thrust'] };
// 遠隔の魔法は、物理と材質が違うので名前を分ける。
const SPELL = { slash: 'blade', strike: 'hammer', pierce: 'needle' };
const FORMING = 9; // 弾の形ができ始めるのは、発射の何コマ前か

const cue = (name, at, { gain = 1, side } = {}) => ({ name, at, gain: LEVEL[name] * gain, pan: side === undefined ? 0 : side ? .32 : -.32 });

function exchangeSounds(d) {
    const list = [];
    const add = (...args) => list.push(cue(...args));
    // 割れたダイス。全て割れた時だけ砕ける。
    const broken = (beat, side, at) => {
        if (beat.lost?.[side]?.length) add(exchangeAt(d, beat.hit).sides[side].broken === null ? 'chip' : 'shatter', at, { side });
    };
    for (const beat of d.beats) {
        const { side, hit } = beat, span = beat.roll ?? beat.evadeRoll;
        if (span) {
            add(span[1] - span[0] > 40 ? 'roll' : 'reroll', span[0], { side });
        }
        if (beat.type === 'clash') {
            const guard = d.heads.findIndex(list => (list.findLast(head => head.at <= beat.start) ?? list[0])?.skill.role === 'guard');
            if (guard >= 0) add('guard', hit, { side: guard });
            else add(d.arts.some(art => art?.magic) ? 'flash' : 'clash', hit);
            for (const one of [0, 1]) broken(beat, one, hit + (one === guard ? 10 : 0)); // 障壁は10コマ後に割れる
            continue;
        }
        const foe = 1 - side, evaded = !!beat.evade?.evaded, last = beat.finisher || beat.defeat, { form, magic, ranged } = beat.art;
        const own = beat.wounds.filter(wound => wound.side === foe && wound.source === 'normal'), lost = own.some(wound => wound.amount > wound.absorbed);
        // 近接の強力な攻撃には専用の版があるので、大きくしない。
        const gain = last || (beat.strong && ranged) ? 1.15 : 1;
        if (last) add('charge', hit - 27, { side });
        if (evaded) add('evade', hit - 4, { side: foe });
        if (ranged) {
            const shot = hit - flightOf(beat.art), name = magic ? SPELL[form] : form;
            if (magic) add('circle', Math.max(d.start, shot - 24), { side });
            add(`${name}Fly`, shot - FORMING, { side, gain });
            if (!evaded) add(`${name}Bolt`, hit, { gain });
        } else {
            const [near, lead, touch, out] = MELEE[form];
            add(near, hit - lead, { gain });
            if (!evaded) add(beat.strong ? `${touch}Strong` : touch, hit, { gain });
            if (out && (evaded || !beat.strong)) add(out, hit + (evaded ? 8 : stopOf(false)), { gain: evaded ? .55 : gain });
        }
        if (own.length && !lost) add('soak', hit, { side: foe });
        else if (lost && last) add('heavy', hit + 2, { side: foe });
        if (beat.wounds.some(wound => !['normal', 'barrier'].includes(wound.source))) add('chip', hit + 14, { side: foe, gain: .8 });
        broken(beat, foe, hit);
        if (beat.defeat) add('fall', hit + 32, { side: foe });
    }
    return list;
}

// 打ち合いのない段。光が使用者を離れてから届くまで24コマ。攻撃の前に終わった段は、減ったHPと戦闘不能だけを鳴らす。
function aidSounds({ title, pair, play: { first, notes, vitals } }) {
    if (title === '支援') return pair.length > 1 || notes.length ? [cue('aid', first - 24)] : [];
    const lost = notes.filter(note => note.tone === 'loss').map(({ at }) => cue('chip', at));
    const down = Object.values(vitals).map(rows => rows.find(row => row.at >= 0 && row.hp <= 0)).filter(Boolean);
    return [...lost, ...down.map(({ at }) => cue('fall', at))];
}

// 広域は、1人目の前にだけ専用の音を置く。続く相手の音は小さくし、魔法陣を省く。
function wideSounds({ again, play }) {
    const list = exchangeSounds(play);
    return again ? list.filter(one => one.name !== 'circle').map(one => ({ ...one, gain: one.gain * .8 })) : [cue('wide', play.first - 54), ...list];
}

const SCENES = { aid: aidSounds, wide: wideSounds, duel: m => exchangeSounds(m.play) };

/** 段ごとに、時刻（コマ）の順に並べた音。 */
export function soundsOf({ matches, gems }) {
    const list = new Map();
    const put = (step, sounds) => list.set(step, [...list.get(step) ?? [], ...sounds].sort((a, b) => a.at - b.at));
    for (const m of matches) {
        const [x, y] = m.before[m.lead], [toX, toY] = m.after[m.lead];
        put(m.step, [...(Math.hypot(toX - x, toY - y) > 40 ? [cue('run', m.depart)] : []), ...SCENES[m.scene](m),
            ...[...new Set(Object.values(m.play.enters))].map(at => cue('appear', at))]);
    }
    // 段の中の帯（名前のない加護）は鳴らさない。
    for (const { step, at, name } of gems) if (name) put(step, [cue('gem-blessing', at + 4)]);
    // 何種類かある素材を順に使うよう、ラウンドの中で何回目かを付ける。
    const count = {};
    for (const one of [...list.values()].flat()) one.take = count[one.name] = (count[one.name] ?? -1) + 1;
    return list;
}
