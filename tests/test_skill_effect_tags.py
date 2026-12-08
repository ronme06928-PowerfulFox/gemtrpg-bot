import json
from pathlib import Path

import pytest

import extensions
from manager.battle.buff_power import calculate_buff_power_bonus_parts
from manager.battle.effect_glossary_map import CUSTOM_EFFECT_TERMS
from manager.battle.effect_handlers import EFFECT_HANDLERS
from manager.cache_paths import BUFF_CATALOG_CACHE_FILE, GLOSSARY_CACHE_FILE, SKILLS_CACHE_FILE, load_json_cache
from manager.catalog.skills import from_cache, to_memory
from plugins import EFFECT_REGISTRY


@pytest.fixture
def catalogs(monkeypatch):
    monkeypatch.setattr(extensions, "all_glossary_data", load_json_cache(GLOSSARY_CACHE_FILE))
    monkeypatch.setattr(extensions, "all_buff_data", load_json_cache(BUFF_CATALOG_CACHE_FILE))
    return {skill_id: from_cache(row) for skill_id, row in load_json_cache(SKILLS_CACHE_FILE).items()}


def test_tags_are_appended_in_order_without_changing_saved_rule(catalogs):
    payload = {"分類": "魔法", "特記処理": {
        "tags": ["強硬スキル", "攻撃", "亀裂付与"],
        "effects": [{"type": "APPLY_STATE", "state_name": "亀裂", "value": 1},
                    {"type": "APPLY_BUFF", "buff_id": "Bu-12"}],
    }}
    record = to_memory(payload, "Mp-01")
    assert record["tags"] == ["攻撃", "強硬スキル", "亀裂付与", "減速付与"]
    assert json.loads(record["特記処理"]) == payload["特記処理"]
    assert payload["特記処理"]["tags"] == ["強硬スキル", "攻撃", "亀裂付与"]


def test_buff_dice_power_reads_derived_skill_tag(catalogs, sample_actor, sample_target):
    sample_actor["special_buffs"] = [{"name": "へし折られた剣", "data": {"power_bonus": [{
        "operation": "FIXED", "apply_to": "dice", "value": 2,
        "condition": {"source": "skill", "param": "tags", "operator": "CONTAINS", "value": "亀裂付与"},
    }]}}]
    for skill_id, dice_bonus in (("Mp-03", 2), ("Pp-03", 0), ("Pp-01", 0), ("Pp-06", 0)):
        skill = to_memory(catalogs[skill_id], skill_id)
        assert calculate_buff_power_bonus_parts(sample_actor, sample_target, skill) == {
            "base": 0, "dice": dice_bonus, "final": 0,
        }, skill_id


def test_all_registered_effects_have_tag_rules():
    from manager.catalog.skill_effect_tags import CUSTOM_EFFECT_TAG_RULES, EFFECT_TAG_RULES

    assert EFFECT_TAG_RULES.keys() == EFFECT_HANDLERS.keys() | {"CUSTOM_EFFECT"}
    assert CUSTOM_EFFECT_TAG_RULES.keys() == EFFECT_REGISTRY.keys() | CUSTOM_EFFECT_TERMS.keys()


def test_automatic_tags_do_not_collide_with_manual_tags(catalogs):
    from manager.catalog.skill_effect_tags import derive_skill_effect_tags, effect_tag_names
    from manager.skill_tag_names import CATEGORY_TAGS, MANUAL_SKILL_TAGS

    automatic = set(CATEGORY_TAGS) | effect_tag_names(extensions.all_glossary_data)
    for payload in catalogs.values():
        automatic.update(derive_skill_effect_tags(payload["特記処理"]))
    assert MANUAL_SKILL_TAGS.isdisjoint(automatic)


