"""打ち合いの文字（E01 §8.3「発動順の帯」）。出す順と時刻は、記録だけから決まる。"""
from tests.test_duel_frontend import TIMELINE, _run

PLAN = TIMELINE + r"""
const { SHOWN, numbersAt, pileOf } = await import('./static/js/battle/duel/text_plan.js');
const use = (actor_id, dice) => ({ actor_id, role: 'attack', base: 4, dice, match_power: 0, hard: [], curb: false, fear: 0 });
const blow = (die, power) => ({ type: 'blow', die, roll: 3, power, restored: false, reused: false });
const damage = (amount, hp_after, more) => ({ type: 'damage', target: 'b', source: 'normal', amount, absorbed: 0, hp_after, barrier_after: 0, ...more });
const status = (name, value_after, target = 'b') => ({ type: 'status', target, name, value_after, timing: 'HIT' });
const effect = (index, timing = 'HIT') => ({ type: 'effect', index, timing });
const buff = (name, more) => ({ type: 'buff', target: 'b', name, gained: true, harmful: true, amount: null, timing: 'HIT', ...more });
const grant = (name, delta, target_id = 'b') => ({ kind: 'grant', name, delta, target_id });
const fire = (name, term_id, target_id = 'b') => ({ kind: 'effect', name, term_id, target_id });
const people = ['a', 'b'].map((id, i) => ({ id, name: id, side: i ? 'enemy' : 'ally', max: 100, hp: 100 }));
const spots = [[400, 500, 200], [800, 500, 200]];
/** 味方 a が敵 b を打つ1段。返す play は、時間割の1段。 */
function step(events, fired = [], { used = [], states = {}, dice = [6, 6], scene = 'duel' } = {}) {
  const start = { a: { hp: 100, barrier: 0, states: { FP: 5 } }, b: { hp: 100, barrier: 0, states: { FP: 5, MP: 9, ...states } } };
  const strike = { type: 'strike', side: 'attacker', dice: dice.map((_, i) => i + 1), rolls: dice.map(() => 3), hard: false };
  const exchange = { attacker: use('a', dice), defender: null, start, opening: { start, events: used }, events: [strike, ...events] };
  const row = { step: 0, scene, exchange, fired, pair: [0, 1], slots: [1, 2], names: ['甲', '乙'], arts: [looks[0], null], order: [1, 1], nameOf: () => '' };
  const time = buildTimeline([row], people, spots, spots);
  return { time, play: time.matches[0].play, words: time.matches[0].play.words };
}
const told = chip => [chip.type, chip.name, chip.timing, chip.steps.reduce((n, s) => n + (s.amount ?? 0), 0)];
"""


def test_bands_keep_the_order_and_only_join_the_same_grant_in_a_row():
    _run(PLAN, r"""
const { words, play } = step([blow(1, 7), damage(7, 93), effect(0), status('出血', 8), effect(1), damage(8, 85, { source: 'extra', name: '出血氾濫' }), status('出血', 4),
  buff('減速', { amount: 2 }), blow(2, 9), damage(9, 76), effect(2), status('破裂', 2), effect(3), status('破裂', 5), effect(4), status('出血', 6)],
  [grant('出血', 8), fire('出血氾濫', 'W-01'), grant('破裂', 2), grant('破裂', 3), grant('出血', 2)]);
assert.deepStrictEqual(words.chips[1].map(told), [['grant', '出血', 'HIT', 8], ['burst', '出血氾濫', 'HIT', 8], ['buff', '減速', 'HIT', 2],
  ['grant', '破裂', 'HIT', 5], ['grant', '出血', 'HIT', 2]]);
assert.deepStrictEqual(words.chips[0], []);
const at = words.chips[1].map(chip => chip.at), hits = play.beats.map(b => b.hit);
assert.deepStrictEqual(at, at.toSorted((a, b) => a - b));
assert.ok(at[0] > hits[0] && at[2] < hits[1] && at[3] > hits[1]);
// 名前のある効果のダメージは、数字の下の内訳へ重ねて出さない。
assert.ok(!words.items.some(item => item.type === 'sub'));
assert.strictEqual(play.total.amount, 24);   // 打の16と、出血氾濫の8
""")


