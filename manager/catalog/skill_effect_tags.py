"""特記処理から配信用のスキルタグを導く。"""

import extensions
from manager.battle.condition_eval import _parse_state_stack_sum_param
from manager.battle.effect_glossary_map import CONVERT_RESOURCE_TERMS, CUSTOM_EFFECT_TERMS, effect_term
from manager.skill_tag_names import Tag


STATE_CATEGORIES = {"状態異常", "バフ", "デバフ"}
CUSTOM_EFFECT_TAG_RULES = {
    "出血氾濫": "term",
    "破裂爆発": "term",
    "亀裂崩壊_DAMAGE": "term",
    "FISSURE_COLLAPSE": "term_and_trigger",
    "戦慄殺到": "term",
    "荊棘飛散": "term",
    "APPLY_SKILL_DAMAGE_AGAIN": None,
    "END_ROUND_IMMEDIATELY": None,
    "DEAL_TARGET_MAX_HP_DAMAGE": None,
}


def _objects(value):
    if isinstance(value, dict):
        yield value
    elif isinstance(value, list):
        yield from (row for row in value if isinstance(row, dict))


def _number(effect, convert, default):
    try:
        return convert(effect.get("value", default))
    except (TypeError, ValueError, OverflowError):
        return default


def _state_terms(glossary):
    return [row for row in glossary.values()
            if row.get("category") in STATE_CATEGORIES and row.get("display_name")]


def effect_tag_names(glossary):
    """現在のスキルが使っていない名前も含め、効果から作れるタグを返す。"""
    tags = {row["display_name"] + suffix for row in _state_terms(glossary)
            for suffix in ("付与", "参照", "消費")}
    tags.add(Tag.HARD)
    term_ids = {CUSTOM_EFFECT_TERMS[effect] for effect, rule in CUSTOM_EFFECT_TAG_RULES.items() if rule}
    term_ids.update(term_id for _, _, term_id in CONVERT_RESOURCE_TERMS.values())
    for term_id in term_ids:
        term = glossary.get(term_id, {})
        if term.get("category") == "効果" and (name := term.get("display_name", "").strip()):
            tags.add(name)
    return tags


class _TagDerivation:
    def __init__(self, glossary, buffs):
        self.glossary = glossary
        self.buffs = buffs
        self.tags = {}
        states = _state_terms(glossary)
        self.state_names = {alias: row["display_name"] for row in states for alias in row.get("synonyms", [])}
        # 表示名と同義語が重なる場合は表示名を優先する。
        self.state_names.update({row["display_name"]: row["display_name"] for row in states})

    def state(self, name, suffix):
        if isinstance(name, str) and (display_name := self.state_names.get(name.strip())):
            self.tags[display_name + suffix] = None

    def reference(self, param):
        if not isinstance(param, str):
            return
        names = _parse_state_stack_sum_param(param)
        if names:
            for name in sorted(names):
                self.state(name, "参照")
            return
        param = param.strip()
        if param.lower().startswith("buff_count:"):
            param = param.split(":", 1)[1]
        else:
            param = param.removesuffix("_count")
        self.state(param, "参照")

    def condition(self, row):
        condition = row.get("condition")
        if isinstance(condition, dict):
            self.reference(condition.get("param"))

    def named_effect(self, effect, resource=None):
        term = effect_term(effect, resource, glossary=self.glossary)
        if term and self.glossary[term[0]].get("category") == "効果":
            self.tags[term[1]] = None

    def apply_state(self, effect):
        value = _number(effect, int, 0)
        if value:
            self.state(effect.get("state_name") or effect.get("name"), "付与" if value > 0 else "消費")

    def apply_state_per_n(self, effect):
        self.state(effect.get("state_name"), "付与")
        self.reference(effect.get("source_param"))

    def multiply_state(self, effect):
        if _number(effect, float, 1) > 1:
            self.state(effect.get("state_name"), "付与")

    def apply_buff(self, effect):
        name = effect.get("buff_name")
        buff_id = effect.get("buff_id")
        if not name and isinstance(buff_id, str):
            name = self.buffs.get(buff_id, {}).get("name")
        self.state(name, "付与")

    def consume_buff(self, effect):
        self.state(effect.get("buff_name"), "消費")
        for gain in _objects(effect.get("gains")):
            kind = str(gain.get("type", "")).strip().upper()
            if kind in {"STATE", "APPLY_STATE"}:
                self.apply_state(gain)
            elif kind in {"BUFF", "APPLY_BUFF"}:
                self.apply_buff(gain)

    def custom_effect(self, effect):
        value = effect.get("value")
        rule = CUSTOM_EFFECT_TAG_RULES.get(value) if isinstance(value, str) else None
        if rule:
            self.named_effect(effect)
        if rule == "term_and_trigger":
            data = effect.get("data")
            triggered = data.get("triggered_effect", "破裂爆発") if isinstance(data, dict) else "破裂爆発"
            if isinstance(triggered, str) and CUSTOM_EFFECT_TAG_RULES.get(triggered):
                self.named_effect({"type": "CUSTOM_EFFECT", "value": triggered})

    def convert_resource(self, effect):
        name = effect.get("resource_name") or effect.get("resource") or effect.get("buff_name")
        self.named_effect(effect, {"name": name})

    def reuse_skill(self, effect):
        cost = effect.get("stack_reuse_cost")
        if isinstance(cost, dict):
            self.state(cost.get("buff_name"), "消費")


