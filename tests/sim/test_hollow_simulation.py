import json

from extensions import all_buff_data
from manager.battle import core as battle_core
from manager.battle.action_slot_mode import is_character_deployed
from manager.room_manager import get_room_state
from manager.status import get_status_value
from scripts.simulate_battle import main


def _write_resource_package(path):
    entries = []

    def add(kind, key, domain="hollow", **payload):
        entries.append({"kind": kind, "entry_id": key, "visibility": "public", "deprecated": False,
                        "payload": {"domain": domain, **payload}})

    add("unit", "U-001", "session", name="味方", hp=20, mp=5, initial_hp=5, initial_mp=0, allow_ally=True)
    add("formation", "F-001", "session", name="パーティ", type="ally",
        members=[{"unit_id": "U-001", "count": 6}])
    for index, name in enumerate(("通常A", "通常B", "精鋭", "ボス"), start=2):
        add("unit", f"U-{index:03}", name=name, hp=20, mp=0, allow_enemy=True)
        add("formation", f"F-{index:03}", name=name, type="enemy",
            members=[{"unit_id": f"U-{index:03}", "count": 1}])
    add("stage", "ST-001", name="ボス部屋", enemy_formation_id="F-005")
    add("tier", "HT-01", tier=1, hp_multiplier=1.5, attack_multiplier=1.25)
    add("hollow_map", "HM-01", name="試験マップ", tier=1, encounters={
        "normal": [{"formation_id": "F-002", "weight": 1}, {"formation_id": "F-003", "weight": 3}],
        "elite": [{"formation_id": "F-004", "weight": 2}],
    }, boss_formation_id="F-005", boss_stage_id="ST-001")
    add("relic", "HR-01", buff_id="Bu-9998", target={"type": "all"})
    add("hollow_load_stage", "HL-01", threshold=14, buff_id="Bu-9999")
    path.write_text(json.dumps({"format": "gemtrpg-units-v1", "entries": entries}, ensure_ascii=False),
                    encoding="utf-8")


def test_hollow_cli_scales_cycles_reserves_and_reports_every_encounter(
    tmp_path, capsys, monkeypatch, buff_catalog_data,
):
    store = tmp_path / "units.json"
    _write_resource_package(store)
    for key, timing, amount in [("Bu-9998", "BATTLE_START", 2), ("Bu-9999", "START_ROUND", 1)]:
        monkeypatch.setitem(all_buff_data, key, {"id": key, "name": key, "effect": {"effects": [
            {"timing": timing, "type": "APPLY_STATE", "state_name": "FP", "value": amount},
        ]}})

    resolve = battle_core.run_select_resolve_auto
    first_rounds = []

    def scripted_damage(room, battle_id):
        state = get_room_state(room)
        run = state["hollow"]["run"]
        party = [c for c in state["characters"] if c["id"] in run["party_order"]]
        enemy = next(c for c in state["characters"] if c["type"] == "enemy")
        name = enemy["baseName"]
        assert enemy["maxHp"] == 39
        assert any(b.get("buff_id") == "Bu-45" and b["value"] == 25 for b in enemy["special_buffs"])
        if state["round"] == 1:
            first_rounds.append(name)
            assert enemy["hp"] == 39
            assert all(c["hp"] == 20 and c["mp"] == 5 for c in party)
            assert [is_character_deployed(c) for c in party] == [True] * 4 + [False] * 2
            assert [get_status_value(c, "FP") for c in party] == [3] * 4 + [0] * 2
        elif name == "通常B":
            assert party[4]["id"] in run["active"]
            assert is_character_deployed(party[4])
            assert get_status_value(party[4], "FP") == 3
        result = resolve(room, battle_id)
        if name == "通常A" or (name == "ボス" and state["round"] == 2):
            enemy["hp"] = 0
        if name == "通常B":
            for ally in (party[:1] if state["round"] == 1 else party):
                ally["hp"] = 0
            if state["round"] == 2:
                enemy["hp"] = 0  # Hollow counts a simultaneous wipe as defeat.
        return result

    monkeypatch.setattr(battle_core, "run_select_resolve_auto", scripted_damage)
    monkeypatch.setattr("manager.sim.battle_runner.auto_commit_ally_intents", lambda *args, **kwargs: 0)
    assert main(["--preset-store", str(store), "--hollow-map-id", "HM-01", "--ally-formation-id", "F-001",
                 "--relic-id", "HR-01", "--mana-load", "14", "--runs", "2", "--max-rounds", "2", "--json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert first_rounds == ["通常A", "通常A", "通常B", "通常B", "精鋭", "精鋭", "ボス", "ボス"]
    a, b, elite, boss = payload["encounters"]
    assert a["ally_win_rate"] == a["avg_ally_hp_rate"] == 1
    assert b["wipe_rate"] == b["avg_reserve_entries"] == 1
    assert b["avg_ally_hp_rate"] == 0
    assert (b["avg_decision_rounds"], b["min_decision_rounds"], b["max_decision_rounds"]) == (2, 2, 2)
    assert elite["stall_rate"] == 1 and elite["avg_decision_rounds"] is None
    assert boss["weight"] == 1 and boss["avg_decision_rounds"] == 2
    assert b["in_target"] is False and boss["in_target"] is False
    normal = payload["by_kind"]["normal"]
    assert normal["avg_decision_rounds"] == 1.75
    assert normal["wipe_rate"] == 0.75


def test_hollow_round_targets_are_three_rounds_longer_than_the_first_draft():
    from manager.sim.hollow_runner import _target_check

    for kind, inside, outside in [("normal", (5, 6), (4.9, 6.1)), ("elite", (6, 7), (5.9, 7.1)),
                                  ("boss", (7, 9), (6.9, 9.1))]:
        assert all(_target_check(kind, rounds) for rounds in inside)
        assert not any(_target_check(kind, rounds) for rounds in outside)
