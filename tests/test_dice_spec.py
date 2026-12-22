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


@pytest.mark.parametrize("palette, base, dice", [
    ("3+2d4", 3, [4, 4]), ("2+1d3+2d4", 2, [3, 4, 4]), ("4+1d6", 4, [6]), ("7+0", 7, []), ("5+2", 7, []),
])
def test_palette_is_split(palette, base, dice):
    assert _spec(palette) == {"base": base, "dice": dice, "match_power": 0}


@pytest.mark.parametrize("fields, palette, dice", [
    ({"分類": "物理"}, "3+1d3+1d6", [8, 6]), ({"分類": "魔法"}, "3+1d3+1d6", [6, 6]),
    ({"分類": "物理"}, "1+0", [5]), ({"分類": "魔法"}, "4+5", [3]),  # ダイスのない技は、補正だけの1個
    ({"分類": "補助"}, "0+0", []),
    ({"分類": "物理", "特記": "このスキルには物理補正を適用しない。出血を消費。"}, "3+1d3", [3]),
])
def test_first_die_grows_by_the_stat_of_the_category(fields, palette, dice):
    assert _spec(palette, **fields)["dice"] == dice


@pytest.mark.parametrize("category, label", [("回避", "敏捷"), ("防御", "生命力")])
@pytest.mark.parametrize("value, faces", [(None, 3), (3, 3), (15, 6), (16, 7)])
def test_defenses_add_a_quarter_of_their_stat(category, label, value, faces):
    actor = _char(**({} if value is None else {label: value}))
    assert _spec("3+1d3+1d6", actor=actor, 分類=category)["dice"] == [faces, 6]


def test_defense_stat_follows_buffs():
    result = calculate_skill_preview(
        _char(敏捷=14, buffs=[{"name": "x", "delay": 0, "lasting": 1, "data": {"stat_mods": {"敏捷": 2}}}]), _char(),
        {"id": "t", "チャットパレット": "3+1d3 【t テスト】", "基礎威力": "3", "分類": "回避"})
    assert result["final_command"] == "3+1d7"


def test_dice_power_changes_every_die_and_floors_after_the_stat():
    def actor(value):
        return _char(buffs=[{"name": "x", "delay": 0, "lasting": 1, "data": {"power_bonus": [
            {"operation": "FIXED", "value": value, "apply_to": "dice"}]}}])
    assert _spec("3+1d3+1d6", actor=actor(1), 分類="物理")["dice"] == [9, 7]
    assert _spec("3+1d3+1d6", actor=actor(-7), 分類="物理")["dice"] == [1, 0]


def test_stat_written_in_the_formula_is_refused():
    with pytest.raises(ValueError, match="分類"):
        _spec("3+2d4+1d{物理補正}")


def test_fear_is_left_to_the_clash_engine():
    actor = _char()
    actor["states"] = [{"name": "戦慄", "value": 9}]
    assert _spec("3+2d4", actor=actor, 分類="物理")["dice"] == [9, 4]


def test_subtracted_dice_are_refused():
    with pytest.raises(ValueError, match="引く"):
        _spec("9-1d4")


def test_match_power_is_apart_from_the_base():
    actor = _char(buffs=[{"name": "x", "delay": 0, "lasting": 1, "data": {"power_bonus": [
        {"operation": "FIXED", "value": 4, "apply_to": "match"}]}}])
    actor["_base_power_bonus"], actor["_match_power_bonus"] = 2, 3
    spec = _spec("3+2d4", actor=actor)
    assert (spec["base"], spec["match_power"]) == (5, 7)


def test_valwaire_lowers_the_match_power():
    spec = _spec("3+2d4", target=_char(origin=13))
    assert (spec["base"], spec["match_power"]) == (3, -1)


@pytest.mark.parametrize("fields, command, low, high", [
    ({}, "3+1d4+2", 6, 9), ({"分類": "回避"}, "3+1d4", 4, 7),  # 回避判定にマッチ威力は使わない
])
def test_match_power_is_shown_in_the_first_clash(fields, command, low, high):
    actor = _char()
    actor["_match_power_bonus"] = 2
    preview = calculate_skill_preview(actor, _char(), {"id": "t", "チャットパレット": "3+1d4", "基礎威力": "3", **fields})
    assert (preview["final_command"], preview["min_damage"], preview["max_damage"]) == (command, low, high)


def test_struggle_uses_the_chosen_stat_as_base():
    spec = calculate_skill_preview(_char(), _char(), get_system_skill("SYS-STRUGGLE"))["dice_spec"]
    assert spec == {"base": 5, "dice": [], "match_power": 0}


@pytest.mark.parametrize("palette, fields, fear, command, low, high", [
    ("3+2d4+1d6", {"分類": "物理"}, 0, "3+1d9+1d4+1d6", 6, 22),
    ("3+2d4", {"分類": "物理"}, 3, "3+1d8+1d2", 5, 13),  # 面数は後ろのダイスから減る
    ("3+2d4", {"分類": "回避"}, 0, "3+2d4", 5, 11),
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
