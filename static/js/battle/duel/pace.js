/**
 * 対決ごとの時間の配り方と、攻撃の種類（コマ数、毎秒60）。
 * 解決記録と、決まった大きさに並べた立ち位置だけから決めるので、誰の画面でも同じ長さになる。
 */

const FORMS = { 斬撃: 'slash', 打撃: 'strike', 貫通: 'pierce' };
export const PLAIN = { form: 'slash', magic: false, ranged: false };

/** 攻撃の絵。技の分類・距離・属性だけで決め、判定には関わらない。 */
export const artOf = skill => (skill ? {
    form: FORMS[skill['属性']] ?? 'slash',
    magic: skill['分類'] === '魔法',
    ranged: skill['距離'] === '遠隔',
} : null);

export const STRONG = 18; // この威力から強力な絵にする
export const stopOf = strong => (strong ? 10 : 8); // 当たった瞬間に止めるコマ数
export const flightOf = art => (!art?.ranged ? 0 : art.form === 'strike' ? 30 : 18); // 弾が飛ぶコマ数
export const leadOf = art => (art?.ranged ? flightOf(art) + 4 : 15); // 出目を威力へ足してから当たるまで

/** ［宣言した側, 応じる側］のうち走り寄る側。遠隔だけなら誰も動かない。 */
export function runner(roles, arts) {
    const i = roles.findIndex((role, n) => role === 'attack' && !arts[n]?.ranged);
    return i < 0 ? null : i;
}

// 余韻。tail は最後の打の後、sum は合計ダメージを読む時の長さ。
const REST = {
    decisive: { tail: 40, sum: 74 }, // 戦闘不能
    heavy: { tail: 26, sum: 62 },    // 痛打
    close: { tail: 18, sum: 58 },    // 接戦
    normal: { tail: 12, sum: 54 },
    light: { tail: 6, sum: 50 },
};

/** 1件の重み。max は人物ごとの最大HP。 */
export function weigh({ start, events }, max) {
    const lost = {}, now = Object.fromEntries(Object.entries(start).map(([id, s]) => [id, s.hp]));
    let down = false;
    for (const e of events) {
        if (!('hp_after' in e)) continue;
        if (now[e.target] > e.hp_after) lost[e.target] = (lost[e.target] ?? 0) + now[e.target] - e.hp_after;
        if (now[e.target] > 0 && e.hp_after <= 0) down = true;
        now[e.target] = e.hp_after;
    }
    if (down) return 'decisive';
    const worst = Math.max(0, ...Object.entries(lost).map(([id, n]) => n / (max[id] || 1)));
    if (worst >= .3) return 'heavy';
    const clashes = events.filter(e => e.type === 'clash'), last = clashes.at(-1);
    if (clashes.length >= 3 || (last && Math.abs(last.power[0] - last.power[1]) <= 1)) return 'close';
    return worst < .12 ? 'light' : 'normal';
}

// clash はマッチ進行の余韻、carry は振り直さない打で縮める分。結果で変えるのは余韻だけ。
export const restOf = level => ({ clash: 30, carry: 12, ...REST[level] });

/** 最初の接触と最初の命中までのコマ数。結果を先に悟らせないため、走り出す時に分かることだけで決める。 */
export function runUp({ before, move: [lead, x, y] }, first) {
    if (first) return [95, 97];
    const far = Math.max(0, Math.min(1, (Math.hypot(before[lead][0] - x, before[lead][1] - y) - 140) / 420));
    return [Math.round(64 + far * 22), Math.round(72 + far * 18)];
}
