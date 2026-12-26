"""解決の段は、どの種類でも盤面で見せる（計画73 73-8）。本物の処理が作った記録から時間割を組む。"""
import json
import subprocess
from pathlib import Path

import pytest

from tests.battle_table import Table, char, skill

ROOT = Path(__file__).resolve().parents[1]

SETUP = r"""
const assert = (await import('node:assert')).default, fs = await import('node:fs');
const { openingHp, playlist, sceneOf } = await import('./static/js/battle/duel/record.js');
const { castRow } = await import('./static/js/battle/duel/script.js');
const { buildTimeline, fellAt } = await import('./static/js/battle/duel/timeline.js');
const { frameAt } = await import('./static/js/battle/duel/frame.js');
const { formation } = await import('./static/js/battle/board/formation.js');
const { trace, looks } = JSON.parse(fs.readFileSync(0, 'utf8'));
const steps = playlist(trace), opening = openingHp(steps);
const count = side => looks.filter(p => p.type === side).length;
const seats = (width, height) => {
  const places = formation({ allies: count('ally'), enemies: count('enemy'), width, height });
  return looks.map(({ type, post }) => {
    const p = places.find(at => at.side === type && at.post === post);
    return [600 + (p.x + p.w / 2 - width / 2) * .9, p.y + p.portrait, p.portrait * 1.1];
  });
};
const people = looks.map(p => ({ id: p.id, name: p.id, side: p.type, max: 100, hp: opening[p.id] ?? p.hp }));
const sides = Object.fromEntries(looks.map(p => [p.id, p.type]));
const scenes = steps.map(({ row }) => sceneOf(row, sides));
const rows = steps.map(step => castRow(step, people, {}, { nameOf: () => '技', skillOf: () => ({ 距離: '近接' }) }));
const time = buildTimeline(rows, people, seats(1280, 480), seats(1280, 480));
const seconds = n => { const [from, to] = time.ranges.get(steps[n].index); return (to - from) / 60; };
"""


def _run(table, code):
    # 倒れた人は番号を失うので、盤面に出ていた時の番号（IDの2文字目）を使う。
    looks = [{"id": row["id"], "type": row["type"], "post": int(row["id"][1:]), "hp": row["hp"]} for row in table.chars.values()]
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + code], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=60, input=json.dumps({"trace": table.steps, "looks": looks}))
    assert result.returncode == 0, result.stderr


def _table(monkeypatch, allies, enemies, hp=100):
    row = [*(char(f"A{n}", "ally") for n in range(allies)), *(char(f"B{n}", "enemy", hp=hp) for n in range(enemies))]
    for person in row:
        person["post"] = int(person["id"][1:])
    return Table(monkeypatch, *row)


# どのコマも描けて、終わりの値が記録と同じになる。
EVERY = r"""
assert.strictEqual(time.ranges.size, steps.length);
let at = 0;
for (const { index } of steps) { const [from, to] = time.ranges.get(index); assert.strictEqual(from, at); assert.ok(to > from); at = to; }
for (let f = 0; f <= time.end; f += 5) {
  const s = frameAt(time, f);
  for (const a of s.actors) assert.ok([a.x, a.y, a.h, a.angle].every(Number.isFinite), JSON.stringify(a));
  assert.ok(s.camera.scale > 0 && s.present.every(Number.isFinite));
}
const done = frameAt(time, time.end);
for (const { id, hp } of looks) {
  const last = steps.flatMap(({ row: { exchange: e } }) => (e ? [...e.opening.events, ...e.events] : [])).findLast(e => e.target === id && 'hp_after' in e)?.hp_after;
  assert.strictEqual(done.hp[looks.findIndex(p => p.id === id)], last ?? opening[id] ?? hp, id);
}
"""


