from manager.skill_tag_names import Tag
from manager.json_rule_v2 import extract_and_normalize_skill_rule_data, JsonRuleV2Error


def _extract_rule_data_from_skill(skill_data, *, raise_on_error=False, strict=True):
    try:
        skill_id = ""
        if isinstance(skill_data, dict):
            skill_id = str(skill_data.get("id", "") or "").strip()
        return extract_and_normalize_skill_rule_data(
            skill_data,
            skill_id=skill_id,
            strict=strict,
        )
    except JsonRuleV2Error:
        if raise_on_error:
            raise
        return {}
    except Exception:
        if raise_on_error:
            raise
        return {}


def _extract_skill_cost_entries(skill_data):
    if not isinstance(skill_data, dict):
        return []
    direct = skill_data.get('cost')
    if isinstance(direct, list):
        return direct
    rule_data = _extract_rule_data_from_skill(skill_data)
    rule_cost = rule_data.get('cost', [])
    if isinstance(rule_cost, list):
        return rule_cost
    return []

def _has_skill_tag(skill_data, tag_name):
    return tag_name in _collect_skill_tags(skill_data)


def _skill_deals_damage(skill_data):
    if not isinstance(skill_data, dict):
        return True
    direct = skill_data.get('deals_damage')
    if isinstance(direct, bool):
        return direct
    if _resolve_skill_role(skill_data) in {'defense', 'evade'}:
        return False

    rule_data = _extract_rule_data_from_skill(skill_data)
    if isinstance(rule_data, dict) and isinstance(rule_data.get('deals_damage'), bool):
        return bool(rule_data.get('deals_damage'))

    return Tag.NO_DAMAGE not in _collect_skill_tags(skill_data, rule_data)


def _is_hard_skill(skill_data):
    return _has_skill_tag(skill_data, Tag.HARD)


def _is_feint_skill(skill_data):
    return _has_skill_tag(skill_data, Tag.FEINT)


def _is_normal_skill(skill_data):
    return (not _is_hard_skill(skill_data)) and (not _is_feint_skill(skill_data))


def _collect_skill_tags(skill_data, rule_data=None):
    if not isinstance(skill_data, dict):
        return []
    if rule_data is None:
        rule_data = _extract_rule_data_from_skill(skill_data)
    tags = []
    for source in (skill_data, rule_data):
        values = source.get('tags') if isinstance(source, dict) else None
        if isinstance(values, list):
            tags.extend(tag for tag in values if isinstance(tag, str) and tag)
    return tags


def _resolve_skill_category(skill_data):
    if not isinstance(skill_data, dict):
        return ''
    # Existing rule JSON is primarily Japanese.  Prefer Japanese aliases when
    # mixed keys are present so old definitions keep their intended meaning.
    for key in ('分類', 'カテゴリ', 'category', 'type', 'attribute'):
        value = skill_data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    rule_data = _extract_rule_data_from_skill(skill_data)
    if isinstance(rule_data, dict):
        for key in ('分類', 'カテゴリ', 'category', 'type', 'attribute'):
            value = rule_data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return ''


def _normalize_target_scope(raw_value, default='enemy'):
    text = str(raw_value or '').strip().lower()
    if text in ['', 'default', 'auto']:
        return str(default or 'enemy')
    if text in ['self', 'self_only', 'caster', '自分', '自分対象', '自身', '自己対象']:
        return 'self'
    if text in [
        'enemy', 'enemies', 'foe', 'opponent', 'opponents',
        'opposing_team', '敵', '敵指定', '敵陣営指定', '敵側', '敵対', '相手チーム', '相手陣営',
        '相手チーム対象', '相手チーム指定', '相手陣営対象', '相手陣営指定',
    ]:
        return 'enemy'
    if text in [
        'ally', 'allies', 'friend', 'friends',
        'same_team', '味方', '味方指定', '味方対象', '味方全体', '味方全員',
        '同陣営', '同陣営対象', '同陣営指定', '同じチーム', '同じチーム対象', '同じチーム指定',
    ]:
        return 'ally'
    if text in ['any', 'all', 'both', '全体', 'all_targets']:
        return 'any'
    return str(default or 'enemy')


