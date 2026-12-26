"""手札からの宣言の決まりと、選択の状態（計画73 73-5）。"""

from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]

# a1・a2 は自分のリュカ、b1 はほかの人のミレイ、x1・x2 は敵、r1 は行動しない敵。
SETUP = r"""
import assert from 'node:assert/strict';
const SKILLS = {
  slash: { 'デフォルト名称': '横振り', '分類': '物理', '距離': '近接', '属性': '斬撃', '基礎威力': '8', 'チャットパレット': '8+1d6 【slash 横振り】', '発動時効果': '([[W-01|出血]])を5付与' },
  moon: { 'デフォルト名称': '月影斬り', '分類': '魔法', '距離': '遠隔', '属性': '斬撃', '基礎威力': '9', 'チャットパレット': '9+1d6-1 【moon 月影斬り】', cost: [{ type: 'MP', value: 5 }, { type: 'FP', value: 1 }] },
  wave: { 'デフォルト名称': '紅蓮の波', '分類': '魔法', '距離': '広域-個別', '属性': '打撃', '基礎威力': '7', 'チャットパレット': '7+1d4 【wave 紅蓮の波】' },
  light: { 'デフォルト名称': '癒しの光', '分類': '補助', 'チャットパレット': '0+0 【light 癒しの光】', target_scope: 'ally', tags: ['非ダメージ'] },
  breath: { 'デフォルト名称': '深呼吸', '分類': '補助', 'チャットパレット': '0+0 【breath 深呼吸】', tags: ['自己対象', '非ダメージ'] },
  flash: { 'デフォルト名称': '輝き', '分類': '補助', tags: ['即時発動'] },
  'SYS-STRUGGLE': { 'デフォルト名称': 'もがく', '分類': '物理', 'チャットパレット': '1d4' },
};
globalThis.catalogNoCorrectionNotes = {};
globalThis.window = { allSkillData: SKILLS, currentUserAttribute: 'Player', canControlCharacter: id => id === 'lyca' };
(0, eval)((await import('node:fs')).readFileSync('static/js/master_data/skill_notes.js', 'utf8'));
const slot = (actor_id, team, initiative, rest = {}) => ({ actor_id, team, initiative, ...rest });
const STATE = () => ({
  room_id: 'room', battle_id: 'battle', round: 1, phase: 'select', redirects: [], intents: {},
  characters: [
    { id: 'lyca', name: 'リュカ', type: 'ally', hp: 30, mp: 9, states: [{ name: 'FP', value: 2 }], params: [{ label: '魔法補正', value: '2' }],
      commands: '8+1d6 【slash 旋風】\n【moon 月影斬り】【wave 紅蓮の波】【light 癒しの光】【breath 深呼吸】【flash 輝き】【unknown 謎】【slash 二度目】' },
    { id: 'mire', name: 'ミレイ', type: 'ally', hp: 20, mp: 30, states: [], params: [], commands: '【slash 横振り】' },
    { id: 'guard', name: '番兵', type: 'enemy', hp: 40, mp: 10, states: [], params: [], commands: '' },
    { id: 'rock', name: '岩', type: 'enemy', hp: 40, mp: 0, states: [], params: [], commands: '' },
  ],
  slots: { a1: slot('lyca', 'ally', 8), a2: slot('lyca', 'ally', 12), b1: slot('mire', 'ally', 10),
    x1: slot('guard', 'enemy', 7), x2: slot('guard', 'enemy', 3), r1: slot('rock', 'enemy', null, { target_only: true, source_disabled: true }) },
});
const committed = (skill_id, target, rest = {}) => ({ skill_id, committed: true,
  target: typeof target === 'string' ? { type: 'single_slot', slot_id: target } : target, ...rest });
"""