@pytest.mark.parametrize("kind", ["individual", "summation"])
def test_mass_against_ten_with_answers_plays_on_the_board(monkeypatch, kind):
    table = _table(monkeypatch, 4, 10, hp=12)
    table.mass("a", "A1", skill("rain", 4, [4]), kind, 9)
    for n in range(10):
        table.slot(f"b{n}", f"B{n}", skill(f"ans{n}", 1, [4, 4]), "a", 8 - n % 4)
        if n % 3:
            table.battle["intents"].pop(f"b{n}")
    table.run(*([3, 2, 4, 1] * 20))
    assert [step["kind"] for step in table.steps].count(f"mass_{kind}") == 10
    _run(table, EVERY + r"""
const mass = steps.map((s, n) => n).filter(n => steps[n].row.kind.startsWith('mass'));
const wide = steps[0].row.kind === 'mass_individual';
mass.forEach(n => assert.strictEqual(scenes[n], wide ? 'wide' : 'duel'));
if (wide) {
  // 誰も動かさず、応じない相手は1件2.2秒までで続ける。
  mass.forEach(n => assert.deepStrictEqual(time.matches[n].after, time.matches[n].before));
  mass.slice(1).filter(n => steps[n].row.resolution_kind === 'one_sided').forEach(n => assert.ok(seconds(n) < 2.2, `${n} ${seconds(n)}`));
  assert.deepStrictEqual(frameAt(time, time.matches[3].contact).camera, frameAt(time, time.matches[6].contact).camera);
}
""")


def test_support_never_looks_like_an_attack(monkeypatch):
    table = _table(monkeypatch, 2, 1)
    heal = {"timing": "HIT", "type": "APPLY_STATE", "target": "target", "state_name": "HP", "value": 12}
    boost = {"timing": "HIT", "type": "APPLY_BUFF", "target": "target", "buff_id": "Bu-T", "buff_name": "Power_Atk5", "lasting": 1}
    monkeypatch.setattr("manager.buffs.catalog.get_buff_by_id", lambda _: {"name": "Power_Atk5"})
    ready = {"timing": "PRE_MATCH", "type": "APPLY_STATE", "target": "self", "state_name": "MP", "value": 3}
    table.chars["A1"].update(hp=50, mp=10)
    table.slot("a", "A0", skill("heal", 2, [4], tags=["同陣営指定", "非ダメージ"], effects=[heal, boost]), "a1", 9)
    table.slot("a1", "A1", skill("rest", 0, tags=["自己対象", "非ダメージ"], effects=[ready]), "a1", 7)
    table.run()
    table.steps[:] = [step for step in table.steps if step["kind"] != "fizzle"]
    assert [step["kind"] for step in table.steps] == ["one_sided", "one_sided"]
    _run(table, EVERY + r"""
assert.deepStrictEqual(scenes, ['aid', 'aid']);
const [first, second] = time.matches;
assert.deepStrictEqual(second.play.notes.map(n => [n.name, n.amount]), [['MP', 3]]);   // 使用時の効果も見せる
assert.deepStrictEqual([first.pair.map(k => people[k].id), second.pair.map(k => people[k].id)], [['A0', 'A1'], ['A1']]);
assert.deepStrictEqual(first.play.notes.map(n => [n.target, n.name, n.amount, n.gained]), [['A1', 'HP', 12, undefined], ['A1', 'Power_Atk5', null, true]]);
""")


def test_someone_killed_before_the_blow_still_gets_a_picture(monkeypatch):
    table = _table(monkeypatch, 1, 1, hp=3)
    burn = {"timing": "PRE_MATCH", "type": "APPLY_STATE", "target": "target", "state_name": "HP", "value": -5}
    table.slot("a", "A0", skill("burn", 9, effects=[burn]), "b").slot("b", "B0", skill("ans", 1), "a", 3)
    table.run()
    _run(table, EVERY + r"""
assert.strictEqual(scenes[0], 'aid');
assert.strictEqual(opening.B0, 3);
assert.ok(fellAt(time, 1) > 0);
assert.deepStrictEqual(time.matches[0].play.notes.map(n => [n.name, n.amount]), [['HP', -5]]);
""")


def test_summoned_person_appears_at_the_recorded_moment(monkeypatch):
    table = _table(monkeypatch, 1, 1)

    def summon(room, state, actor, payload):
        state["characters"].append({**char("A1", "ally", hp=30), "post": 1})
        table.chars["A1"] = state["characters"][-1]
        return {"ok": True, "message": "ok"}

    monkeypatch.setattr("manager.battle.core.apply_summon_change", summon)
    table.slot("a", "A0", skill("call", 3, [4], effects=[{"timing": "HIT", "type": "SUMMON_CHARACTER", "summon_template_id": "x"}]), "b")
    table.slot("b", "B0", skill("idle"), "a").battle["intents"].pop("b")
    table.run()
    _run(table, EVERY + r"""
const key = people.findIndex(p => p.id === 'A1'), hit = time.matches[0].contact;
assert.strictEqual(opening.A1, 30);
assert.strictEqual(frameAt(time, hit - 30).present[key], 0);
assert.strictEqual(frameAt(time, time.end).present[key], 1);
""")