def _infer_target_scope_from_skill_data(skill_data):
    if not isinstance(skill_data, dict):
        return 'enemy'
    rule_data = _extract_rule_data_from_skill(skill_data)
    candidates = [
        skill_data.get('target_scope'),
        skill_data.get('targetScope'),
        skill_data.get('target_team'),
        skill_data.get('targetTeam'),
        rule_data.get('target_scope') if isinstance(rule_data, dict) else None,
        rule_data.get('targetScope') if isinstance(rule_data, dict) else None,
        rule_data.get('target_team') if isinstance(rule_data, dict) else None,
        rule_data.get('targetTeam') if isinstance(rule_data, dict) else None,
    ]
    for raw in candidates:
        if raw not in [None, '']:
            return _normalize_target_scope(raw, default='enemy')

    tags = _collect_skill_tags(skill_data, rule_data)
    if Tag.SELF_TARGET in tags:
        return 'self'
    if Tag.ALLY_TARGET in tags:
        return 'ally'
    return 'enemy'


_MASS_TYPES = {
    'mass_summation': 'mass_summation',
    'summation': 'mass_summation',
    'sum': 'mass_summation',
    '広域-合算': 'mass_summation',
    '合算': 'mass_summation',
    'mass_individual': 'mass_individual',
    'individual': 'mass_individual',
    '広域-個別': 'mass_individual',
    '個別': 'mass_individual',
    Tag.WIDE: 'mass_individual',
}


def _infer_mass_type_from_skill_data(skill_data):
    if not isinstance(skill_data, dict):
        return None
    rule = _extract_rule_data_from_skill(skill_data)
    for keys in (('mass_type', 'target_type', 'targeting', 'targetType'),
                 ('距離', '射程', 'distance', '分類', 'カテゴリ', 'category', '対象', 'target')):
        for source in (skill_data, rule):
            for key in keys:
                value = source.get(key)
                if isinstance(value, str) and (mass_type := _MASS_TYPES.get(value.strip().lower())):
                    return mass_type
    return 'mass_individual' if Tag.WIDE in _collect_skill_tags(skill_data, rule) else None


def _is_ally_target_skill_data(skill_data):
    return _infer_target_scope_from_skill_data(skill_data) == 'ally'


def _canonical_slot_team(team_value):
    text = str(team_value or '').strip().lower()
    if text in ['ally', 'player', 'friend', 'friends']:
        return 'ally'
    if text in ['enemy', 'foe', 'opponent', 'boss', 'npc']:
        return 'enemy'
    return None


def _is_same_team_slot_pair(slots, slot_a, slot_b):
    if not isinstance(slots, dict):
        return False
    team_a = _canonical_slot_team((slots.get(slot_a) or {}).get('team'))
    team_b = _canonical_slot_team((slots.get(slot_b) or {}).get('team'))
    return bool(team_a and team_b and team_a == team_b)


def _is_non_clashable_ally_support_pair(slots, slot_a, slot_b, skill_data_a=None, skill_data_b=None):
    if not _is_same_team_slot_pair(slots, slot_a, slot_b):
        return False
    if _is_ally_target_skill_data(skill_data_a):
        return True
    if _is_ally_target_skill_data(skill_data_b):
        return True
    return False


def is_reciprocal_clash(slots, slot_a, slot_b, intent_b, skill_a, skill_b, *, contested=False):
    """The single resolver's reciprocal pairing rule, without advancing state."""
    return bool(not contested and isinstance(intent_b, dict) and intent_b.get('committed', False)
                and intent_b.get('skill_id') and intent_b.get('target', {}).get('type') == 'single_slot'
                and intent_b.get('target', {}).get('slot_id') == slot_a
                and not _is_non_clashable_ally_support_pair(slots, slot_a, slot_b, skill_a, skill_b))


