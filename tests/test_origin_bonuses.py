import pytest

from manager import game_logic
from manager.battle import origin_effects
from manager.battle import core as battle_core
from manager.battle import runtime_actions


def _make_char(char_id, origin_id, team="ally", speed=10):
    return {
        "id": char_id,
        "name": char_id,
        "type": team,
        "hp": 100,
        "x": 0,
        "y": 0,
        "maxHp": 100,
        "mp": 10,
        "maxMp": 10,
        "totalSpeed": speed,
        "params": [
            {"label": "出身", "value": str(origin_id)},
            {"label": "速度値", "value": str(speed)},
        ],
        "states": [],
        "special_buffs": [],
        "flags": {},
        "_origin_id": int(origin_id or 0),
    }


@pytest.fixture(autouse=True)
def _patch_origin_resolvers(monkeypatch):
    def _effective_origin(char_obj):
        if not isinstance(char_obj, dict):
            return 0
        return int(char_obj.get("_origin_id", 0) or 0)

    def _origin_and_bonus(char_obj):
        if not isinstance(char_obj, dict):
            return 0, 0
        return int(char_obj.get("_origin_id", 0) or 0), int(char_obj.get("_bonus_origin_id", 0) or 0)

    monkeypatch.setattr(origin_effects, "get_effective_origin_id", _effective_origin)
    monkeypatch.setattr(origin_effects, "get_origin_and_bonus_ids", _origin_and_bonus)


def test_process_skill_effects_hit_adds_coloration_even_without_skill_effects():
    actor = _make_char("A", origin_effects.ORIGIN_GRAND_LITTERAL_BLANC, "ally")
    target = _make_char("T", 0, "enemy")

    _, _logs, changes = game_logic.process_skill_effects(
        [], "HIT", actor, target, context={"characters": [actor, target]}
    )

    buff_changes = [change for change in changes if change[1] == "APPLY_BUFF"]
    assert buff_changes
    assert buff_changes[0][2] == origin_effects.COLORATION_BUFF_NAME
    assert int(buff_changes[0][3]["lasting"]) == 2
    assert buff_changes[0][3]["data"]["buff_id"] == origin_effects.COLORATION_BUFF_ID


def test_calculate_skill_preview_grants_final_power_against_coloration_target():
    actor = _make_char("A", origin_effects.ORIGIN_GRAND_LITTERAL_BLANC, "ally")
    target = _make_char("T", 0, "enemy")
    target["special_buffs"].append({"name": origin_effects.COLORATION_BUFF_NAME})
    skill = {
        "category": "attack",
        "tags": ["攻撃"],
    }

    preview = game_logic.calculate_skill_preview(
        actor, target, skill, context={"characters": [actor, target]}
    )

    assert int(preview["skill_details"]["final_power_total_mod"]) == 1
    assert "+1" in str(preview.get("final_command", ""))


def test_calculate_skill_preview_grants_final_power_to_any_ally_against_coloration_target():
    actor = _make_char("A", 0, "ally")
    target = _make_char("T", 0, "enemy")
    target["special_buffs"].append({"name": origin_effects.COLORATION_BUFF_NAME})
    skill = {
        "category": "attack",
        "tags": ["攻撃"],
    }

    preview = game_logic.calculate_skill_preview(
        actor, target, skill, context={"characters": [actor, target]}
    )

    assert int(preview["skill_details"]["final_power_total_mod"]) == 1
    assert "+1" in str(preview.get("final_command", ""))


def test_compute_origin_skill_modifiers_for_flodias_reads_enemy_team_origin():
    actor = _make_char("A", origin_effects.ORIGIN_FLODIAS, "ally")
    target = _make_char("T", 0, "enemy")
    enemy_valwaire = _make_char("V", 13, "enemy")
    skill = {
        "category": "evade",
        "tags": ["回避"],
    }

    mods = origin_effects.compute_origin_skill_modifiers(
        actor,
        target,
        skill,
        context={"characters": [actor, target, enemy_valwaire]},
    )

    assert int(mods["dice_power_bonus"]) == 2


def test_compute_origin_skill_modifiers_for_emrida_reads_same_speed_peer():
    actor = _make_char("A", origin_effects.ORIGIN_EMRIDA, "ally", speed=11)
    peer = _make_char("B", 0, "enemy", speed=11)
    target = _make_char("T", 0, "enemy", speed=7)
    skill = {
        "category": "attack",
        "tags": ["攻撃"],
    }

    mods = origin_effects.compute_origin_skill_modifiers(
        actor,
        target,
        skill,
        context={"characters": [actor, peer, target]},
    )

    assert int(mods["base_power_bonus"]) == 1