# 送った通信を sent に集め、サーバーの返事は reply で返す。
DECLARATION = r"""
const { store } = await import('./static/js/battle/core/BattleStore.js');
const { Declaration } = await import('./static/js/battle/board/declaration.js');
const sent = [];
const socket = {
  sendIntentPreview: (room, battle, slot, skill, target) => sent.push(['preview', slot, skill, target]),
  sendIntentCommit: (room, battle, slot, skill, target) => sent.push(['commit', slot, skill, target]),
  sendIntentUncommit: (room, battle, slot) => sent.push(['uncommit', slot]),
};
store.initialize(STATE());
const heard = [];
const declaration = new Declaration(store, socket, name => heard.push(name));
const reply = (intents, slots = store.state.slots) => store.applyBattleState({ ...STATE(), slots,
  intents: { ...store.state.intents, ...intents } });
const now = () => { const { source, skillId, targetSlotId, committed, draft } = declaration.current(); return [source, skillId, targetSlotId, committed, draft]; };
const last = () => sent.at(-1);
const at = slot_id => ({ type: 'single_slot', slot_id });
"""


def run(script, setup=SETUP):
    result = subprocess.run(["node", "--input-type=module", "-e", setup + script],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr


def test_candidates_follow_the_palette_and_fall_back_to_struggle():
    run(r"""
const { candidates } = await import('./static/js/battle/core/declare_rules.js');
const [lyca, , guard] = STATE().characters;
assert.deepEqual(candidates(lyca), [{ id: 'slash', name: '旋風' }, { id: 'moon', name: '月影斬り' },
  { id: 'wave', name: '紅蓮の波' }, { id: 'light', name: '癒しの光' }, { id: 'breath', name: '深呼吸' }]);
assert.deepEqual(candidates(guard), [{ id: 'SYS-STRUGGLE', name: 'もがく' }]);
assert.deepEqual(candidates(null), [{ id: 'SYS-STRUGGLE', name: 'もがく' }]);
""")


def test_targets_follow_the_skill_and_the_redirect_lock():
    run(r"""
const { accepts, payload, targetTypeOf } = await import('./static/js/battle/core/declare_rules.js');
const state = STATE();
const reach = skill => Object.keys(state.slots).filter(id => accepts(state, 'a1', id, skill));
assert.deepEqual(reach('slash'), ['x1', 'x2', 'r1'], '行動しない敵も攻撃できる');
assert.deepEqual(reach('light'), ['b1'], '自分の別の枠は味方対象に含めない');
assert.deepEqual(reach(null), ['b1', 'x1', 'x2', 'r1'], '技が未定なら誰でも先に選べる');
for (const skill of ['wave', 'breath']) assert.deepEqual(reach(skill), []);
state.slots.x2.disabled = true;
assert.deepEqual(reach('slash'), ['x1', 'r1']);
Object.assign(state.slots.a1, { locked_target: true, locked_by_slot: 'x1' });
assert.deepEqual(reach('slash'), ['x1']);
assert.deepEqual(reach(null), ['x1']);
assert.deepEqual(reach('light'), ['b1'], '引き寄せは敵を狙う技だけに効く');

assert.equal(targetTypeOf('wave'), 'mass_individual');
assert.deepEqual(payload(state, 'a1', 'wave', null), { type: 'mass_individual', slot_id: null });
assert.deepEqual(payload(state, 'a1', 'breath', null), { type: 'single_slot', slot_id: 'a1' });
assert.deepEqual(payload(state, 'a1', 'slash', 'x1'), { type: 'single_slot', slot_id: 'x1' });
for (const args of [['slash', null], ['slash', 'b1'], [null, 'x1']]) assert.equal(payload(state, 'a1', ...args), null);
""")


def test_costs_shortage_and_the_rest_after_other_slots():
    run(r"""
const { blocked, costs, estimate, resource } = await import('./static/js/battle/core/declare_rules.js');
const state = STATE(), lyca = state.characters[0];
assert.deepEqual(costs('moon'), [['FP', 1], ['MP', 5]], 'FP・MP・HPの順');
assert.deepEqual(costs('slash'), []);
assert.equal(resource(lyca, 'FP'), 2);
assert.equal(blocked(state, 'a1', 'moon'), '');
lyca.mp = 3; lyca.states = [];
assert.equal(blocked(state, 'a1', 'moon'), '不足 FP 1・MP 2');
lyca.mp = 9; lyca.states = [{ name: 'FP', value: 2 }];

// 同じ人の確定済みの分を引く。押せるかどうかはその技だけで決める。
state.intents.a2 = committed('moon', 'x1');
assert.deepEqual(estimate(state, 'a1', 'MP', 'moon'), { now: 9, left: -1 });
assert.deepEqual(estimate(state, 'a1', 'MP', null), { now: 9, left: 4 });
assert.equal(blocked(state, 'a1', 'moon'), '');
state.intents.a2.effective_cost = [{ type: 'MP', value: 8 }];
assert.equal(estimate(state, 'a1', 'MP', null).left, 1);
assert.equal(estimate(state, 'b1', 'MP', null).left, 30, 'ほかの人には効かない');

state.usableSkillIds = { a1: ['slash'] };
assert.equal(blocked(state, 'a1', 'moon'), '封印中');
assert.equal(blocked(state, 'a1', 'slash'), '');
""")


def test_power_range_reads_the_actor():
    run(r"""
const { power } = await import('./static/js/battle/core/declare_rules.js');
const lyca = STATE().characters[0];
assert.deepEqual(power(lyca, 'slash'), [9, 14]);
assert.deepEqual(power(lyca, 'moon'), [9, 16], '魔法補正2を①の面数に足し、-1 を引く');
assert.equal(power(lyca, 'light'), null, 'ダメージを与えない技は威力を出さない');
SKILLS.choice = { 'チャットパレット': '0', power_stat_choice: { params: ['筋力', '魔法補正'], tie_breaker: '筋力' } };
assert.deepEqual(power(lyca, 'choice'), [2, 2]);
SKILLS.dice = { '分類': '回避', '基礎威力': '3', 'ダイス威力': '+2d4' };
lyca.params.push({ label: '敏捷', value: '11' });
assert.deepEqual(power(lyca, 'dice'), [5, 13], '敏捷÷4は①だけに足す');
SKILLS.none = { '分類': '補助', 'チャットパレット': '0+0' };
assert.deepEqual(power(lyca, 'none'), [0, 0]);
""")


def test_every_candidate_is_searched_even_past_four_hundred():
    run(r"""
const { arrange, candidates } = await import('./static/js/battle/core/declare_rules.js');
const state = STATE();
for (let i = 0; i < 400; i++) SKILLS[`E${i}`] = { 'デフォルト名称': `連撃${i}`, '分類': '物理' };
SKILLS.last = { 'デフォルト名称': '最後の祈り', '分類': '補助', '発動時効果': '([[W-09|障壁]])を付与', target_scope: 'ally' };
state.characters[0].commands = [...Array(400).keys()].map(i => `【E${i} 連撃${i}】`).join('') + '【last 最後の祈り】';
const list = candidates(state.characters[0]);
assert.equal(list.length, 401);
const ids = filter => arrange(state, 'a1', list, filter).map(row => row.id);
assert.equal(ids({ target: 'b1' })[0], 'last', '選んだ対象に使える技が先');
assert.equal(ids({ target: 'b1' }).length, 401, '使えない技も後ろに残す');
assert.deepEqual(ids({ target: 'b1', only: true }), ['last']);
for (const key of ['祈り', 'LAST', '障壁', '味方']) assert.deepEqual(ids({ key }), ['last'], key);
assert.deepEqual(ids({ category: '補助' }), ['last']);
assert.deepEqual(ids({ key: 'W-09' }), [], '用語の記号は探さない');
assert.equal(ids({})[0], 'E0');
""")


def test_only_own_active_slots_can_be_used():
    run(r"""
const { canUse } = await import('./static/js/battle/core/declare_rules.js');
const state = STATE();
const usable = () => Object.keys(state.slots).filter(id => canUse(state, id));
assert.deepEqual(usable(), ['a1', 'a2']);
state.slots.a1.status = 'cancelled';
assert.deepEqual(usable(), ['a2']);
window.currentUserAttribute = 'GM';
assert.deepEqual(usable(), ['a2', 'b1', 'x1', 'x2']);
state.play_mode = 'hollow'; window.currentUserAttribute = 'Player';
window.HollowParty = { canControlCharacter: (id, given) => given === state && id === 'mire' };
assert.deepEqual(usable(), ['b1']);
""")


def test_a_new_declaration_is_committed_when_skill_and_target_meet_in_either_order():
    run(r"""
declaration.press('a1');
assert.deepEqual(now(), ['a1', null, null, false, false]);
assert.deepEqual(sent, [], '枠を選んだだけでは何も送らない');
declaration.choose('slash');
assert.deepEqual(last(), ['preview', 'a1', 'slash', { type: 'none', slot_id: null }]);
declaration.press('x1');
assert.deepEqual(last(), ['commit', 'a1', 'slash', at('x1')]);
assert.deepEqual(now(), ['a1', 'slash', 'x1', false, true], '返事が届くまで下書きで描く');
reply({ a1: committed('slash', 'x1') });
assert.deepEqual(now(), ['a1', 'slash', 'x1', true, false]);

declaration.press('a2');
declaration.press('x2');
assert.deepEqual(last(), ['preview', 'a2', null, at('x2')]);
declaration.choose('slash');
assert.deepEqual(last(), ['commit', 'a2', 'slash', at('x2')]);

// 広域と自身対象は、技を押した時にそろう。
reply({ a2: { skill_id: null, target: { type: 'none' }, committed: false } });
declaration.select('a2');
declaration.choose('wave');
assert.deepEqual(last(), ['commit', 'a2', 'wave', { type: 'mass_individual', slot_id: null }]);
declaration.select('a2');
declaration.choose('breath');
assert.deepEqual(last(), ['commit', 'a2', 'breath', at('a2')]);
""", SETUP + DECLARATION)


def test_a_committed_slot_changes_only_after_confirming():
    run(r"""
reply({ a1: committed('slash', 'x1') });
declaration.press('a1');
const count = sent.length;
declaration.choose('moon');
assert.equal(sent.length, count, '確定済みの変更は自動で送らない');
assert.deepEqual(now(), ['a1', 'moon', 'x1', true, true]);
assert.deepEqual(declaration.actions(), { commit: '変更を確定', cancel: '編集を中止', uncommit: false, next: 'a2' });
declaration.choose('slash');
assert.equal(declaration.current().draft, false, '元に戻したら下書きではない');
declaration.choose('moon');
declaration.cancel();
assert.deepEqual(now(), ['a1', 'slash', 'x1', true, false]);
declaration.press('x2');
declaration.commit();
assert.deepEqual(last(), ['commit', 'a1', 'slash', at('x2')]);
reply({ a1: committed('slash', 'x2') });

// 取消した内容は残り、そのまま戻せる。
assert.deepEqual(declaration.actions(), { commit: '', cancel: '', uncommit: true, next: 'a2' });
declaration.uncommit();
assert.deepEqual(last(), ['uncommit', 'a1']);
reply({ a1: { ...committed('slash', 'x2'), committed: false } });
assert.deepEqual(now(), ['a1', 'slash', 'x2', false, false]);
assert.equal(declaration.actions().commit, '宣言を確定');
declaration.commit();
assert.deepEqual(last(), ['commit', 'a1', 'slash', at('x2')]);
""", SETUP + DECLARATION)


def test_changing_to_a_target_that_does_not_fit_releases_the_skill():
    run(r"""
declaration.select('a1');
declaration.choose('light');
declaration.aim('x1');
assert.deepEqual(now(), ['a1', null, 'x1', false, true]);
assert.match(declaration.notice, /技を解除/);
assert.deepEqual(last(), ['preview', 'a1', null, at('x1')]);
declaration.choose('light');
assert.deepEqual(now(), ['a1', 'light', null, false, true], '対象の方を外す');
declaration.press('b1');
assert.deepEqual(last(), ['commit', 'a1', 'light', at('b1')]);
""", SETUP + DECLARATION)


def test_a_locked_slot_only_answers_the_enemy_who_locked_it():
    run(r"""
const slots = STATE().slots;
Object.assign(slots.a1, { locked_target: true, locked_by_slot: 'x1' });
reply({ a1: { skill_id: null, target: at('x1'), committed: false } }, slots);
declaration.press('a1');
assert.deepEqual(now(), ['a1', null, 'x1', false, false]);
declaration.press('x2');
assert.deepEqual(now(), ['a1', null, 'x1', false, false]);
assert.match(declaration.notice, /番兵.*固定/);
declaration.choose('slash');
assert.deepEqual(last(), ['commit', 'a1', 'slash', at('x1')]);

// 下書きの途中で固定された時も、固定の相手へ向ける。
reply({ a1: committed('slash', 'x1') }, STATE().slots);
declaration.press('x2');
assert.equal(declaration.current().targetSlotId, 'x2');
reply({}, slots);
assert.equal(declaration.current().targetSlotId, 'x1');
""", SETUP + DECLARATION)


def test_drafts_survive_other_declarations_and_errors():
    run(r"""
declaration.press('a1');
declaration.choose('slash');
reply({ b1: committed('slash', 'x1'), a1: { skill_id: 'slash', target: { type: 'none' }, committed: false } });
store.setState({ characters: STATE().characters });
assert.deepEqual(now(), ['a1', 'slash', null, false, false]);
assert.equal(declaration.actions().cancel, '選択を解除');
declaration.press('x1');
store.setBattleError('MPが足りません');
assert.deepEqual(now(), ['a1', 'slash', 'x1', false, true]);
assert.equal(declaration.actions().commit, '宣言を確定', '拒否されたら送り直せる');
declaration.cancel();
assert.deepEqual(last(), ['preview', 'a1', null, { type: 'none', slot_id: null }], '見せていた狙いを消す');
assert.deepEqual(now(), ['a1', null, null, false, true]);
reply({ a1: { skill_id: null, target: { type: 'none' }, committed: false } });
assert.deepEqual(now(), ['a1', null, null, false, false]);
""", SETUP + DECLARATION)


def test_the_server_result_wins_after_a_commit():
    run(r"""
declaration.press('a1');
declaration.choose('slash');
declaration.press('x2');
const slots = STATE().slots;
Object.assign(slots.a1, { locked_target: true, locked_by_slot: 'x1' });
reply({ a1: committed('slash', 'x1') }, slots);
assert.deepEqual(now(), ['a1', 'slash', 'x1', true, false], '引き寄せられた結果で描く');
""", SETUP + DECLARATION)


def test_unusable_skills_and_other_peoples_slots_are_refused():
    run(r"""
declaration.press('b1');
assert.equal(declaration.current().source, null);
declaration.press('x1');
assert.equal(declaration.current().source, null);
declaration.press('a1');
store.applyBattleState({ ...STATE(), usable_skill_ids: { a1: ['slash'] } });
declaration.choose('moon');
assert.deepEqual(now(), ['a1', null, null, false, false]);
assert.match(declaration.notice, /封印中/);
declaration.press('a2');
assert.equal(declaration.current().source, 'a2', '自分の別の枠へ移る');
store.setState({ phase: 'resolve_single' });
declaration.press('a1');
assert.equal(declaration.current().source, null, '選択フェーズ以外は選べない');
assert.deepEqual(sent, []);
""", SETUP + DECLARATION)


def test_a_player_starts_the_round_on_the_fastest_open_slot():
    run(r"""
declaration.open();
assert.equal(declaration.current().source, 'a2');
declaration.press('a1');
declaration.open();
assert.equal(declaration.current().source, 'a1', '同じラウンドでは選び直さない');
reply({ a2: committed('slash', 'x1') });
store.setRoundStarted({ ...STATE(), round: 2 });
assert.equal(declaration.current().source, null);
declaration.open();
assert.equal(declaration.current().source, 'a2');
assert.equal(declaration.actions().next, 'a1');

window.currentUserAttribute = 'GM';
store.setRoundStarted({ ...STATE(), round: 3 });
declaration.open();
assert.equal(declaration.current().source, null, 'GMの分は勝手に開かない');
assert.equal(declaration.actions().next, 'a2');

// GMは、確定した枠を選んでいる時に別の枠を押すと、その枠の手札へ移る。
declaration.press('a1');
reply({ a1: committed('slash', 'x1') });
declaration.press('x1');
assert.equal(declaration.current().source, 'x1');
""", SETUP + DECLARATION)


def test_arrows_and_canopy_read_the_draft_only_while_editing():
    run(r"""
const { readIntents } = await import('./static/js/battle/board/arrow_graph.js');
const { pairing } = await import('./static/js/battle/board/pairing.js');
reply({ a1: committed('slash', 'x1') });
declaration.press('a1');
assert.equal(readIntents(store.state).get('a1').isLocalOverlay, false);
declaration.press('x2');
assert.deepEqual([readIntents(store.state).get('a1').targetSlotId, readIntents(store.state).get('a1').isLocalOverlay], ['x2', true]);
assert.deepEqual(pairing(store.state, null), { ally: 'a1', enemy: 'x2', kind: 'draft', attacker: 'a1' });
declaration.cancel();
assert.equal(pairing(store.state, null).kind, 'single');
""", SETUP + DECLARATION)


def test_each_operation_is_heard_once():
    run(r"""
const listen = (name, run) => { heard.length = 0; run(); assert.deepEqual(heard, name ? [name] : [], String(run)); };
declaration.open(); assert.deepEqual(heard, []);   // 自動で開いた枠は鳴らさない
listen('', () => declaration.press('a1'));
listen('pick', () => declaration.choose('slash'));
listen('commit', () => declaration.press('x1'));   // そろった時は、確定だけを鳴らす
reply({ a1: committed('slash', 'x1') });
listen('', () => declaration.choose('slash'));     // 確定済みの同じ技
listen('aim', () => declaration.press('x2'));      // 確定済みの物を変えた時は、まだ送らない
listen('commit', () => declaration.commit());
reply({ a1: committed('slash', 'x2') });
listen('pick', () => declaration.choose('breath'));
listen('cancel', () => declaration.cancel());
listen('cancel', () => declaration.uncommit());
reply({ a1: { ...committed('slash', 'x2'), committed: false } });
listen('', () => declaration.uncommit());

listen('', () => declaration.select('a2'));
listen('aim', () => declaration.press('x1'));      // 相手から先に選ぶ
listen('commit', () => declaration.choose('slash'));
reply({ a2: committed('slash', 'x1') });
listen('commit', () => { declaration.uncommit(); heard.length = 0; reply({ a2: { skill_id: null, target: { type: 'none' }, committed: false } }); declaration.choose('wave'); });
""", SETUP + DECLARATION)


def test_a_refused_operation_is_heard_with_its_notice():
    run(r"""
declaration.press('a1');
store.applyBattleState({ ...STATE(), usable_skill_ids: { a1: ['slash'] } });
declaration.choose('moon');
assert.deepEqual(heard, ['deny']);
const slots = STATE().slots;
Object.assign(slots.a1, { locked_target: true, locked_by_slot: 'x1' });
reply({}, slots);
heard.length = 0; declaration.press('x2');
assert.match(declaration.notice, /固定/);
assert.deepEqual(heard, ['deny']);
""", SETUP + DECLARATION)
