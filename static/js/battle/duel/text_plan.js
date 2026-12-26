/**
 * 打ち合いの段の文字。何を・どちらの人に・どの順で・いつ出すかを、解決の記録だけから決める。
 * 出来事の種類は B03 §11.1、見せ方は E01 §8.3「発動順の帯」。
 */

import { smooth } from './ease.js';

export const SHOWN = 4; // 1人に同時に見せる帯の数。超えた分は、古い方から上へ流して消す
const FIRST = 10, NEXT = 7, BURST = 14; // 命中から最初の帯まで・帯の間・効果の帯の後（コマ）
const READ = 14; // 最後の帯を読むために、余韻へ足す長さ
const CONFUSED = 'W-10'; // 混乱の付与は、バフの出来事で出す

const tall = chip => (chip.type === 'burst' ? 52 : 41);

/** 記録を順に読み、文字にする物を並べる。beat は何番目の衝突・打か（−1 は使用時）、after はその命中から出すまでのコマ数。 */
export function readWords({ opening, events }, fired = []) {
    const now = Object.fromEntries(Object.entries(opening.start).map(([id, s]) => [id, { ...s.states }]));
    const list = [];
    let beat = -1, bursts = [], grants = [];
    const add = item => { list.push({ beat, ...item }); return list.at(-1); };

    function hurt({ target, source, name, amount: whole, absorbed = 0, timing }) {
        const amount = whole - absorbed;
        if (source === 'normal') return add({ type: 'hit', target, amount, absorbed });
        // 名前のある効果は、その帯に数字を付ける。効果の対象でない人が受けた分は、その人の帯にする。
        const same = name ? bursts.filter(b => b.name === name) : [];
        let own = same.find(b => b.target === target && !b.dealt);
        if (!own && same.length) bursts.push(own = add({ type: 'burst', target, name, term: same[0].term, timing, amount: 0, absorbed: 0 }));
        if (own) return Object.assign(own, { amount, absorbed, dealt: true });
        return add({ type: 'sub', target, source, amount, absorbed });
    }

    function change({ target, name, value_after: value, timing }) {
        const states = now[target] ??= {}, delta = value - (states[name] ?? 0);
        states[name] = value;
        if (name === 'MP') return;
        const grant = grants.findIndex(g => g.target === target && g.name === name), burst = bursts.findLast(b => b.target === target);
        const own = grant >= 0 ? grants.splice(grant, 1)[0] : burst ?? add(delta > 0 && name !== 'FP'
            ? { type: 'grant', target, name, amount: delta, timing } : { type: 'value', target });
        (own.changes ??= []).push([name, value]);
    }

    for (const e of [...opening.events, ...events]) {
        const { type, target, name, timing } = e;
        if (type === 'clash' || type === 'blow') {
            beat++;
            bursts = [];
            grants = [];
        } else if (type === 'effect') {
            const it = fired[e.index];
            if (it?.kind === 'grant') grants.push(add({ type: 'grant', target: it.target_id, name: it.name, amount: it.delta, timing }));
            else if (it && it.term_id !== CONFUSED) {
                bursts.push(add({ type: 'burst', target: it.target_id, name: it.name, term: it.term_id, timing, amount: 0, absorbed: 0 }));
            }
        } else if (type === 'damage' && (beat >= 0 || timing)) hurt(e); // HPを払うコストは、ダメージとして出さない
        else if (type === 'status') change(e);
        else if (type === 'buff') add({ type, target, name, timing, amount: e.amount, gained: e.gained, harmful: e.harmful });
        else if (type === 'barrier' && e.amount > 0) add({ type, target, name: 'バリア', timing, amount: e.amount });
        else if (type === 'heal') add({ type, target, amount: e.amount });
        else if (type === 'evade' && e.evaded) add({ type });
    }

    const clocks = new Map(), subs = {};
    for (const item of list) {
        const at = clocks.get(item.beat) ?? FIRST;
        if (item.type === 'sub') {
            const key = `${item.beat}|${item.target}`;
            item.nth = subs[key] = (subs[key] ?? -1) + 1;
            item.after = 6 + 5 * item.nth;
        } else if (item.type === 'burst') {
            item.after = Math.max(16, at + 4);
            clocks.set(item.beat, item.after + BURST);
        } else if (['grant', 'buff', 'barrier', 'heal'].includes(item.type)) {
            item.after = at;
            clocks.set(item.beat, at + NEXT);
        } else item.after = item.type === 'value' ? 4 : 0;
    }
    return list;
}

