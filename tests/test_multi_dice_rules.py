"""複数ダイス用の効果の書き方（C01「複数ダイスの書き方」）。"""
import pytest

from manager.catalog.kinds import inspect_payload
from manager.catalog.skills import DEFAULTS, standard_palette, to_memory
from manager.battle.effect_handlers import EFFECT_SCHEMAS
from manager.game_logic import process_skill_effects
from manager.json_rule_v2 import JsonRuleV2Error, normalize_skill_rule_object


def _rows(**row):
    return normalize_skill_rule_object(
        {"schema": "skill_json_rule_v2", "effects": [{"timing": "HIT", "type": "DAMAGE_BONUS", "value": 1, **row}]})["effects"]


def test_die_and_limit_are_kept():
    assert _rows(timing="HIT_UNBROKEN", die=3, limit=1)[0]["die"] == 3
    assert (_rows(die=3, limit=1)[0]["die"], _rows(die=3, limit=1)[0]["limit"]) == (3, 1)


@pytest.mark.parametrize("row", [
    {"die": 0}, {"die": "2"}, {"limit": 0}, {"limit": True}, {"die": 1, "timing": "WIN"}, {"limit": 1, "timing": "PRE_MATCH"},
    {"type": "REUSE_DIE", "die": 1}, {"type": "REUSE_DIE", "limit": 1}, {"type": "REUSE_DIE", "die": 1, "limit": 1, "timing": "WIN"},
])
def test_wrong_die_or_limit_is_refused(row):
    with pytest.raises(JsonRuleV2Error):
        _rows(**row)


def test_reuse_die_asks_the_attacker_side():
    actor, target = ({"id": key, "type": team, "hp": 5, "params": [], "states": [], "special_buffs": []}
                     for key, team in (("a", "ally"), ("b", "enemy")))
    changes = process_skill_effects([{"timing": "HIT", "type": "REUSE_DIE", "die": 1, "limit": 1}], "HIT", actor, target)[2]
    assert [(row[0]["id"], row[1]) for row in changes] == [("a", "REUSE_DIE")]


def test_skill_reuse_has_no_extra_cost_fields():
    assert set(EFFECT_SCHEMAS["USE_SKILL_AGAIN"]["fields"]) == {"max_reuses", "stack_reuse_cost"}


# ---- 管理画面の検査 ----
def _problems(rule=None, **fields):
    payload = {**DEFAULTS, "デフォルト名称": "試し", "分類": "物理", "基礎威力": "3", "ダイス威力": "+1d3+2d4", **fields,
               "特記処理": {"schema": "skill_json_rule_v2", **(rule or {})}}
    payload.setdefault("チャットパレット", "")
    if "チャットパレット" not in fields:
        payload["チャットパレット"] = standard_palette(payload, "Ps-99")
    return {row["field"] for row in inspect_payload("skill", payload, entry_id="Ps-99", stage="approve")
            if row["level"] == "error"}


def _hit(**row):
    return {"effects": [{"timing": "HIT", "type": "APPLY_STATE", "target": "target", "state_name": "出血", "value": 1, **row}]}


def test_die_and_hard_dice_inside_the_skill_are_accepted():
    assert _problems({**_hit(die=3, limit=2), "hard_dice": [1, 3]}) == set()
    assert _problems(ダイス威力="+0") == _problems(ダイス威力="+5") == _problems(ダイス威力="+1d0") == set()


@pytest.mark.parametrize("rule, field", [
    (_hit(die=4), "特記処理.effects[0].die"), ({"hard_dice": [4]}, "特記処理.hard_dice"), ({"hard_dice": [1, 1]}, "特記処理.hard_dice"),
    ({"hard_dice": 1}, "特記処理.hard_dice"), ({"hard_dice": [True]}, "特記処理.hard_dice"),
    ({"tags": ["強硬スキル"]}, "特記処理.tags"),
    ({"power_bonus": [{"operation": "FIXED", "value": 1, "apply_to": "final"}]}, "特記処理.power_bonus[0].apply_to"),
    ({"effects": [{"timing": "RESOLVE_START", "type": "APPLY_BUFF_FROM_CHARACTER_COUNT", "target": "self", "buff_name": "x",
                   "character_filter": {}, "apply_to": "final"}]}, "特記処理.effects[0].apply_to"),
])
def test_wrong_die_hard_or_destination_is_refused(rule, field):
    assert field in _problems(rule)


def test_curb_success_belongs_to_curb_skills():
    rule = _hit(timing="CURB_SUCCESS")
    assert _problems(rule) == {"特記処理.effects[0].timing"}
    assert _problems({**rule, "tags": ["牽制スキル"]}) == _problems(_hit(timing="HIT_UNBROKEN", die=2)) == set()


def test_guard_has_no_hard_dice():
    assert "特記処理.hard_dice" in _problems({"hard_dice": [1]}, 分類="防御")


@pytest.mark.parametrize("dice", ["-1d4", "2d4", "+1d4+?", "+65d4", "+1d{速度値}", "+1d4+1d{物理補正}"])
def test_unreadable_dice_are_refused(dice):
    assert "ダイス威力" in _problems(ダイス威力=dice)


def test_palette_with_other_dice_is_refused():
    assert "チャットパレット" in _problems(チャットパレット="3+1d3+1d4 【Ps-99 試し】")


def test_hard_tag_comes_from_the_dice():
    skill = {**DEFAULTS, "分類": "物理", "特記処理": {"hard_dice": [1]}}
    assert to_memory(skill, "Ps-99")["tags"] == ["攻撃", "強硬スキル"]


def test_buff_rows_take_a_limit_but_no_die():
    def problems(**row):
        effect = {"effects": [{"timing": "HIT", "type": "DAMAGE_BONUS", "value": 1, **row}]}
        return [row["field"] for row in inspect_payload(
            "buff", {"name": "試し", "effect": effect}, entry_id="Bu-99", stage="approve") if row["level"] == "error"]
    assert problems(limit=1) == problems(limit=1, timing="ON_DAMAGE") == problems(limit=1, timing="HIT_CONFIRMED") == []
    assert problems(limit=1, timing="WIN") and problems(die=1) and problems(limit=0)
    assert problems(type="REUSE_DIE", die=1, limit=1)