def _resolve_skill_role(skill_data):
    category = _resolve_skill_category(skill_data)
    tags = _collect_skill_tags(skill_data)
    if category.lower() in {Tag.EVADE, 'evade', 'evasion', 'dodge'} or Tag.EVADE in tags:
        return 'evade'
    if category.lower() in {Tag.DEFENSE, 'defense', 'defence', 'guard', 'block'} or (
        Tag.DEFENSE in tags or Tag.GUARD in tags
    ):
        return 'defense'
    return 'attack'


def _get_forced_clash_no_effect_reason(attacker_skill_data, defender_skill_data):
    attacker_role = _resolve_skill_role(attacker_skill_data)
    defender_role = _resolve_skill_role(defender_skill_data)
    roles = {attacker_role, defender_role}
    if roles == {'defense', 'evade'}:
        return 'defense_evade_no_match'
    if attacker_role == 'evade' and defender_role == 'evade':
        return 'evade_evade_no_match'
    return None


def _get_inherent_skill_cancel_reason(attacker_skill_data, defender_skill_data):
    attacker_role = _resolve_skill_role(attacker_skill_data)
    defender_role = _resolve_skill_role(defender_skill_data)
    roles = {attacker_role, defender_role}
    if roles == {'defense', 'evade'}:
        return 'defense_evade_fizzle'
    if attacker_role == 'evade' and defender_role == 'evade':
        return 'evade_evade_fizzle'
    if roles == {'defense'}:
        return 'defense_defense_fizzle'
    return None

def _normalize_effect_timing(value):
    return str(value or '').strip().upper()


def _effect_targets_self(effect):
    if not isinstance(effect, dict):
        return False
    target = str(effect.get('target') or '').strip().lower()
    if target in ['', 'self', 'source', 'actor', 'caster', 'owner']:
        return True
    return False


def _estimate_immediate_self_fp_gain(skill_data):
    """
    Estimate immediate self FP gain that can occur during clash execution.
    This intentionally ignores END_ROUND style delayed effects.
    """
    rule_data = _extract_rule_data_from_skill(skill_data)
    if not isinstance(rule_data, dict):
        return 0
    effects = rule_data.get('effects', [])
    if not isinstance(effects, list):
        return 0

    # Timings that can contribute FP before/within duel resolution.
    immediate_timings = {'PRE_MATCH', 'WIN', 'HIT', 'UNOPPOSED'}
    total = 0
    for effect in effects:
        if not isinstance(effect, dict):
            continue
        if str(effect.get('type') or '').strip().upper() != 'APPLY_STATE':
            continue
        state_name = str(effect.get('state_name') or effect.get('name') or '').strip().upper()
        if state_name != 'FP':
            continue
        if not _effect_targets_self(effect):
            continue
        if _normalize_effect_timing(effect.get('timing')) not in immediate_timings:
            continue
        try:
            value = int(effect.get('value', 0))
        except Exception:
            value = 0
        if value > 0:
            total += value
    return total


def _skill_has_direct_fp_gain(skill_data):
    return _estimate_immediate_self_fp_gain(skill_data) > 0


def is_attack_skill(skill_data):
    category = _resolve_skill_category(skill_data)
    if category in {Tag.DEFENSE, Tag.EVADE, '回復', '補助'}:
        return False

    for tag in _collect_skill_tags(skill_data):
        if tag == Tag.ATTACK:
            return True
        if tag in {Tag.DEFENSE, Tag.EVADE, Tag.GUARD}:
            return False

    return category in {'物理', '魔法', Tag.ATTACK}


def is_evade_skill(skill_data):
    return _resolve_skill_category(skill_data) == Tag.EVADE or Tag.EVADE in _collect_skill_tags(skill_data)
