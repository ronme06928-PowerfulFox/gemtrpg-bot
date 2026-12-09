"""バフの効果は DB のカタログ（HBu- は遺物）と値で決まるバフ表だけで決まる（REPO-EFFECT-LAYOUT 段階1）。"""
from manager.buffs.catalog import get_buff_effect, resolve_runtime_buff_effect
from manager.catalog.skills import inspect_skill


def test_name_patterns_do_not_create_effects():
    assert get_buff_effect("テスト_Atk5") is None
    assert get_buff_effect("Guard_DaCut20") is None


def test_names_missing_from_the_catalog_have_no_effect():
    assert get_buff_effect("背水の陣") is None


def test_value_driven_buff_still_builds_its_effect():
    effect = resolve_runtime_buff_effect({"name": "攻撃威力アップ", "data": {"buff_id": "Bu-32", "value": 5}})

    assert effect["power_bonus"][0]["value"] == 5


def test_inspect_skill_warns_on_pattern_buff_names():
    problems = []
    payload = {"特記処理": {"effects": [{"type": "APPLY_BUFF", "target": "self", "buff_name": "Power_Atk5"}]}}

    inspect_skill(payload, "S-TEST", "draft", lambda field, message, level="error": problems.append((field, message, level)))

    assert ("特記処理.effects[0].buff_name", "未登録のバフ名です: Power_Atk5", "warning") in problems
