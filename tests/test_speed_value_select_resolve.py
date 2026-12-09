import json
import subprocess
from pathlib import Path

import pytest

from manager.buffs.apply import apply_buff
from manager.status import get_status_value
from manager.labels import normalize_character_labels, normalize_status_name
from manager.game_logic import check_condition
from manager.battle import common_manager as battle_common


def test_get_status_value_separates_speed_and_speed_value():
    char = {
        "id": "A1",
        "hp": 100,
        "params": [{"label": "敏捷", "value": 10}],
        "states": [],
        "totalSpeed": 17,
    }

    assert get_status_value(char, "敏捷") == 10
    assert get_status_value(char, "速度値") == 17


def test_normalize_status_name_maps_legacy_speed_to_agility():
    assert normalize_status_name("速度") == "敏捷"
    # 「速度値」「速度補正」は別概念なので巻き込まれてはならない。
    assert normalize_status_name("速度値") == "速度値"
    assert normalize_status_name("速度補正") == "速度補正"


def test_get_status_value_accepts_legacy_speed_label_and_query():
    """保存済みデータの「速度」ラベルが改名後も読めること。"""
    legacy_char = {
        "id": "L1",
        "hp": 100,
        "params": [{"label": "速度", "value": 9}],
        "states": [],
        "totalSpeed": 13,
    }

    # 旧ラベルのまま、新旧どちらの名前で引いても同じ値になる。
    assert get_status_value(legacy_char, "敏捷") == 9
    assert get_status_value(legacy_char, "速度") == 9
    # 速度値は依然として独立した概念。
    assert get_status_value(legacy_char, "速度値") == 13


def test_normalize_character_labels_rewrites_legacy_speed_label():
    legacy_char = {"params": [{"label": "速度", "value": 7}], "states": []}

    normalize_character_labels(legacy_char)

    assert [p["label"] for p in legacy_char["params"]] == ["敏捷"]


def test_select_resolve_round_start_uses_speed_modifier(monkeypatch):
    char = {
        "id": "A1",
        "name": "ActorA",
        "type": "ally",
        "hp": 100,
        "x": 1,
        "y": 1,
        "is_escaped": False,
        "params": [
            {"label": "敏捷", "value": 12},
            {"label": "行動回数", "value": 1},
        ],
        "states": [],
        # legacy style entries (no delay/lasting) should be normalized, not immediately cleared
        "special_buffs": [
            {"name": "加速", "buff_id": "Bu-11", "count": 2},
            {"name": "減速", "buff_id": "Bu-12", "count": 1},
            {"name": "Dummy", "buff_id": "Bu-99", "count": 1},
        ],
    }
    state = {
        "round": 1,
        "characters": [char],
        "timeline": [],
        "battle_state": {
            "battle_id": "battle_test",
            "round": 1,
            "phase": "select",
            "slots": {},
            "timeline": [],
            "tiebreak": [],
            "intents": {},
            "redirects": [],
            "resolve_snapshot_intents": {},
            "resolve_snapshot_at": None,
            "resolve_ready": False,
            "resolve_ready_info": {},
            "resolve": {
                "mass_queue": [],
                "single_queue": [],
                "resolved_slots": [],
                "trace": [],
            },
        },
    }
    logs = []

    monkeypatch.setattr(battle_common, "get_room_state", lambda room: state)
    monkeypatch.setattr(battle_common, "save_specific_room_state", lambda room: True)
    monkeypatch.setattr(
        battle_common,
        "broadcast_log",
        lambda room, message, log_type="info": logs.append((room, message, log_type)),
    )
    from manager.battle import speed

    monkeypatch.setattr(speed, "roll_speed_range", lambda minimum, maximum: 6)

    payload = battle_common.process_select_resolve_round_start(
        room="room_a",
        battle_id="battle_test",
        round_value=2,
    )

    assert payload is not None
    assert len(payload["timeline"]) == 1

    slot_id = payload["timeline"][0]
    slot = payload["slots"][slot_id]

    assert slot["initiative"] == 7
    assert slot["speed_stat"] == 12
    assert (slot["speed_min"], slot["speed_max"]) == (4, 7)
    assert slot["speed_modifier"] == 1
    assert slot["speed_roll"] == 6

    assert char["speedRoll"] == 6
    assert char["totalSpeed"] == 7
    assert state["timeline"][0]["acted"] is False

    # speed buffs remain; lifecycle is now managed by round-end decay
    remaining_ids = [b.get("buff_id") for b in char.get("special_buffs", [])]
    assert "Bu-11" in remaining_ids
    assert "Bu-12" in remaining_ids
    assert "Bu-99" in remaining_ids
    haste = next((b for b in char["special_buffs"] if b.get("buff_id") == "Bu-11"), {})
    slow = next((b for b in char["special_buffs"] if b.get("buff_id") == "Bu-12"), {})
    assert int(haste.get("delay", -1)) == 0
    assert int(slow.get("delay", -1)) == 0
    assert int(haste.get("lasting", 0)) == 1
    assert int(slow.get("lasting", 0)) == 1

    assert len(state["timeline"]) == 1
    assert state["timeline"][0]["id"] == slot_id
    assert state["timeline"][0]["char_id"] == "A1"
    assert state["timeline"][0]["speed"] == 7

    assert any("4〜7(6)+1 = 7" in message for _, message, _ in logs)


