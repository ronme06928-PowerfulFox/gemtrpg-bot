/** 打ち合いのない段（支援・自身への技・攻撃の前に終わった段）の時間割。変わった値だけを、起きた順に並べる。 */

import { ledger } from './ledger.js';

const CAST = 56, WAVE = 34, READ = 62; // 光が届くまで・次の打の分が出るまで・最後の値を読む長さ
const FEW = 5; // 1人に出す値の数

const signed = n => (n < 0 ? `−${-n}` : `＋${n}`);

/** from は段の始まり、buffs は付いた・消えたバフ（{ target, name, gained }）。 */
export function planAid({ attacker, opening: { start, events: used }, events }, { from, buffs = [] }) {
    const book = ledger(start), known = Object.fromEntries(Object.entries(start).map(([id, s]) => [id, { ...s.states }]));
    const notes = new Map(); // 人物と名前 → 出す値。同じ値が続けて変わったら1つにまとめる
    let at = from + CAST, filled = false;
    // amount は増減。段の始めの値が分からない人の状態だけは、変わった後の値（value）を出す。
    const note = (target, name, amount, tone, value) => {
        const key = `${target}|${name}`, old = notes.get(key);
        if (!old) notes.set(key, { at, target, name, amount, tone, value });
        else Object.assign(old, { value, amount: old.amount === null ? null : old.amount + amount });
        filled = true;
    };
    for (const e of [...used, ...events]) {
        if (e.type === 'blow' && filled) {
            at += WAVE;
            filled = false;
        }
        book.write(e, at);
        if (e.type === 'damage') {
            if (e.amount > e.absorbed) note(e.target, 'HP', e.absorbed - e.amount, 'loss');
        } else if (e.type === 'heal') note(e.target, 'HP', e.amount, 'heal');
        else if (e.type === 'barrier' && e.amount > 0) note(e.target, 'バリア', e.amount, 'guard');
        else if (e.type === 'status') {
            const states = known[e.target];
            note(e.target, e.name, states ? e.value_after - (states[e.name] ?? 0) : null, 'state', e.value_after);
            if (states) states[e.name] = e.value_after;
        }
    }
    const shown = [...notes.values()].filter(n => n.amount !== 0).map(({ at: when, target, name, amount, tone, value }) => (
        { at: when, target, tone: name === 'HP' ? (amount < 0 ? 'loss' : 'heal') : tone, text: `${name} ${amount === null ? value : signed(amount)}` }));
    for (const { target, name, gained } of buffs) shown.push({ at, target, tone: 'state', text: `${name} ${gained ? '付与' : '解除'}` });
    const count = {};
    const list = shown.map(n => ({ ...n, row: count[n.target] = (count[n.target] ?? -1) + 1 })).filter(n => n.row < FEW);
    const last = Math.max(from + CAST, ...list.map(n => n.at));
    return { vitals: book.vitals, enters: book.enters, notes: list, caster: attacker.actor_id, first: from + CAST, last, contact: from + CAST,
        back: last + READ + 6 * Math.max(0, ...list.map(n => n.row)) };
}
