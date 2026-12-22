// 見本とテストの解決記録（計画74 §6）を、短い書き方から作る。1個ずつのダイスで1回衝突し、勝った側が1回打つ形。
const skill = (actor_id, [min, max], role = 'attack') => ({ actor_id, role, base: min - 1, dice: [max - min + 1],
  stat_faces: 0, match_power: 0, hard: [], curb: false, fear: 0 });

// powers は [攻撃側, 防御側]。防御側が null なら一方攻撃。
// damage は { target_id, hp, hp_after, source }。source は dice・stat・亀裂などの記録の名前。
export function exchangeOf({ actors = ['a', 'd'], winner = 'attacker', powers = [9, 4], ranges = [[5, 12], [2, 8]], damage = [] } = {}) {
  const sides = ['attacker', 'defender'], oneSided = powers[1] === null;
  const hp = Object.fromEntries(actors.map(id => {
    const own = damage.filter(row => row.target_id === id), last = own.findLast(row => row.hp_after !== undefined);
    const later = last ? own.slice(own.indexOf(last) + 1) : [];
    return [id, last ? last.hp_after + own.reduce((sum, row) => sum + row.hp, 0) - later.reduce((sum, row) => sum + row.hp, 0) : 30];
  }));
  const start = Object.fromEntries(actors.map(id => [id, { hp: hp[id], barrier: 0, states: {} }]));
  const skills = sides.map((_, i) => powers[i] === null ? null : skill(actors[i], ranges[i]));
  const rolls = skills.map((row, i) => row && powers[i] - row.base);
  const events = [];
  if (!oneSided) events.push({ type: 'clash', rolls: rolls.map(roll => [roll]), stat: [0, 0], power: powers, winner,
    lost: sides.map(side => side === winner ? [] : [1]) }, { type: 'decision', winner });
  if (winner) {
    const i = sides.indexOf(winner);
    events.push({ type: 'strike', side: winner, dice: [1], rolls: [rolls[i]], stat: 0, hard: false },
      { type: 'blow', die: 1, roll: rolls[i], power: powers[i], restored: false, reused: false });
  }
  for (const row of damage) {
    hp[row.target_id] -= row.hp;
    events.push({ type: 'damage', target: row.target_id, source: row.source === 'dice' ? 'normal' : row.source,
      amount: row.hp, absorbed: 0, hp_after: hp[row.target_id], barrier_after: 0 });
  }
  return { attacker: skills[0], defender: skills[1], start, events };
}