def test_effects_of_one_run_are_matched_by_name():
    """1回の処理で起きた効果は先にまとめて届く。値と数字は、それぞれの帯へ付ける。"""
    _run(PLAN, r"""
const { words } = step([blow(1, 7), damage(7, 93), effect(0), effect(1), effect(2), effect(3), status('出血', 3), status('破裂', 2),
  damage(5, 88, { source: 'rupture', name: '破裂爆発' }), damage(4, 84, { source: 'extra', name: '荊棘飛散', timing: 'HIT' }), damage(2, 82, { source: 'fissure' })],
  [grant('出血', 3), grant('破裂', 2), fire('破裂爆発', 'W-03'), fire('荊棘飛散', 'W-09', 'a')], { dice: [6] });
assert.deepStrictEqual(words.chips[1].map(told), [['grant', '出血', 'HIT', 3], ['grant', '破裂', 'HIT', 2], ['burst', '破裂爆発', 'HIT', 5], ['burst', '荊棘飛散', 'HIT', 4]]);
assert.deepStrictEqual(words.items.filter(item => item.type === 'sub').map(item => [item.source, item.amount]), [['fissure', 2]]);
assert.deepStrictEqual(words.tracks[1].map(t => [t.name, t.rows.at(-1).value]), [['出血', 3], ['破裂', 2]]);
""")


def test_feet_follow_the_record_and_cost_is_silent():
    _run(PLAN, r"""
const { words } = step([blow(1, 7), damage(7, 93), status('出血', 0), { ...status('FP', 6, 'a'), timing: undefined }], [],
  { dice: [6], states: { 出血: 4 }, used: [{ ...status('FP', 3, 'a'), timing: undefined }, buff('加速', { target: 'a', harmful: false, timing: 'PRE_MATCH' })] });
assert.deepStrictEqual(words.tracks[1].map(t => [t.name, t.rows.map(r => r.value)]), [['出血', [4, 0]]]);
assert.deepStrictEqual(words.tracks[0].map(t => [t.name, t.rows.map(r => r.value)]), [['FP', [3, 6]]]);
assert.deepStrictEqual(words.chips.map(list => list.map(told)), [[['buff', '加速', 'PRE_MATCH', 0]], []]);
assert.ok(!step([blow(1, 7), damage(7, 93), effect(0)], [fire('混乱', 'W-10')], { dice: [6] }).words.chips[1].length);   // 付与の出来事で出す
""")


def test_hp_cost_is_not_told_as_damage():
    _run(PLAN, r"""
const pay = damage(5, 95, { target: 'a', source: 'extra' }), hurt = { ...pay, timing: 'PRE_MATCH' }, hit = [blow(1, 7), damage(7, 93), blow(2, 8), damage(8, 85)];
assert.ok(!step(hit, [], { used: [pay] }).words.items.some(item => item.type === 'sub'));
// 使用時効果で受けた分は、最初の命中まで見せる。
const { play } = step(hit, [], { used: [hurt] }), seen = f => numbersAt(play, f).filter(item => item.type === 'sub').length;
assert.deepStrictEqual([seen(play.beats[0].hit - 12), seen(play.beats[0].hit + 1)], [1, 0]);
""")


def test_only_steps_with_words_get_longer():
    _run(PLAN, r"""
const hit = [blow(1, 7), damage(7, 93)], many = [effect(0), effect(1), effect(2), buff('減速'), buff('挑発')];
const fired = [grant('出血', 1), fire('出血氾濫', 'W-01'), fire('破裂爆発', 'W-03')];
for (const scene of ['duel', 'wide']) {
  const [plain, full] = [step(hit, [], { dice: [6], scene }), step([...hit, ...many], fired, { dice: [6], scene })];
  assert.strictEqual(step([...hit, status('MP', 3)], [], { dice: [6], scene }).play.back, plain.play.back);
  assert.ok(full.play.back > plain.play.back);
  const last = Math.max(...full.words.chips[1].map(chip => chip.at));
  assert.ok(full.play.back - last >= 36, `${scene} ${full.play.back - last}`);
}
""")


def test_at_most_four_bands_stay():
    _run(PLAN, r"""
const names = ['減速', '挑発', '震盪', '行動不能', '出血遷延', '加速'], { time, words } = step([blow(1, 7), damage(7, 93), ...names.map(name => buff(name))], [], { dice: [6] });
const chips = words.chips[1]; assert.strictEqual(chips.length, 6); assert.strictEqual(SHOWN, 4);
const s = frameAt(time, chips.at(-1).at + 20), pile = pileOf(s, 1);
assert.deepStrictEqual(pile.rows.filter(row => row.alpha > 0).map(row => row.chip.name), names.slice(2));
assert.ok(pile.rows.at(-1).y < s.desk);
const ys = pile.rows.map(row => row.y); assert.deepStrictEqual(ys, ys.toSorted((a, b) => a - b));
""")


def test_old_records_without_the_new_items_still_play():
    _run(PLAN, r"""
for (const { exchange } of steps) {
  const { time } = roundOf([{ exchange }], lanes);
  for (let f = 0; f < time.end; f += 9) frameAt(time, f);
}
const { words } = step([blow(1, 7), damage(7, 93), { type: 'effect', index: 0 }, { ...status('出血', 2), timing: undefined }], [grant('出血', 2)], { dice: [6] });
assert.deepStrictEqual(words.chips[1].map(told), [['grant', '出血', undefined, 2]]);
""")