@pytest.mark.parametrize(("agility", "minimum", "maximum"), [
    (0, 2, 5), (2, 2, 5), (3, 2, 6), (5, 2, 6),
    (6, 3, 6), (8, 3, 6), (9, 3, 7), (11, 3, 7),
    (12, 4, 7), (14, 4, 7), (15, 4, 8), (24, 6, 9),
])
def test_speed_roll_uses_agility_bounds(monkeypatch, agility, minimum, maximum):
    from manager.battle import speed

    def roll(low, high):
        assert (low, high) == (minimum, maximum)
        return high

    monkeypatch.setattr(speed, "roll_speed_range", roll)
    result = speed.roll_speed({}, {"params": [{"label": "敏捷", "value": agility}]})
    assert result == {
        "speed_stat": agility, "speed_min": minimum, "speed_max": maximum,
        "speed_roll": maximum, "speed_modifier": 0, "speed": maximum,
    }


@pytest.mark.parametrize(("agility", "overrides", "bounds"), [
    (9, {"速度最大値": "4"}, (3, 4)),
    (9, {"速度最小値": "5"}, (5, 7)),
    (24, {"速度最小値": 1, "速度最大値": 2}, (1, 2)),
    (24, {"速度最大値": 4}, (6, 6)),
    (9, {"速度最小値": 0, "速度最大値": 0}, (1, 1)),
])
def test_speed_roll_applies_each_override_and_repairs_bounds(agility, overrides, bounds):
    from manager.battle.speed import roll_speed

    params = [{"label": label, "value": value} for label, value in {"敏捷": agility, **overrides}.items()]
    result = roll_speed({}, {"params": params})
    assert (result["speed_min"], result["speed_max"]) == bounds
    assert bounds[0] <= result["speed_roll"] <= bounds[1]


@pytest.mark.parametrize(("agility", "style", "overrides", "expected"), [
    (13, "標準", {}, (4, 7)),
    (13, "堅実", {}, (5, 6)),
    (13, "奔放", {}, (3, 8)),
    (13, "", {}, (4, 7)),
    (13, "疾風", {}, (4, 7)),
    (13, None, {}, (4, 7)),
    (9, "堅実", {"速度最大値": 5}, (3, 5)),
    (0, "堅実", {"速度最大値": 3}, (2, 3)),
    (6, "堅実", {}, (4, 5)),
    (9, "奔放", {"速度最小値": 1, "速度最大値": 2}, (1, 3)),
    (9, "奔放", {"速度最大値": 4}, (2, 5)),
    (24, "奔放", {"速度最大値": 4}, (5, 7)),
])
def test_speed_styles_apply_after_overrides(monkeypatch, agility, style, overrides, expected):
    from manager.battle import speed

    def roll(minimum, maximum):
        assert (minimum, maximum) == expected
        return maximum

    monkeypatch.setattr(speed, "roll_speed_range", roll)
    params = [{"label": label, "value": value} for label, value in {
        "敏捷": agility, "速度スタイル": style, **overrides,
    }.items()]
    result = speed.roll_speed({}, {"params": params})
    assert (result["speed_min"], result["speed_max"]) == expected
    assert result["speed_roll"] == expected[1]


def test_browser_speed_range_matches_battle_roll():
    from manager.battle.speed import roll_speed

    cases = [
        [{"label": "敏捷", "value": str(agility)}, {"label": "速度スタイル", "value": style}]
        for agility in (0, 2, 3, 5, 6, 8, 9, 11, 12, 13, 14, 15, 24)
        for style in ("標準", "堅実", "奔放", "", "疾風")
    ]
    for minimum, maximum in ((1, 2), (3, 5), (2, 3), (6, 4)):
        for style in ("標準", "堅実", "奔放"):
            cases.append([{"label": "速度最小値", "value": minimum},
                          {"label": "速度最大値", "value": maximum},
                          {"label": "速度スタイル", "value": style}])

    expected = []
    for params in cases:
        result = roll_speed({}, {"params": params})
        expected.append([result["speed_min"], result["speed_max"]])

    script = """
const fs = require('node:fs');
require('node:vm').runInThisContext(fs.readFileSync('static/js/common/speed_range.js', 'utf8'));
const cases = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(cases.map(params => {
  const result = SpeedRange.calculate(params);
  return [result.minimum, result.maximum];
})));
"""
    completed = subprocess.run(
        ["node", "-e", script], cwd=Path(__file__).resolve().parents[1], timeout=30,
        input=json.dumps(cases), capture_output=True, encoding="utf-8", check=True,
    )
    assert json.loads(completed.stdout) == expected


