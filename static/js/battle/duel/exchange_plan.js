/** 解決記録1段を、盤面の時間割と、ある時刻の姿・数字にする。勝敗・出目・HPは記録の値だけを使う。 */

import { mix, smooth } from './ease.js';
import { ledger } from './ledger.js';
import { PLAIN, STRONG, flightOf, leadOf, stopOf } from './pace.js';

// sides は［宣言した側, 相手］の左右、clash・blow は最初の接触と最初の命中の時刻、spin は最初の出目が回る長さ。
// nameOf は、待機していた技の名前を枠から引く関数。
export function planExchange(exchange, { sides, names, arts = [], nameOf = () => null, roll, spin = 54, clash, blow, pace }) {
    const { attacker, defender, opening, start, events } = exchange;
    const sideOf = name => sides[name === 'attacker' ? 0 : 1];
    const lr = pair => sides[0] ? [pair[1], pair[0]] : pair;
    const actors = lr([attacker.actor_id, Object.keys(start).find(id => id !== attacker.actor_id)]);
    const heads = [[], []];
    const enter = (side, skill, at, name) => heads[side].push({ at, skill, name: name ?? names[side] });
    enter(sides[0], attacker, roll);
    if (defender) enter(sides[1], defender, roll);
    const book = ledger(opening.start), { vitals, enters } = book;
    for (const e of opening.events) book.write(e, roll); // コストと使用時効果
    const beats = [], strikes = [], states = [];
    let end = roll, winner = sides[0], strike, decision;
    const last = () => beats.at(-1);

    events.forEach((e, i) => {
        const first = !beats.length;
        const at = first ? roll : last().hit;
        if (e.type === 'wait') enter(sideOf(e.side), e.skill, first ? roll : end, nameOf(e.slot));
        if (e.type === 'clash') {
            const hit = first ? clash : end + 42;
            beats.push({ type: 'clash', start: end, hit, roll: first ? [roll, roll + spin] : [end, hit - 23], rolls: lr(e.rolls), power: lr(e.power),
                lost: lr(e.lost), winner: e.winner && sideOf(e.winner), decided: false, load: 0, wounds: [] });
            end = hit + pace.clash;
        }
        if (e.type === 'strike') {
            const rest = events.slice(i + 1), stop = rest.findIndex(x => ['strike', 'clash'].includes(x.type));
            const own = stop < 0 ? rest : rest.slice(0, stop);
            strike = { side: sideOf(e.side), count: own.filter(x => x.type === 'blow').length, n: 0, power: heads[sideOf(e.side)].at(-1).skill.base,
                clash: last()?.type === 'clash', total: 0, absorbed: 0 };
            strikes.push(strike);
        }
        if (e.type === 'blow') {
            const more = events.slice(i + 1), next = more.findIndex(x => ['blow', 'strike', 'clash'].includes(x.type));
            const own = next < 0 ? more : more.slice(0, next);
            const defeat = own.some(x => x.type === 'damage' && x.target === actors[1 - strike.side] && x.hp_after === 0);
            strike.n++;
            const carried = strike.clash && !e.reused && !e.restored;
            const finisher = strike.count > 1 && strike.n === strike.count;
            const load = (finisher ? 12 : 0) + (defeat ? 8 : 0);
            const art = arts[strike.side] ?? PLAIN, lead = leadOf(art), strong = e.power >= STRONG;
            const wait = (finisher ? 66 : strike.n > 1 ? 32 : 50) + (defeat ? 8 : 0) + lead - 15 - (carried && !(strike.n > 1 && !finisher) ? pace.carry : 0);
            const hit = first ? blow + load : end + wait;
            const evade = own.find(x => x.type === 'evade');
            const turn = first ? [roll, roll + spin] : [end, hit - lead - 8 - load];
            beats.push({ type: 'blow', start: end, hit, roll: carried || e.restored ? null : turn, evadeRoll: evade ? turn : null,
                side: strike.side, die: e.die, face: e.roll, previous: strike.power, power: e.power, transfer: carried, evade, finisher, defeat, load,
                art, strong, take: hit - lead - load,
                linked: strike.n > 1, follow: strike.n < strike.count, note: e.restored ? '強硬' : e.reused ? '再使用' : null, wounds: [] });
            strike.power = e.power;
            end = hit + (finisher ? 60 : strike.count > 2 && strike.n === 1 ? 28 : 38) + (defeat ? 16 : 0) + (strong ? 8 : 0);
        }
        if (e.type === 'evade') last().lost = lr([strike.side === sides[0] ? [] : e.lost, strike.side === sides[0] ? e.lost : []]);
        if (e.type === 'decision') {
            decision = e;
            winner = e.winner ? sideOf(e.winner) : null;
            // 決着を先に悟らせないため、ぶつかった後だけを長くする。
            if (last()?.type === 'clash' && beats.length > 1) {
                last().decided = true;
                end += 22;
            }
        }
        if (e.type === 'status' && actors.includes(e.target)) states.push({ at, side: actors.indexOf(e.target), name: e.name, value: e.value_after });
        book.write(e, at, last()?.power >= STRONG);
        if (['damage','heal','barrier'].includes(e.type)) {
            const side = actors.indexOf(e.target);
            if (side >= 0 && !first && e.type !== 'heal') {
                last().wounds.push({ side, source: e.type === 'barrier' ? 'barrier' : e.source, amount: e.amount, absorbed: e.absorbed ?? 0 });
            }
            if (e.source === 'normal' && strike) {
                strike.total += e.amount;
                strike.absorbed += e.absorbed ?? 0;
            }
        }
    });

    const sum = strikes.findLast(s => s.count > 1 && s.total > 0);
    const total = sum ? { at: last().hit + 36, side: 1 - sum.side, amount: sum.total, absorbed: sum.absorbed } : null;
    // 軽い件でも、結果の題字を読む間は残す。
    const back = Math.max(end + (total ? pace.sum : pace.tail), last().hit + 46);
    const foe = heads[1 - sides[0]].at(-1)?.skill;
    const roles = [attacker.role, foe?.role];
    const evader = beats.some(b => b.evade), guard = roles.includes('guard');
    const safe = side => roles[side === sides[0] ? 0 : 1];
    const label = decision && winner === null ? '引き分け' : guard ? (safe(winner) === 'guard' ? '防御成功' : '防御突破')
        : evader ? (beats.some(b => b.evade && !b.evade.evaded) ? '回避失敗' : '回避成功')
        : beats[0].type === 'clash' ? null : '一方攻撃';
    // 防御・待機・強硬が続いても、受けた結果は最後のマッチ進行か最後の打で知らせる。
    const settled = beats.findLast(b => b.type === 'clash') ?? last();
    return { start: roll, beats, heads, arts, actors, vitals, enters, states, total, back, winner, label, settledAt: (label === '回避失敗' || label === '回避成功' ? last() : settled).hit,
        first: beats[0].hit, last: last().hit, contact: beats[0].hit - (beats[0].type === 'clash' ? 0 : 26), motion: motion(beats, heads, arts) };
}

