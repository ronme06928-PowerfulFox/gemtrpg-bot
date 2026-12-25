"""キャラ詳細の中身。盤面の詳細と、探索などで開く窓が同じ物を読む（計画73 73-6）。"""

from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SETUP = r"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.window = globalThis;
globalThis.currentRoomName = 'room';
vm.runInThisContext(fs.readFileSync('static/js/common/speed_range.js', 'utf8'));
vm.runInThisContext(fs.readFileSync('static/js/common/character_parts.js', 'utf8'));
window.formatGlossaryMarkupToHTML = text => String(text);
window.CatalogSkillNotes = { correctionOf: () => null };
window.HiddenPassiveFx = { cover: () => '<i>？？？</i>', newThisRound: () => false, observe() {} };
window.allPassiveData = { 'Pa-01': { name: '不屈', description: '倒れにくい' }, 'Pa-09': { name: '真の姿' } };
window.radianceSkillData = {};
const skill = (name, row = {}) => ({ 'デフォルト名称': name, '分類': '物理', '距離': '近接', '属性': '斬撃', 'チャットパレット': '3+1d6【X 名】', tags: [], ...row });
window.allSkillData = { 'P-1': skill('横振り'), 'P-2': skill('秘剣'), 'P-3': skill('借り物') };
const char = (row = {}) => ({ id: 'a', name: '剣士', type: 'ally', hp: 20, maxHp: 30, mp: 5, maxMp: 8, commands: '3+1d6【P-1 横なぎ】\n【P-2 秘剣】\n【P-3 借り物】',
  hidden_skills: ['P-2'], granted_skills: [{ skill_id: 'P-3', mode: 'uses', remaining_uses: 2 }],
  params: [{ label: '筋力', value: 7 }, { label: '速度', value: 9 }, { label: '五感', value: 3 }], states: [], special_buffs: [], SPassive: ['Pa-01'], ...row });
const as = role => { window.currentUserAttribute = role; };
"""


def run(script):
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + script], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr


def test_hidden_skills_are_listed_only_for_the_gm():
    run(r"""
const names = () => characterSkills(char()).map(row => row.name);
as('Player');
assert.deepEqual(names(), ['横なぎ', '借り物'], '持ち主でも、伏せた技は出さない');
as('GM');
assert.deepEqual(names(), ['横なぎ', '秘剣', '借り物']);
const [, secret, borrowed] = characterSkills(char());
assert.equal(secret.hidden, true);
assert.deepEqual(borrowed.granted, { mode: 'uses', remaining_rounds: null, remaining_uses: 2 });
""")


def test_buffs_keep_rounds_counts_delays_and_drop_what_passives_already_show():
    run(r"""
const rows = characterBuffs(char({ is_summoned: true, summon_duration_mode: 'duration_rounds', remaining_summon_rounds: 2, special_buffs: [
  { name: '剛力', buff_id: 'Bu-1', lasting: 3, count: 2, delay: 1, description: '威力+{{value}}', value: 4 },
  { name: '亀裂_R1', buff_id: 'Bu-Fissure', lasting: 1, count: 2 }, { name: '亀裂_R2', buff_id: 'Bu-Fissure', lasting: 2, count: 1 },
  { name: '不屈_x', passive_id: 'Pa-01' }, { name: '凝魔', buff_id: 'Bu-31', variant: 'blood_plasma', count: 5, lasting: -1 }],
  states: [{ name: '亀裂', value: 3 }] }));
assert.deepEqual(rows.map(row => row.name), ['召喚継続', '剛力', '亀裂']);
assert.deepEqual(rows[0].badges.map(row => row.text), ['残り2R']);
assert.deepEqual(rows[1].badges.filter(row => row.kind !== 'source').map(row => row.text), ['残り3R', '残2回', '発動まで1R']);
assert.equal(rows[1].description, '威力+4');
assert.deepEqual([rows[2].fissure.total, rows[2].fissure.rows.length], [3, 2]);
""")


def test_active_gyoma_and_chikuryoku_are_counted_with_the_states():
    run(r"""
const { stateList } = await import('./static/js/battle/board/detail.js');
const who = char({ states: [{ name: '出血', value: 4 }], special_buffs: [
  { name: '凝魔', buff_id: 'Bu-31', variant: 'blood_plasma', count: 5, lasting: -1, description: '血になる' },
  { name: '蓄力', buff_id: 'Bu-30', data: { count: 3 }, lasting: 2 },
  { name: '蓄力', buff_id: 'Bu-30', count: 2, delay: 1 }, { name: '剛力', lasting: 2 }] });