@pytest.mark.parametrize("route", ["common", "select_resolve"])
def test_round_start_routes_share_speed_rolls_and_only_break_ties(monkeypatch, route):
    from manager.battle import speed

    state = {
        "round": 0,
        "combat_phase": "active",
        "characters": [
            {"id": actor, "name": actor, "type": team, "x": index, "y": 1, "hp": 100,
             "params": [{"label": "敏捷", "value": 13}, {"label": "速度スタイル", "value": style}]}
            for index, (actor, team, style) in enumerate(
                (("A", "ally", "標準"), ("B", "enemy", "堅実"), ("C", "enemy", "奔放")), 1
            )
        ],
        "stage_field_effect_profile": {
            "version": 1, "rules": [{"type": "SPEED_ROLL_MOD", "scope": "ALLY", "value": 1}],
        },
    }
    range_rolls = iter([((4, 7), 7), ((5, 6), 5), ((3, 8), 8)])
    tie_rolls = iter([2, 5])
    logs = []

    def roll_range(low, high):
        expected, value = next(range_rolls)
        assert (low, high) == expected
        return value

    def roll_tie(expression):
        assert expression == "1d6"
        return {"total": next(tie_rolls)}

    monkeypatch.setattr(speed, "roll_speed_range", roll_range)
    monkeypatch.setattr(battle_common, "roll_dice", roll_tie)
    monkeypatch.setattr(battle_common, "get_room_state", lambda room: state)
    monkeypatch.setattr(battle_common, "save_specific_room_state", lambda room: True)
    monkeypatch.setattr(battle_common, "broadcast_state_update", lambda room: None)
    monkeypatch.setattr(battle_common, "emit_select_resolve_events", lambda *args, **kwargs: None)
    monkeypatch.setattr(battle_common, "broadcast_log", lambda _room, message, _kind: logs.append(message))

    if route == "common":
        assert battle_common.process_round_start("room_a", "GM")
    else:
        assert battle_common.process_select_resolve_round_start("room_a", "battle_room_a", 1)

    battle = state["battle_state"]
    ordered_slots = [battle["slots"][slot_id] for slot_id in battle["timeline"]]
    assert [(s["actor_id"], s["initiative"], s["speed_roll"], s["speed_modifier"]) for s in ordered_slots] == [
        ("C", 8, 8, 0), ("A", 8, 7, 1), ("B", 5, 5, 0),
    ]
    assert [(s["speed_stat"], s["speed_min"], s["speed_max"]) for s in ordered_slots] == [
        (13, 3, 8), (13, 4, 7), (13, 5, 6),
    ]
    assert [entry["char_id"] for entry in state["timeline"]] == ["C", "A", "B"]
    assert next(range_rolls, None) is None
    assert next(tie_rolls, None) is None
    assert len(battle["tiebreak"]) == 1
    assert battle["tiebreak"][0]["initiative"] == 8
    assert battle["tiebreak"][0]["rolls"] == {ordered_slots[0]["slot_id"]: 5, ordered_slots[1]["slot_id"]: 2}
    assert logs[-1] == (
        "行動順が決まりました:<br>1. C (3〜8(8) = 8)<br>"
        "2. A (4〜7(7)+1 = 8)<br>3. B (5〜6(5) = 5)<br>"
    )


def test_speed_value_condition_reads_battle_state_slots():
    actor = {"id": "A1", "params": [{"label": "敏捷", "value": 5}], "states": []}
    context = {
        "room_state": {
            "battle_state": {
                "slots": {
                    "S1": {"actor_id": "A1", "initiative": 7},
                    "S2": {"actor_id": "A1", "initiative": 9},
                    "S3": {"actor_id": "B1", "initiative": 12},
                }
            }
        }
    }

    cond_ok = {"source": "self", "param": "速度値", "operator": "GTE", "value": 9}
    cond_ng = {"source": "self", "param": "速度値", "operator": "GT", "value": 9}

    assert check_condition(cond_ok, actor, None, context=context) is True
    assert check_condition(cond_ng, actor, None, context=context) is False


def test_speed_value_condition_prefers_timeline_for_target():
    actor = {"id": "D1", "params": [{"label": "敏捷", "value": 6}], "states": []}
    target = {"id": "A1", "params": [{"label": "敏捷", "value": 9}], "states": []}
    context = {
        "timeline": [
            {"id": "S_A1", "char_id": "A1", "speed": 9},
            {"id": "S_D1", "char_id": "D1", "speed": 6},
        ]
    }
    cond = {"source": "target", "param": "速度値", "operator": "LTE", "value": 4}
    assert check_condition(cond, actor, target, context=context) is False