def test_compute_origin_skill_modifiers_for_emrida_uses_slot_initiative_fallback():
    actor = _make_char("A", origin_effects.ORIGIN_EMRIDA, "ally", speed=11)
    peer = _make_char("B", 0, "enemy", speed=7)
    target = _make_char("T", 0, "enemy", speed=7)
    actor["totalSpeed"] = None
    peer["totalSpeed"] = None
    target["totalSpeed"] = None

    skill = {
        "category": "attack",
        "tags": ["攻撃"],
    }

    mods = origin_effects.compute_origin_skill_modifiers(
        actor,
        target,
        skill,
        context={
            "characters": [actor, peer, target],
            "battle_state": {
                "slots": {
                    "A_slot": {"actor_id": "A", "initiative": 7, "disabled": False},
                    "B_slot": {"actor_id": "B", "initiative": 7, "disabled": False},
                    "T_slot": {"actor_id": "T", "initiative": 3, "disabled": False},
                }
            },
        },
    )

    assert int(mods["base_power_bonus"]) == 1


def test_round_end_origin_recoveries_cover_existing_and_new_origins():
    mahoroba = _make_char("M", 5)
    altomagia = _make_char("A", origin_effects.ORIGIN_ALTOMAGIA)

    assert origin_effects.get_round_end_origin_recoveries(mahoroba) == {"HP": 3}
    assert origin_effects.get_round_end_origin_recoveries(altomagia) == {"MP": 1}


def test_apply_origin_bonus_buffs_marks_buff_permanent():
    actor = _make_char("A", origin_effects.ORIGIN_ALTOMAGIA)

    origin_effects.apply_origin_bonus_buffs(actor)

    buff = next((b for b in actor["special_buffs"] if b.get("buff_id") == "Bu-23"), None)
    assert buff is not None
    assert int(buff.get("lasting", 0)) == -1
    assert buff.get("is_permanent") is True


def test_process_simple_round_end_restores_origin_bonus_buff(monkeypatch):
    actor = _make_char("A", origin_effects.ORIGIN_ALTOMAGIA)
    state = {"characters": [actor]}

    monkeypatch.setattr(battle_core, "broadcast_log", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(battle_core, "_update_char_stat", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(battle_core, "process_summon_round_end", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(battle_core, "process_granted_skill_round_end", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(runtime_actions, "broadcast_log", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(runtime_actions, "_update_char_stat", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(runtime_actions, "process_summon_round_end", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(runtime_actions, "process_granted_skill_round_end", lambda *_args, **_kwargs: [])

    battle_core.process_simple_round_end(state, room="room_t")

    buff_ids = [b.get("buff_id") for b in actor.get("special_buffs", [])]
    assert "Bu-23" in buff_ids


SLASH_SKILL = {"属性": "斬撃", "分類": "物理", "基礎威力": "4", "ダイス威力": "+1d2", "チャットパレット": "4+1d2 【Ps-00 基本の一太刀】"}
BLUNT_SKILL = {"属性": "打撃", "分類": "物理", "基礎威力": "4", "ダイス威力": "+1d2", "チャットパレット": "4+1d2 【Pb-00 基本の殴打】"}


def test_wadatsumi_adds_base_power_only_to_slash_skills():
    wadatsumi = _make_char("W", 9)
    other = _make_char("O", 0)
    target = _make_char("T", 0, "enemy")

    slash = origin_effects.compute_origin_skill_modifiers(wadatsumi, target, SLASH_SKILL)
    assert slash["base_power_bonus"] == 1
    assert slash["final_power_bonus"] == 0
    assert origin_effects.compute_origin_skill_modifiers(wadatsumi, target, BLUNT_SKILL)["base_power_bonus"] == 0
    assert origin_effects.compute_origin_skill_modifiers(other, target, SLASH_SKILL)["base_power_bonus"] == 0


def test_wadatsumi_slash_preview_raises_base_power_without_final_bonus():
    wadatsumi = _make_char("W", 9)
    other = _make_char("O", 0)
    target = _make_char("T", 0, "enemy")

    preview = game_logic.calculate_skill_preview(wadatsumi, target, SLASH_SKILL)
    baseline = game_logic.calculate_skill_preview(other, target, SLASH_SKILL)
    blunt = game_logic.calculate_skill_preview(wadatsumi, target, BLUNT_SKILL)

    assert preview["power_breakdown"]["final_base_power"] == baseline["power_breakdown"]["final_base_power"] + 1
    assert preview["power_breakdown"]["final_power_mod"] == baseline["power_breakdown"]["final_power_mod"]
    assert preview["min_damage"] == baseline["min_damage"] + 1
    assert blunt["min_damage"] == baseline["min_damage"]


def test_legacy_solvers_do_not_add_wadatsumi_bonus_again():
    # 旧方式のマッチ・広域は calculate_skill_preview の威力式を使うため、解決側で重ねて加えない。
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    for rel in ("manager/battle/duel_solver.py", "manager/battle/power_preview.py"):
        assert "Wadatsumi" not in (root / rel).read_text(encoding="utf-8")
        assert "wadatsumi" not in (root / rel).read_text(encoding="utf-8")