def test_cache_battle_tag_decisions_match_before_cleanup(catalogs, monkeypatch, sample_actor):
    from events.battle import intent_targets
    from manager.battle import evade_slot_selector, match_rules, pve_intent_planner, skill_access, skill_rules
    from manager.utils import is_attack_skill, is_evade_skill

    defense = {"D-00", "D-02", "D-05", "E-06"}
    evade = {"D-01", "D-03", "D-04", "D-06"}
    mass = dict.fromkeys(("E-10", "E-13", "E-30", "E-33"), "mass_individual")
    mass.update(dict.fromkeys(("E-11", "E-12"), "mass_summation"))
    gem = {"B-01", "B-02", "B-03", "B-04"}
    unmatchable = {"C-00", "E-12"}
    # 判定結果は改修前のキャッシュ全件から採取した。データの変更はこの写しにだけ反映する。
    for skill_id, tag in {"D-05": "防御", "D-06": "回避", "Ps-14": "攻撃"}.items():
        catalogs[skill_id]["特記処理"]["tags"].remove(tag)
    for skill_id in gem:
        catalogs[skill_id]["特記処理"]["tags"] = ["宝石の加護"]
    runtime = {skill_id: to_memory(payload, skill_id) for skill_id, payload in catalogs.items()}
    for module in (intent_targets, pve_intent_planner, evade_slot_selector, skill_access):
        monkeypatch.setattr(module, "all_skill_data", runtime)

    for skill_id, skill in runtime.items():
        role = "evade" if skill_id in evade else "defense" if skill_id in defense else "attack"
        assert skill_rules._resolve_skill_role(skill) == role, skill_id
        assert is_attack_skill(skill) == (skill_id not in defense | evade | gem | {"C-00", "E-25"}), skill_id
        assert is_evade_skill(skill) == evade_slot_selector._is_evade_skill(skill_id) == (skill_id in evade), skill_id
        assert match_rules.is_defense_or_evasion_skill(skill) == (skill_id in defense | evade), skill_id
        assert match_rules.is_unmatchable_skill(skill) == (skill_id in unmatchable), skill_id
        for tags in (intent_targets._build_tags(skill_id, None), pve_intent_planner._build_pve_intent_tags(skill_id)):
            assert tags["mass_type"] == mass.get(skill_id), skill_id
            assert tags["instant"] == (skill_id in gem), skill_id
        assert skill_access.is_gem_protect_skill(skill) == (skill_id in gem), skill_id
        actor = {**sample_actor}
        if skill_id in gem:
            assert skill_access.evaluate_skill_access(actor, skill_id, allow_instant=True)["usable"], skill_id
        skill_access.mark_gem_protect_used(actor, skill)
        assert bool(actor.get("used_gem_protect_this_battle")) == (skill_id in gem), skill_id
        if skill_id in gem:
            assert not skill_access.evaluate_skill_access(actor, skill_id, allow_instant=True)["usable"], skill_id


def test_cache_effect_tags_match_reviewed_snapshot(catalogs):
    from manager.catalog.skill_effect_tags import derive_skill_effect_tags

    fixture = Path(__file__).with_name("fixtures") / "skill_effect_tags.json"
    expected = json.loads(fixture.read_text(encoding="utf-8"))
    assert {skill_id: derive_skill_effect_tags(payload["特記処理"])
            for skill_id, payload in catalogs.items()} == expected


def test_fissure_tag_only_marks_the_17_skills_that_apply_it(catalogs):
    from manager.catalog.skill_effect_tags import derive_skill_effect_tags

    tags = {skill_id: set(derive_skill_effect_tags(payload["特記処理"]))
            for skill_id, payload in catalogs.items()}
    assert {skill_id for skill_id, values in tags.items() if "亀裂付与" in values} == {
        "E-03", "E-08", "E-33", "Mp-01", "Mp-02", "Mp-03", "Mp-05", "Mp-06", "Mp-08",
        "Mp-13", "Pb-09", "Pp-02", "Pp-04", "Pp-08", "Pp-13", "Pp-14", "Ps-09",
    }
    assert not tags["Pp-03"]
    assert all("亀裂参照" in tags[skill_id] for skill_id in
               ("Mp-11", "Mp-12", "Mp-14", "Ms-06", "Pp-01", "Pp-07", "Pp-10"))
    assert all("亀裂崩壊" in tags[skill_id] for skill_id in ("Mp-04", "Pb-07", "Pp-05", "Pp-06"))
    assert "破裂爆発" in tags["Pp-06"]
    assert "血漿転化" in tags["Ms-14"]
    assert "爆破誘導" in tags["Pb-15"]
    assert "破裂付与" in tags["Mb-08"]


def test_tags_read_glossary_display_names_and_implicit_costs(catalogs):
    from manager.catalog.skill_effect_tags import derive_skill_effect_tags

    extensions.all_glossary_data["W-04"].update(display_name="ひび", synonyms=["亀裂"])
    extensions.all_glossary_data["W-05"]["display_name"] = "ひび崩壊"
    rule = {
        "power_bonus": [{"param": "buff_count:凝魔", "condition": {"param": "亀裂"}}],
        "effects": [
            {"type": "APPLY_STATE", "state_name": "亀裂", "value": -2},
            {"type": "APPLY_STATE", "state_name": "出血", "value": 0},
            {"type": "MULTIPLY_STATE", "state_name": "破裂", "value": 1},
            {"type": "CUSTOM_EFFECT", "value": "FISSURE_COLLAPSE"},
        ],
        "cost": [{"type": "出血", "value": 1}, {"type": "MP", "value": 1}],
    }
    assert set(derive_skill_effect_tags(rule)) == {
        "凝魔参照", "ひび参照", "ひび消費", "ひび崩壊", "破裂爆発", "出血消費",
    }


def test_load_order_reads_glossary_and_buffs_before_skills():
    from manager.catalog.kinds import KINDS, LOAD_ORDER

    assert sorted(LOAD_ORDER) == sorted(KINDS)
    assert LOAD_ORDER.index("skill") > max(LOAD_ORDER.index("glossary"), LOAD_ORDER.index("buff"))