assert.deepEqual(characterStates(who).map(row => [row.name, row.value]), [['出血', 4], ['凝魔-血漿', 5], ['蓄力', 3]]);
assert.deepEqual(characterStates(who)[2].badges.map(row => row.text), ['残り2R']);
assert.deepEqual(characterBuffs(who).map(row => row.name), ['蓄力', '剛力'], '発動を待っている分はバフの欄に残す');
const [states, buffs] = stateList(who).split('<h3>バフ</h3>');
for (const text of ['凝魔-血漿', '/static/images/gyoma-plasma.svg', '<em>5</em>', '血になる', '/static/images/chikuryoku.svg', '残り2R']) assert.ok(states.includes(text), text);
assert.ok(!buffs.includes('凝魔') && buffs.includes('発動まで1R'));
""")


def test_states_tags_and_parameters_are_read_once_for_both_screens():
    run(r"""
assert.deepEqual(characterStates(char({ states: [{ name: 'FP', value: 3 }, { name: '出血', value: 4 }, { name: '荊棘', value: 0 }] })), [{ name: '出血', value: 4 }]);
assert.deepEqual(characterTags({ tag_ids: ['人間', '人間', '剣士'], disabled_tag_ids: ['剣士', '無い'] }), [{ id: '人間', disabled: false }, { id: '剣士', disabled: true }]);
const read = characterParam(char());
assert.deepEqual([read('筋力'), read('敏捷'), read('隠密')], [7, 9, 0]);
assert.equal(characterParam({ params: { 筋力: 2 } })('筋力'), 2);
""")


def test_board_tabs_show_the_same_things_as_the_window_and_mark_declared_skills():
    run(r"""
const { passiveTab, skillTab, statusTab, stateList } = await import('./static/js/battle/board/detail.js');
const who = char({ hidden_passive_count: 2 }), foe = char({ id: 'b', name: '番兵', type: 'enemy' });
const slot = (actor_id, team, initiative) => ({ actor_id, team, initiative, index_in_actor: 0 });
const state = { phase: 'select', characters: [who, foe], declare: {}, slots: { s1: slot('a', 'ally', 5), s2: slot('b', 'enemy', 3) },
  intents: { s1: { skill_id: 'P-1', target: { type: 'single_slot', slot_id: 's2' }, committed: true }, s2: { skill_id: 'P-2', target: { type: 'single_slot', slot_id: 's1' } } } };
as('Player');
let html = skillTab(state, who);
assert.ok(html.includes('横なぎ') && html.includes('data-skill="P-1"') && html.includes('4–9'));
assert.ok(!html.includes('秘剣') && !html.includes('P-2') && !html.includes('公開'));
assert.match(html, /kit-speeds"><b>5<\/b>/);
assert.ok(html.includes('付与') && html.includes('残り2回'));
html = statusTab(state, foe);
assert.ok(html.includes('非公開') && !html.includes('秘剣'), '伏せた技の名前は、宣言の欄にも出さない');
assert.ok(statusTab(state, who).includes('横なぎ') && statusTab(state, who).includes('番兵'));
for (const text of ['筋力', '速度範囲', '五感', '探索技能']) assert.ok(statusTab(state, who).includes(text), text);
assert.ok(!statusTab({ ...state, phase: 'resolve_single' }, who).includes('速度と宣言'));
assert.equal(passiveTab(who).match(/？？？/g).length, 2);
as('GM');
html = skillTab(state, who);
assert.ok(html.includes('秘剣') && html.includes('data-public="P-2"') && html.includes('data-public="P-1" checked'));

const states = stateList(char({ name: '<b>', states: [{ name: '亀裂', value: 3 }, { name: '出血', value: 2 }],
  special_buffs: [{ name: '亀裂_R1', buff_id: 'Bu-Fissure', lasting: 1, count: 1 }, { name: '剛力', lasting: 2, description: '強い' }] }));
for (const text of ['出血', '残りラウンド', '期限なし', '剛力', '残り2R', '強い']) assert.ok(states.includes(text), text);
assert.equal(states.match(/亀裂_R|<h3><b>/), null);
assert.ok(stateList(char()).includes('状態はありません'));
""")


def test_transparent_places_of_a_portrait_are_not_the_piece():
    run(r"""
const { pixelAt } = await import('./static/js/battle/board/piece.js');
const box = { left: 100, top: 50, width: 100, height: 200 };
assert.deepEqual(pixelAt(box, 400, 800, 150, 150), [200, 400]);
// 横に広い絵は、幅に収めて下にそろえてある。上の余りは絵ではない。
assert.equal(pixelAt(box, 800, 800, 150, 100), null);
assert.deepEqual(pixelAt(box, 800, 800, 150, 200), [400, 400]);
assert.equal(pixelAt(box, 400, 800, 90, 150), null);
""")