def test_gem_blessings_are_shown_over_the_waiting_board(monkeypatch):
    table = _table(monkeypatch, 1, 1)
    table.slot("a", "A0", skill("atk", 3, [4]), "b").slot("b", "B0", skill("ans", 1, [4]), "a", 3)
    table.run()
    for step in table.steps:
        step["step_index"] += 1
    table.steps[0]["gem_blessing_users"] = [{"side": "defender", "actor_id": "B0", "slot_id": "b"}]
    table.steps.insert(0, {"kind": "gem_blessing_prelude", "step_index": 0, "gem_blessings": [
        {"actor_id": "A0", "skill_id": "B-01", "skill_name": "猛攻の輝き"}, {"actor_id": "B0", "skill_id": "B-02", "skill_name": "守護の輝き"}]})
    _run(table, EVERY + r"""
const { gemAt } = await import('./static/js/battle/duel/gem.js');
assert.deepStrictEqual(scenes, ['gem', 'duel']);
assert.strictEqual(seconds(0), .4 + 2 * 1.6);
const names = [30, 125, 150].map(f => gemAt(time.gems, f)?.gem);
assert.deepStrictEqual(names.map(g => g?.name), ['猛攻の輝き', '守護の輝き', '守護の輝き']);
// 段の中で使った加護は、走り出す前に、使った側へ出す。
const band = time.gems.at(-1);
assert.strictEqual(band.side, 1);
assert.ok(band.at >= time.matches[0].from && band.at + 72 <= time.matches[0].rollStart);
const same = [40, 41].map(f => JSON.stringify(frameAt(time, f).actors));
assert.strictEqual(same[0], same[1]);
""")


def test_people_missing_from_the_board_are_drawn_from_their_recorded_looks():
    result = subprocess.run(["node", "--input-type=module", "-e", r"""
import assert from 'node:assert/strict';
globalThis.window = {};
const { store } = await import('./static/js/battle/core/BattleStore.js');
const { BoardPresentationCoordinator } = await import('./static/js/battle/core/BoardPresentationCoordinator.js');
const board = new BoardPresentationCoordinator({ battleStore: store });
board.initialize();
store.initialize({ room_name: 'r', characters: [{ id: 'a', name: '甲', hp: 3, post: 0 }, { id: 'b', hp: 0, post: null }] });
board.freeze('resolve-flow');
board.rewind({ a: 10, b: 8, s: 30 }, { a: { id: 'a', name: '別名' }, b: { id: 'b', post: 2 }, s: { id: 's', name: '晶霊', type: 'ally', post: 1, maxHp: 30 } });
assert.deepEqual(board.state.characters, [{ id: 'a', name: '甲', hp: 10, post: 0 }, { id: 'b', hp: 8, post: 2 }, { id: 's', name: '晶霊', type: 'ally', post: 1, maxHp: 30, hp: 30 }]);
board.release('resolve-flow');
assert.deepEqual(board.state.characters.map(c => c.id), ['a', 'b']);
"""], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr


def test_trace_keeps_only_public_identity_for_a_participant(monkeypatch):
    from manager.battle import resolve_trace_runtime as trace

    attacker = {'id': 'char_s_enemy', 'name': 'マンティス・ヨールド', 'type': 'enemy',
                'image': '/portrait.png', 'hidden_passives': [{'passive_id': 'Pa-09'}]}
    state = {'slots': {'attack': {'actor_id': attacker['id']}}, 'resolve': {'trace': []}}
    monkeypatch.setattr(trace, 'get_room_state', lambda _: {'characters': [attacker]})
    monkeypatch.setattr(trace, '_emit_battle_trace', lambda *_: None)
    step = trace._append_trace('r', 'b', state, 'mass_individual', 'attack')
    assert step['actor_visuals'][attacker['id']] == {
        'id': attacker['id'], 'name': attacker['name'], 'image': '/portrait.png', 'type': 'enemy',
        'post': None, 'maxHp': None,
    }
