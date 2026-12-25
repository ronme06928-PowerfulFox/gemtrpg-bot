/** 1段の間の、人物ごとのHPとバリアの移り変わりと、途中で出てきた時刻。 */
export function ledger(start) {
    const vitals = {}, enters = {};
    for (const [id, s] of Object.entries(start)) vitals[id] = [{ at: -1, hp: s.hp, barrier: s.barrier ?? 0, loss: 0 }];
    return {
        vitals, enters,
        write(e, at, heavy = false) {
            if (e.type === 'enter') enters[e.target] = at;
            if (!['damage', 'heal', 'barrier'].includes(e.type)) return;
            const row = vitals[e.target] ??= [], old = row.at(-1) ?? { hp: null, barrier: 0 };
            const loss = e.type === 'damage' ? e.amount - (e.absorbed ?? 0) : 0;
            row.push({ at, hp: e.hp_after ?? old.hp, barrier: e.barrier_after ?? old.barrier, loss, heavy });
        },
    };
}