def test_speed_value_condition_does_not_fire_when_speed_unresolved():
    actor = {"id": "D1", "params": [{"label": "敏捷", "value": 6}], "states": []}
    target = {"id": "A1", "params": [{"label": "敏捷", "value": 9}], "states": []}
    cond = {"source": "target", "param": "速度値", "operator": "LTE", "value": 4}
    assert check_condition(cond, actor, target, context={}) is False


def test_apply_speed_mod_buff_defaults_to_next_round_and_stacks_by_delay_bucket():
    char = {
        "id": "A1",
        "name": "ActorA",
        "special_buffs": [
            {"name": "加速", "buff_id": "Bu-11", "count": 1, "delay": 0, "lasting": 1, "is_permanent": False}
        ],
    }

    # default delay=0 request should be normalized to pending(delay=1)
    apply_buff(char, "加速", lasting=1, delay=0, data={"buff_id": "Bu-11"}, count=2)
    # same delay bucket stacks
    apply_buff(char, "加速", lasting=1, delay=0, data={"buff_id": "Bu-11"}, count=3)
    # explicit farther delay creates separate bucket
    apply_buff(char, "加速", lasting=1, delay=2, data={"buff_id": "Bu-11"}, count=4)

    buckets = [b for b in char.get("special_buffs", []) if b.get("buff_id") == "Bu-11"]
    bucket_active = next((b for b in buckets if int(b.get("delay", -1)) == 0), None)
    bucket_d1 = next((b for b in buckets if int(b.get("delay", -1)) == 1), None)
    bucket_d2 = next((b for b in buckets if int(b.get("delay", -1)) == 2), None)

    assert bucket_active is not None
    assert bucket_d1 is not None
    assert bucket_d2 is not None

    assert int(bucket_active.get("count", 0)) == 1
    assert int(bucket_d1.get("count", 0)) == 5
    assert int(bucket_d2.get("count", 0)) == 4
    assert int(bucket_d1.get("lasting", 0)) == 1
    assert bool(bucket_d1.get("is_permanent", False)) is False


def test_speed_modifier_counts_only_active_delay_zero_bucket():
    char = {
        "special_buffs": [
            {"name": "加速", "buff_id": "Bu-11", "count": 3, "delay": 0, "lasting": 1},
            {"name": "加速", "buff_id": "Bu-11", "count": 2, "delay": 1, "lasting": 1},
            {"name": "減速", "buff_id": "Bu-12", "count": 1, "delay": 0, "lasting": 1},
            {"name": "減速", "buff_id": "Bu-12", "count": 5, "delay": 2, "lasting": 1},
        ]
    }

    from manager.buffs.handlers.speed_mod import SpeedModBuff

    # active only: +3 -1 = +2
    assert SpeedModBuff.get_speed_modifier(char) == 2



@pytest.mark.parametrize(("attribute", "style", "allowed"), [
    ("GM", "堅実", True), ("GM", "疾風", False), ("Player", "奔放", False),
])
def test_room_status_edit_limits_speed_style_to_gm(monkeypatch, attribute, style, allowed):
    from types import SimpleNamespace

    from events import socket_char

    char = {"id": "A", "name": "ナギ", "params": [{"label": "敏捷", "value": "13"}], "states": []}
    state = {"characters": [char]}
    monkeypatch.setattr(socket_char, "request", SimpleNamespace(sid="sid"))
    monkeypatch.setattr(socket_char, "_require_in_room", lambda room: True)
    monkeypatch.setattr(socket_char, "get_user_info_from_sid",
                        lambda sid: {"username": "編集者", "attribute": attribute})
    monkeypatch.setattr(socket_char, "is_authorized_for_character", lambda *args: True)
    monkeypatch.setattr(socket_char, "get_room_state", lambda room: state)
    logs, events = [], []
    monkeypatch.setattr(socket_char, "broadcast_log", lambda *args, **kwargs: logs.append(args))
    monkeypatch.setattr(socket_char, "emit", lambda *args, **kwargs: events.append(args))
    monkeypatch.setattr(socket_char, "broadcast_state_update", lambda room: None)
    monkeypatch.setattr(socket_char, "save_specific_room_state", lambda room: None)

    socket_char.handle_state_update({"room": "test", "charId": "A", "changes": {"速度スタイル": style}})

    assert char["states"] == []
    if allowed:
        assert char["params"][-1] == {"label": "速度スタイル", "value": style}
        assert not logs
        assert not events
    else:
        assert char["params"] == [{"label": "敏捷", "value": "13"}]
        assert events[0][0] == "error"