# None は、そのタイプからタグを導かないという決定。condition はタイプにかかわらず読む。
EFFECT_TAG_RULES = {
    "APPLY_STATE": _TagDerivation.apply_state,
    "APPLY_STATE_PER_N": _TagDerivation.apply_state_per_n,
    "MULTIPLY_STATE": _TagDerivation.multiply_state,
    "APPLY_BUFF": _TagDerivation.apply_buff,
    "APPLY_BUFF_PER_N": _TagDerivation.apply_buff,
    "CONSUME_BUFF_COUNT_FOR_GAIN": _TagDerivation.consume_buff,
    "CONSUME_BUFF_COUNT_FOR_POWER": _TagDerivation.consume_buff,
    "CUSTOM_EFFECT": _TagDerivation.custom_effect,
    "CONVERT_STACK_RESOURCE_VARIANT": _TagDerivation.convert_resource,
    "USE_SKILL_AGAIN": _TagDerivation.reuse_skill,
    "REUSE_DIE": None,
    "APPLY_FISSURE_BUFFED": None,
    "APPLY_BUFF_FROM_CHARACTER_COUNT": None,
    "REMOVE_BUFF": None,
    "DAMAGE_BONUS": None,
    "MODIFY_ROLL": None,
    "MODIFY_BASE_POWER": None,
    "MODIFY_MATCH_POWER": None,
    "FORCE_UNOPPOSED": None,
    "DRAIN_HP": None,
    "GRANT_SKILL": None,
    "REVEAL_PASSIVE": None,
    "SUMMON_CHARACTER": None,
    "SCHEDULE_EFFECT": None,
}


def derive_skill_effect_tags(rule, *, glossary=None, buffs=None):
    """効果、威力補正、コストの順に読み、最初に出たタグを残す。"""
    if not isinstance(rule, dict):
        return []
    derivation = _TagDerivation(
        extensions.all_glossary_data if glossary is None else glossary,
        extensions.all_buff_data if buffs is None else buffs,
    )
    for effect in _objects(rule.get("effects")):
        kind = str(effect.get("type", "CUSTOM_EFFECT")).strip().upper()
        handler = EFFECT_TAG_RULES.get(kind)
        if handler:
            handler(derivation, {**effect, "type": kind})
        derivation.condition(effect)
    for bonus in _objects(rule.get("power_bonus")):
        derivation.reference(bonus.get("param"))
        derivation.condition(bonus)
    for cost in _objects(rule.get("cost")):
        derivation.state(cost.get("type"), "消費")
    if rule.get("hard_dice"):
        derivation.tags[Tag.HARD] = None
    return list(derivation.tags)