// 時刻と位置の節をつなぐ。後の動きが早く始まる時は、前の戻りを省いてつなげる。
function track() {
    const keys = [[-Infinity, 0]];
    return {
        to(f, v) {
            while (keys.at(-1)[0] >= f) keys.pop();
            keys.push([f, v]);
        },
        at(f) {
            const i = keys.findLastIndex(k => k[0] <= f);
            if (i + 1 === keys.length || keys[i][0] === -Infinity) return keys[i][1];
            return mix(keys[i][1], keys[i + 1][1], smooth((f - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
        }
    };
}

// 正の歩幅は相手の側。連撃中は間合いに残る。
// 打撃は振りかぶって跳び、貫通は深く引いて低く突く。
const forms = { slash: { pull: [15, 34], hop: 10, far: 0 }, strike: { pull: [33, 46], hop: 27, far: 0 }, pierce: { pull: [40, 52], hop: 2, far: 14 } };
function motion(beats, heads, arts) {
    const step = [track(), track()], lift = [track(), track()];
    const run = (t, h, rows) => rows.forEach(([f, v]) => t.to(h + f, v));
    for (const b of beats) {
        const h = b.hit;
        if (b.type === 'clash') {
            const hold = b.decided ? 15 : 5;
            for (const side of [0, 1]) {
                const role = heads[side].findLast(x => x.at <= b.start)?.skill.role;
                const guard = role === 'guard', won = b.winner === side;
                if (!guard && arts[side]?.ranged) {
                    run(step[side], h, [[-34, 0], [-21, -13], [-11, 13], [hold, 13], [hold + 11, won ? 4 : -34], [hold + 31, 0]]);
                    continue;
                }
                run(step[side], h, guard ? [[-32, 0], [-14, 24], [hold, 24], [hold + 11, won ? 14 : -72], [hold + 31, 0]]
                    : [[-30, 0], [-17, -13], [-1, 71], [hold, 71], [hold + 11, won ? 46 : b.winner === null ? -58 : -66], [hold + 31, 0]]);
                run(lift[side], h, [[hold, 0], [hold + 9, won ? 0 : 12], [hold + 27, 0]]);
            }
            continue;
        }
        const a = b.side, d = 1 - a, hold = b.finisher || b.defeat || b.strong ? 10 : 6;
        if (b.art.ranged) {
            const shot = -flightOf(b.art);
            run(step[a], h, [[shot - 26 - b.load, 0], [shot - 8, -15], [shot + 3, 15], [shot + 25, 0]]);
        } else {
            const { pull, hop, far } = forms[b.art.form], rest = b.linked ? 105 : 0;
            const reach = (b.finisher || b.defeat ? 184 : 164) + far;
            run(step[a], h, [[-32 - b.load, rest], [-16 - b.load / 2, rest - pull[b.linked ? 1 : 0] - b.load], [0, reach], [hold, reach],
                b.follow ? [hold + 16, 105] : [hold + 30, 0]]);
            run(lift[a], h, [[-18, 0], [-6, hop], [8, 0]]);
        }
        if (b.evade?.evaded) {
            run(step[d], h, [[-16, 0], [-3, -152], [12, -152], [34, 0]]);
            run(lift[d], h, [[-16, 0], [-7, 38], [4, 0]]);
            continue;
        }
        const hurt = b.wounds.filter(w => w.side === d && w.source !== 'barrier');
        const lost = hurt.some(w => w.amount > w.absorbed);
        const push = !hurt.length ? 14 : !lost ? 30 : b.finisher || b.defeat ? 98 : 72;
        if (b.evade) run(step[d], h, [[-10, 0], [-1, -32]]);
        // 強力な打は、押し込まれてから遅れて吹き飛ぶ。
        const stop = b.strong ? stopOf(true) : 0, from = b.evade ? -33 : 0;
        run(step[d], h, [[0, from], ...(stop ? [[stop, from - 9]] : []), [stop + 8, -push], [stop + 8 + hold, -push], ...(b.defeat ? [] : [[stop + hold + 32, 0]])]);
        if (lost) run(lift[d], h, [[stop, 0], [stop + 8, b.art.form === 'strike' ? 27 : 16], [stop + 28, 0]]);
    }
    return { step, lift };
}

const faceAt = (faces, age, seed) => 1 + (Math.floor(Math.max(0, age) / 3) * 7 + seed * 5)%faces;
const rolling = (span, f) => span && f >= span[0] && f < span[1];

function sideAt(d, side, f) {
    const head = d.heads[side].findLast(h => h.at <= f) ?? d.heads[side][0];
    const barrier = d.vitals[d.actors[side]]?.findLast(v => v.at <= f)?.barrier ?? 0;
    const pose = { step: d.motion.step[side].at(f), lift: d.motion.lift[side].at(f), barrier };
    if (!head) return { ...pose, dice: [] };
    const { base, dice: faces, match_power: bonus = 0 } = head.skill;
    const dice = faces.map(n => ({ state:'idle', face: null, faces: n }));
    let power = base, broken = null;
    const throwDice = (rolls, span, seed) => rolls.reduce((sum, value, i) => {
        if (value == null) return sum;
        const busy = rolling(span, f) && faces[i] > 0;
        dice[i] = { ...dice[i], state: busy ? 'rolling' : 'face', face: busy ? faceAt(faces[i], f - span[0], i + seed) : value };
        return sum + dice[i].face;
    }, 0);
    const crack = (b, i) => { dice[i] = { ...dice[i], state: f < b.hit + 34 ? 'breaking' : 'broken', age: f - b.hit } };
    for (const b of d.beats) {
        // 技が替わった後は、前の技で割れたダイスを引き継がない。
        if (b.start > f && b !== d.beats[0]) break;
        if (b.start < head.at) continue;
        if (b.type === 'clash') {
            const sum = throwDice(b.rolls[side], b.roll, side);
            if (f < b.roll[0]) continue;
            power = rolling(b.roll, f) ? base + bonus + sum : b.power[side];
            if (f >= b.hit) {
                b.lost[side].forEach(n => crack(b, n - 1));
                if (b.lost[side].length && dice.every(v => ['breaking','broken'].includes(v.state))) broken = f - b.hit;
            }
        } else if (b.side === side) {
            const i = b.die - 1, taken = f >= b.take;
            broken = null;
            power = taken ? b.power : b.previous;
            if (f < (b.roll?.[0] ?? b.start)) continue;
            const busy = rolling(b.roll, f) && faces[i] > 0;
            dice[i] = { ...dice[i], state: taken ? 'spent' : busy ? 'rolling' : 'face', active: !taken,
                face: busy ? faceAt(faces[i], f - b.roll[0], i) : b.face };
        } else if (b.evade) {
            const sum = throwDice(b.evade.rolls, b.evadeRoll, side);
            if (f < b.evadeRoll[0]) continue;
            power = rolling(b.evadeRoll, f) ? base + sum : b.evade.power;
            if (f >= b.hit) {
                b.lost[side].forEach(n => crack(b, n - 1));
                if (b.lost[side].length && dice.every(v => ['breaking','broken'].includes(v.state))) broken = f - b.hit;
            }
        }
    }
    const live = faces.filter(n => n > 0);
    return { ...pose, name: head.name, role: head.skill.role, base, min: base + live.length, max: base + live.reduce((a, b) => a + b, 0),
        dice, power, broken, shown: smooth((f - head.at) / 8) };
}

// この対決で変わった状態。同じ名前は最後の値だけを、変わった順に返す。
export function statesAt(d, side, f) {
    const list = new Map();
    for (const s of d.states) if (s.side === side && s.at <= f) {
        list.delete(s.name);
        list.set(s.name, s);
    }
    return [...list.values()];
}

export function exchangeAt(d, f) {
    const beat = d.beats.findLast(b => b.start <= f) ?? d.beats[0];
    return { beat, age: f - beat.hit, sides: [0, 1].map(side => sideAt(d, side, f)),
        total: d.total && f >= d.total.at ? { ...d.total, age: f - d.total.at } : null,
        label: f >= d.settledAt + 8 ? d.label ?? (d.winner === null ? '引き分け' : '勝　利') : null, labelAge: f - d.settledAt - 8 };
}

// 肩口に出す数字。連撃の途中は次の打までに消す。
export function floating(d, f) {
    const list = [];
    for (const b of d.beats) {
        const age = f - b.hit, out = b.follow || b.type === 'clash' ? 34 : Math.min(55, d.back - b.hit - 10);
        if (age < -10 || age >= out + 16) continue;
        const alpha = smooth((age + 10) / 10) * (1 - smooth((age - out) / 16));
        for (const side of [0, 1]) {
            const items = b.wounds.filter(w => w.side === side && w.amount > 0);
            const evaded = b.evade?.evaded && side !== b.side;
            if (items.length || evaded) list.push({ side, age, alpha, items, evaded, heavy: b.finisher || b.defeat || b.strong });
        }
    }
    return list;
}
