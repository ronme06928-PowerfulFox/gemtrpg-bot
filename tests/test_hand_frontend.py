"""手札の並べ方・案内・即時発動とアイテムの一覧（計画73 73-5）。"""

from pathlib import Path

from tests.test_declare_frontend import SETUP, run

ROOT = Path(__file__).resolve().parents[1]


def test_the_fan_shows_four_to_eight_cards_without_leaving_the_room():
    run(r"""
const { fan, fanSize } = await import('./static/js/battle/board/hand.js');
assert.deepEqual([0, 560, 700, 900, 1120, 2000].map(room => fanSize(room)), [4, 4, 5, 6, 8, 8]);
for (const room of [560, 700, 900, 1120, 1600]) {
  const cards = fan(fanSize(room), room);
  assert.ok(cards[0].left >= -.01 && cards.at(-1).left + 136 <= room + .01, `${room}`);
  for (let i = 1; i < cards.length; i++) assert.ok(cards[i].left - cards[i - 1].left >= 136, '札どうしは重ねない');
  assert.equal(cards[0].turn, -cards.at(-1).turn);
}
assert.deepEqual(fan(1, 900), [{ left: 382, turn: 0, drop: 0 }]);
""")


def test_the_note_tells_the_next_step():
    run(r"""
const { note } = await import('./static/js/battle/board/hand.js');
const of = (declare = {}, change = () => {}) => {
  const state = { ...STATE(), declare: { sourceSlotId: null, editing: false, sent: false, skillId: null, targetSlotId: null, notice: '', ...declare } };
  change(state);
  return note(state);
};
const own = { sourceSlotId: 'a1', editing: true };
assert.equal(of(), '自分の速度を押すと、手札が開きます');
assert.equal(of({}, state => { state.slots = { x1: state.slots.x1 }; }), '宣言できる速度がありません');
assert.equal(of({ sourceSlotId: 'a1' }), '技を選び、相手の速度を押す（ドラッグも可）');
assert.equal(of({ ...own, skillId: 'slash' }), '旋風　対象の速度を押す');
assert.equal(of({ ...own, skillId: 'light' }), '癒しの光　味方の速度を押す');
assert.equal(of({ ...own, targetSlotId: 'x1' }), '対象　番兵（速度 7）');
assert.equal(of({ ...own, targetSlotId: 'r1' }), '対象　岩');
assert.equal(of({ ...own, skillId: 'slash', targetSlotId: 'x1' }), '旋風　→　番兵（速度 7）');
assert.equal(of({ ...own, skillId: 'wave' }), '紅蓮の波　→　敵全体');
assert.equal(of({ ...own, skillId: 'breath' }), '深呼吸　→　自身');
assert.equal(of({ sourceSlotId: 'a1' }, state => { state.intents.a1 = committed('slash', 'x1'); }), '確定　旋風　→　番兵（速度 7）');
assert.equal(of({ sourceSlotId: 'a1' }, state => Object.assign(state.slots.a1, { locked_target: true, locked_by_slot: 'x1' })),
  '対象固定　番兵（速度 7）に応戦');
assert.equal(of({ ...own, notice: 'この技は使えません：封印中' }), 'この技は使えません：封印中');
""")


def test_supplies_list_what_my_placed_characters_can_use():
    run(r"""
const { instants, items, targetsOf } = await import('./static/js/battle/board/supplies.js');
SKILLS.flash.cost = [{ type: 'MP', value: 5 }];
const mine = id => ({ id, name: id, type: 'ally', hp: 10, mp: 3, maxHp: 10, states: [], commands: '【flash 光】【gem 加護】', owner: 'me' });
const chars = [{ ...mine('lyca'), mp: 9 }, mine('mire'), { ...mine('done'), flags: { immediate_action_used: true } },
  { ...mine('spent'), used_gem_protect_this_battle: true }, { ...mine('dead'), hp: 0 }, { ...mine('other'), owner: 'you' }];
Object.assign(window, {
  isOwnPlacedDockCharacter: char => char.owner === 'me',
  immediateSkillsFor: () => [{ id: 'flash', name: '光', tags: [] }, { id: 'gem', name: '加護', tags: ['宝石の加護'] }],
  isGemSkillSpent: (char, skill) => !!char.used_gem_protect_this_battle && skill.id === 'gem',
  allItemData: { potion: { name: '薬', description: '回復', effect: { target: 'single' } }, bomb: { name: '爆弾', effect: { target: 'all_enemies' } } },
});
SKILLS.gem = {};
const rows = instants(chars, 'mire');
assert.deepEqual(rows.map(row => [row.actor.id, row.id, row.reason]), [
  ['mire', 'flash', '不足 MP 2'], ['mire', 'gem', ''], ['lyca', 'flash', ''], ['lyca', 'gem', ''],
  ['done', 'flash', '使用済み'], ['done', 'gem', '使用済み'], ['spent', 'flash', '不足 MP 2']]);

chars[0].inventory = { potion: 2, bomb: 1, gone: 1, ether: 0 };
assert.deepEqual(items(chars, 'mire').map(row => [row.actor.id, row.id, row.count]), [['lyca', 'potion', 2], ['lyca', 'bomb', 1]]);
window.isPlacedCharacter = char => char.id !== 'other';
const all = [...chars, { id: 'foe', type: 'enemy', hp: 5 }, { id: 'fallen', type: 'enemy', hp: 0 }];
const [potion, bomb] = items(chars, null);
assert.deepEqual(targetsOf(potion, all), { choose: true, list: all.slice(0, 4) });
assert.deepEqual(targetsOf(bomb, all), { choose: false, list: [all[6]] });
""")


def test_the_hand_replaces_the_declare_panel_and_the_instant_window():
    html = (ROOT / "static/4_visual_battle.html").read_text(encoding="utf-8")
    stage = html[html.index('id="map-viewport"'):html.index('id="battle-bar"')]
    for part in ("battle-hand", "battle-page", "battle-library", "sr-resolve-confirm-btn", "visual-round-start-btn", "visual-round-end-btn"):
        assert stage.count(f'id="{part}"') == 1, part
    assert "declare-panel" not in html and "immediate-modal" not in html
    assert not (ROOT / "static/js/battle/components/DeclarePanel.js").exists()
    for folder in ("static/js", "static/css"):
        for path in (ROOT / folder).rglob("*.*"):
            if path.suffix in {".js", ".css"}:
                source = path.read_text(encoding="utf-8")
                assert "DeclarePanel" not in source and ".declare-panel" not in source, path
