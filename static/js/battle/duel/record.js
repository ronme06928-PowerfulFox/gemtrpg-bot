/** 1ラウンドの解決の記録（resolve.trace）を、再生に使う形で読む。DOMも時計も使わない。 */

const HIDDEN = ['redirect', 'redirect_cancelled_by_no_redirect', 'fizzle'];
const PRELUDE = 'gem_blessing_prelude';

/** 舞台に出す段を順に並べ、［何件目, 全部の件数］を付ける。前置きは数えない。 */
export function playlist(trace) {
    const rows = new Map(trace.filter(row => !HIDDEN.includes(row.kind)).map(row => [row.step_index, row]));
    const steps = [...rows.values()].sort((a, b) => a.step_index - b.step_index);
    const total = steps.filter(row => row.kind !== PRELUDE).length;
    let number = 0;
    return steps.map(row => ({ index: row.step_index, row, order: [row.kind === PRELUDE ? 0 : ++number, total] }));
}

/** ［使用者, 相手］のID。自分への技に相手はいない。 */
export function pairOf({ attacker, start }) {
    const foe = Object.keys(start).find(id => id !== attacker.actor_id);
    return foe ? [attacker.actor_id, foe] : [attacker.actor_id];
}

/** 段の見せ方。sides は盤面にいる人物の陣営（ID → ally / enemy）。 */
export function sceneOf({ kind, exchange }, sides) {
    if (kind === PRELUDE) return 'gem';
    const { events } = exchange, [me, foe] = pairOf(exchange);
    const clash = events.some(e => e.type === 'clash');
    if (!(clash || events.some(e => e.type === 'blow')) || !(me in sides) || !(foe in sides)) return 'aid';
    // 味方への支援にも打の記録が入る。混乱などで味方を攻撃した時は、本体のダメージがある。
    const attack = clash || events.some(e => e.source === 'normal' && e.amount > 0);
    if (sides[me] === sides[foe] && !attack) return 'aid';
    return kind === 'mass_individual' ? 'wide' : 'duel';
}

/** 記録に残っている人物の見た目（ID → 見た目）。 */
export const facesOf = steps => Object.assign({}, ...steps.map(({ row }) => row.actor_visuals));

const before = e => e.hp_after - (e.type === 'heal' ? e.amount : -(e.amount - (e.absorbed ?? 0)));

/** 人物ごとの、最初に記録へ出てきた時のHP。 */
export function openingHp(steps) {
    const hp = {};
    for (const { row: { exchange } } of steps) {
        if (!exchange) continue;
        for (const [id, { hp: value }] of Object.entries(exchange.opening.start)) hp[id] ??= value;
        for (const e of [...exchange.opening.events, ...exchange.events]) {
            if (e.type === 'enter') hp[e.target] ??= e.hp;
            else if ('hp_after' in e) hp[e.target] ??= before(e);
        }
    }
    return hp;
}