/** 最後の打の文字を読む分だけ、余韻を延ばす。文字のない段は変えない。tight は、間を詰める広域。 */
export function readingTime(words, rest, tight) {
    const last = Math.max(-1, ...words.map(item => item.beat));
    const until = Math.max(0, ...words.filter(item => item.beat === last && item.type !== 'value').map(item => item.after));
    if (!until) return rest;
    const need = until + (tight ? 0 : READ);
    return { ...rest, tail: Math.max(rest.tail, need), sum: Math.max(rest.sum, need) };
}

/** 段の時間割に載せる。chips は左右の人の帯、tracks は足元に並べる状態の移り変わり。 */
export function placeWords(words, { actors, beats, start }, first) {
    const items = words.flatMap(item => {
        const own = beats[item.beat], hit = own?.hit ?? start + 4, side = item.type === 'evade' ? 1 - own.side : actors.indexOf(item.target);
        return side < 0 ? [] : [{ ...item, side, hit, at: hit + item.after, until: beats[item.beat + 1]?.hit }];
    });
    const chips = [[], []];
    const tracks = actors.map(id => new Map(Object.entries(first[id]?.states ?? {}).filter(([name, value]) => value && !['FP', 'MP'].includes(name))
        .map(([name, value]) => [name, [{ at: -Infinity, value }]])));
    for (const item of items) {
        const settle = { grant: 10, burst: 8 }[item.type] ?? 0;
        for (const [name, value] of item.changes ?? []) {
            const track = tracks[item.side];
            if (!track.has(name)) track.set(name, []);
            track.get(name).push({ at: item.at + settle, value });
        }
        if (!['grant', 'buff', 'barrier', 'burst'].includes(item.type)) continue;
        // 起きた順を崩さない。数を足すのは、直前の帯と同じ付与が続いた時だけ。
        const list = chips[item.side], last = list.at(-1), step = { at: item.at, amount: item.amount };
        if (last && item.type !== 'burst' && ['type', 'name', 'timing', 'gained'].every(key => last[key] === item[key])) last.steps.push(step);
        else list.push({ ...item, steps: [step] });
    }
    return { items, chips, tracks: tracks.map(track => [...track].map(([name, rows]) => ({ name, rows }))) };
}

/** その時刻に出ているダメージ・回避・回復・追加分。alpha は出ている度合い。 */
export function numbersAt({ words, back }, f) {
    return words.items.flatMap(item => {
        if (!['hit', 'sub', 'burst', 'heal', 'evade'].includes(item.type) || f < item.at) return [];
        const stay = ['sub', 'burst'].includes(item.type) ? Infinity : item.at + 78;
        const alpha = 1 - smooth((f - Math.min(back - 2, (item.until ?? Infinity) - 1, stay) + 7) / 7);
        return alpha > 0 ? [{ ...item, age: f - item.at, alpha }] : [];
    });
}

// 帯の列の下の端。足元のHPの帯に掛けない。
const floorOf = ({ actors, desk }, side) => Math.min(actors[side].home[1] + 6, desk - 48);

/** 帯の列の置き場所。x は体の側の端、dir は外側の向き、rows は帯ごとの中心の高さと出ている度合い。 */
export function pileOf({ f, actors, desk, match, calm }, side) {
    const list = match.play.words.chips[side], d = side ? 1 : -1, [home, , h] = actors[side].home;
    // 打たれて下がった体に隠れないよう、一緒に下げる。
    const x = home + d * (Math.max(0, d * (actors[side].x - home)) + Math.max(84, h * .4));
    // 後の帯ほど下。見せる数を超えたら、新しい帯が出る直前に、その分だけ列を上へ流す。
    const first = list.slice(0, SHOWN);
    let y = floorOf({ actors, desk }, side) + tall(first.at(-1) ?? {}) / 2 - first.reduce((sum, chip) => sum + tall(chip), 0);
    for (const chip of list.slice(SHOWN)) y -= tall(chip) * (calm ? Number(f >= chip.at) : smooth((f - chip.at + 7) / 7));
    const gone = smooth((f - match.play.back + 4) / 7);
    const rows = list.map((chip, n) => {
        const age = f - chip.at, height = tall(chip), next = list[n + SHOWN];
        y += height;
        return { chip, age, height: height - 3, y: y - height / 2,
            alpha: age < 0 ? 0 : smooth(age / 5) * (1 - gone) * (next ? 1 - smooth((f - next.at + 7) / 6) : 1) };
    });
    return { x, dir: d, rows };
}

/** 帯が高く積まれる段で、ダメージの数字を上へ逃がす長さ。bottom は数字の下の端。 */
export function liftOf(s, side, bottom) {
    const list = s.match.play.words.chips[side].slice(0, SHOWN);
    if (!list.length) return 0;
    const top = floorOf(s, side) + 20 - list.reduce((sum, chip) => sum + tall(chip), 0);
    return Math.max(0, Math.min(64, bottom - top));
}
