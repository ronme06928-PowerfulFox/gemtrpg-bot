"""複数ダイス用の効果の書き方（計画74 §6「データの書き方」）。"""
import pytest

from manager.battle.effect_handlers import EFFECT_SCHEMAS
from manager.game_logic import process_skill_effects
from manager.json_rule_v2 import JsonRuleV2Error, normalize_skill_rule_object


def _rows(**row):
    return normalize_skill_rule_object(
        {"schema": "skill_json_rule_v2", "effects": [{"timing": "HIT", "type": "DAMAGE_BONUS", "value": 1, **row}]})["effects"]


def test_die_and_limit_are_kept():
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
