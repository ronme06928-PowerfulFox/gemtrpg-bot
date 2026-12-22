"""スキルの威力を、複数ダイスの計算へ渡す形に分ける（計画74 §6「威力」）。"""
import pytest

from manager.game_logic import calculate_skill_preview
from manager.battle.system_skills import get_system_skill


def _char(origin=0, buffs=(), **params):
    params = {"物理補正": 5, "魔法補正": 3, **params}
    if origin:
        params["出身"] = origin
    return {"id": "a", "name": "A", "type": "ally", "hp": 20, "maxHp": 20, "mp": 5, "maxMp": 5,
            "params": [{"label": key, "value": str(value)} for key, value in params.items()],
            "states": [], "special_buffs": list(buffs), "flags": {}}


def _spec(palette, *, actor=None, target=None, **skill):
    data = {"id": "t", "チャットパレット": f"{palette} 【t テスト】", "基礎威力": palette.split("+")[0].split("-")[0], **skill}
    return calculate_skill_preview(actor or _char(), target or _char(), data)["dice_spec"]


@pytest.mark.parametrize("palette, base, dice, stat", [
    ("3+2d4+1d{物理補正}", 3, [4, 4], 5),
    ("2+1d3+2d4+1d{魔法補正}", 2, [3, 4, 4], 3),
    ("4+1d6", 4, [6], 0),
    ("7+0", 7, [], 0),
    ("5+2+1d{物理補正}", 7, [], 5),
    ("9-1d4+1d{魔法補正}", 7, [], 3),
    ("9-1d6+1d{魔法補正}", 6, [], 3),
])
def test_palette_is_split(palette, base, dice, stat):
    assert _spec(palette) == {"base": base, "dice": dice, "stat_faces": stat}


def test_dice_power_changes_every_skill_die_but_not_the_stat_die():
    actor = _char(buffs=[{"name": "x", "delay": 0, "lasting": 1, "data": {"power_bonus": [
        {"operation": "FIXED", "value": 1, "apply_to": "dice"}]}}])
    grown = _spec("3+1d3+1d6+1d{物理補正}", actor=actor)
    assert (grown["dice"], grown["stat_faces"]) == ([4, 7], 5)


def test_fear_is_left_to_the_clash_engine():
    actor = _char()
    actor["states"] = [{"name": "戦慄", "value": 9}]
    assert _spec("3+2d4+1d{物理補正}", actor=actor)["dice"] == [4, 4]


def test_final_power_goes_to_the_base():
    actor = _char()
    actor["_base_power_bonus"], actor["_final_power_bonus"] = 2, 3
    assert _spec("3+2d4", actor=actor)["base"] == 8


def test_valwaire_lowers_the_base():
    assert _spec("3+2d4", target=_char(origin=13))["base"] == 2


def test_struggle_uses_the_chosen_stat_as_base():
    spec = calculate_skill_preview(_char(), _char(), get_system_skill("SYS-STRUGGLE"))["dice_spec"]
    assert spec == {"base": 5, "dice": [], "stat_faces": 0}


@pytest.mark.parametrize("palette, fields, fear, command, low, high", [
    ("3+2d4+1d6+1d{物理補正}", {}, 0, "3+2d4+1d6+1d5", 7, 22),
    ("3+2d4+1d{物理補正}", {}, 3, "3+1d3+1d2+1d5", 6, 13),  # 面数は後ろのダイスから減る。能力補正は減らない
    ("3+2d4+1d{物理補正}", {"分類": "回避"}, 0, "3+2d4", 5, 11),  # 回避判定に能力補正は使わない
    ("7+0", {}, 9, "7", 7, 7),
    ("4+1d1+1d2", {}, 3, "4", 4, 4),
])
def test_command_and_range_are_the_first_clash(palette, fields, fear, command, low, high):
    actor = _char()
    actor["states"] = [{"name": "戦慄", "value": fear}]
    skill = {"id": "t", "チャットパレット": palette, "基礎威力": palette[0], **fields}
    preview = calculate_skill_preview(actor, _char(), skill)
    assert (preview["final_command"], preview["min_damage"], preview["max_damage"]) == (command, low, high)


def test_absurd_number_of_dice_is_refused():
    with pytest.raises(ValueError, match="64個"):
        _spec("3+999999999d6")
