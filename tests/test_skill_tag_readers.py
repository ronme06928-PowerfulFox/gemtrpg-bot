import shutil
import subprocess

import pytest

from events.battle import intent_targets
from manager.battle import skill_rules
from manager.battle import effect_presentation, evade_slot_selector, match_rules, pve_intent_planner, skill_access, skill_rules
from manager.battle.condition_eval import check_condition


@pytest.mark.parametrize("tag", ["回避付与", "防御参照", "守備消費", "attack", "EVADE", "defense", "ガード", " 回避"])
def test_role_ignores_similar_tags_and_names(monkeypatch, tag):
    skill = {"tags": [tag], "name": "回避防御", "id": "evade-guard"}
    monkeypatch.setitem(evade_slot_selector.all_skill_data, skill["id"], skill)
    assert skill_rules._resolve_skill_role(skill) == "attack"
    assert not skill_rules.is_evade_skill(skill)
    assert not skill_rules.is_attack_skill(skill)
    assert not evade_slot_selector._is_evade_skill(skill["id"])
    assert not match_rules.is_defense_or_evasion_skill(skill)


def test_rule_tag_can_provide_role_when_classification_is_absent(monkeypatch):
    skill = {"rule_data": {"tags": ["回避"]}}
    monkeypatch.setitem(evade_slot_selector.all_skill_data, "granted", skill)
    assert skill_rules._resolve_skill_role(skill) == "evade"
    assert skill_rules.is_evade_skill(skill)
    assert evade_slot_selector._is_evade_skill("granted")
    assert match_rules.is_defense_or_evasion_skill(skill)


@pytest.mark.parametrize(("reader", "tag", "alias"), [
    (skill_rules._is_hard_skill, "強硬スキル", "強硬"),
    (match_rules.is_hard_skill, "強硬スキル", "hard_skill"),
    (skill_rules._is_feint_skill, "牽制スキル", "牽制"),
    (match_rules.is_feint_skill, "牽制スキル", "feint_skill"),
    (match_rules.is_unmatchable_skill, "マッチ不可", "unmatchable"),
    (skill_access.is_gem_protect_skill, "宝石の加護", "宝石の加護スキル"),
])
def test_combat_flags_require_exact_tags(reader, tag, alias):
    assert reader({"rule_data": {"tags": [tag]}})
    for impostor in (alias, alias.upper(), tag + "付与", " " + tag):
        assert not reader({"name": alias, "tags": [impostor]})


def test_no_damage_uses_exact_tag():
    assert not skill_rules._skill_deals_damage({"tags": ["非ダメージ"]})
    assert skill_rules._skill_deals_damage({"tags": ["No_Damage", "非ダメージスキル", "非ダメージ付与"]})


def test_self_destruct_uses_exact_tag():
    actor = {"hp": 1}
    assert effect_presentation.will_self_destruct(actor, {"tags": ["自滅"]})
    assert not effect_presentation.will_self_destruct(actor, {"tags": ["自壊", "自滅付与"]})


@pytest.mark.parametrize(("tags", "scope", "mass", "instant"), [
    (["自己対象"], "self", None, False),
    (["同陣営指定"], "ally", None, False),
    (["広域"], "enemy", "mass_individual", False),
    (["即時発動"], "enemy", None, True),
    (["自己対象付与", "同陣営指定付与", "広域付与", "即時発動付与"], "enemy", None, False),
    (["ALLY_TARGET", "SELF_TARGET", "mass_summation", "instant", "immediate", "no_redirect"], "enemy", None, False),
])
def test_select_and_pve_use_exact_target_and_instant_tags(monkeypatch, tags, scope, mass, instant):
    skill = {"rule_data": {"tags": tags}}
    catalog = {"tag-test": skill}
    for module in (intent_targets, pve_intent_planner, skill_access):
        monkeypatch.setattr(module, "all_skill_data", catalog)
    assert skill_rules._infer_target_scope_from_skill_data(skill) == scope
    assert intent_targets._infer_target_scope_from_skill("tag-test") == scope
    assert pve_intent_planner._infer_target_scope_from_skill("tag-test") == scope
    select = intent_targets._build_tags("tag-test", None)
    pve = pve_intent_planner._build_pve_intent_tags("tag-test")
    assert (select["mass_type"], select["instant"]) == (mass, instant)
    assert (pve["mass_type"], pve["instant"]) == (mass, instant)
    assert select["no_redirect"] == (scope in {"self", "ally"})
    assert not pve["no_redirect"]
    assert skill_access.evaluate_skill_access({}, "tag-test")["usable"] is not instant
    assert skill_access.evaluate_skill_access({}, "tag-test", allow_instant=True)["usable"]


def test_skill_access_tag_conditions_are_case_sensitive():
    skill = skill_access.build_skill_reference("tag-test", {"tags": ["Phase_A", "回避付与"]})
    assert skill_access._match_rule(skill, {"tags": ["Phase_A"]})
    assert not skill_access._match_rule(skill, {"tags": ["phase_a", "回避", " Phase_A"]})


@pytest.mark.parametrize("source", ["skill", "actor_skill", "target_skill"])
def test_effect_tag_conditions_read_whole_array_elements(source):
    condition = {"source": source, "param": "tags", "operator": "CONTAINS", "value": "回避"}
    for tags, expected in [(["回避"], True), (["回避付与"], False), ("回避付与", False)]:
        skill = {"tags": tags}
        assert check_condition(condition, {}, {}, actor_skill_data=skill, target_skill_data=skill) is expected


def test_declare_panel_does_not_interpret_aliases_or_partial_tags():
    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js が必要")
    result = subprocess.run([node, "--input-type=module", "-"], input="""
import assert from 'node:assert/strict';
import { declarePanel } from './static/js/battle/components/DeclarePanel.js';
globalThis.window = { allSkillData: {
    similar: { tags: ['広域付与', 'ALLY_TARGET', '即時発動付与', ' 即時発動'] },
    actual: { rule_data: { tags: ['広域', '同陣営指定', '即時発動'] } },
    sum: { '距離': '広域-合算', tags: ['広域'] },
} };
for (const [id, scope, type, instant] of [
    ['similar', 'enemy', 'single_slot', false],
    ['actual', 'ally', 'mass_individual', true],
    ['sum', 'enemy', 'mass_summation', false],
]) {
    assert.equal(declarePanel._inferTargetScopeFromSkill(id), scope);
    assert.equal(declarePanel._inferTargetTypeFromSkill(id), type);
    assert.equal(declarePanel._isInstantSkillData(window.allSkillData[id]), instant);
}
""", text=True, encoding="utf-8", capture_output=True)
    assert result.returncode == 0, result.stderr
