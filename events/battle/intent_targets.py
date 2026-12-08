# events/battle/intent_targets.py
from extensions import all_skill_data
from manager.battle.skill_rules import (
    _collect_skill_tags,
    _extract_rule_data_from_skill,
    _infer_mass_type_from_skill_data,
    _infer_target_scope_from_skill_data,
    _normalize_target_scope,
)
from manager.skill_tag_names import Tag


def _default_intent_tags(existing=None):
    tags = dict(existing or {})
    tags.setdefault('instant', False)
    tags.setdefault('mass_type', None)
    tags.setdefault('no_redirect', False)
    return tags

def _default_target(target):
    if isinstance(target, dict):
        target_type = target.get('type', 'none')
        if target_type not in ['single_slot', 'mass_individual', 'mass_summation', 'none', 'random_single']:
            target_type = 'none'
        return {
            'type': target_type,
            'slot_id': target.get('slot_id'),
            'random_target_scope': target.get('random_target_scope', 'enemy'),
        }
    return {'type': 'none', 'slot_id': None}

def _normalize_target_slot_id(value):
    if value is None:
        return None
    if isinstance(value, str):
        text = value.strip()
        return text if text else None
    return str(value)

def _validate_and_normalize_target(target, state, allow_none=True):
    normalized = _default_target(target)
    target_type = normalized.get('type')
    slot_id = _normalize_target_slot_id(normalized.get('slot_id'))

    if target_type == 'none':
        if not allow_none:
            return None, 'target.type none is not allowed here'
        return {'type': 'none', 'slot_id': None}, None

    if target_type == 'single_slot':
        if not slot_id:
            return None, 'single_slot target requires slot_id'
        if slot_id not in (state.get('slots', {}) or {}):
            return None, 'target.slot_id is unknown'
        return {'type': 'single_slot', 'slot_id': slot_id}, None

    if target_type in ['mass_individual', 'mass_summation']:
        return {'type': target_type, 'slot_id': None}, None

    if target_type == 'random_single':
        # ターゲットはまだ決定されていない。resolve時に resolve_random_intents() で確定される
        scope = str(normalized.get('random_target_scope') or 'enemy').strip()
        if scope not in ('enemy', 'ally', 'any'):
            scope = 'enemy'
        return {'type': 'random_single', 'slot_id': None, 'random_target_scope': scope}, None

    return None, 'invalid target.type'

def _infer_mass_type_from_skill(skill_id):
    return _infer_mass_type_from_skill_data(all_skill_data.get(skill_id))


def _infer_target_scope_from_skill(skill_id):
    return _infer_target_scope_from_skill_data(all_skill_data.get(skill_id))


def _resolve_slot_team(state, slot_id):
    if not isinstance(state, dict) or not slot_id:
        return None
    slots = state.get('slots', {}) or {}
    slot = slots.get(slot_id, {}) if isinstance(slots, dict) else {}
    team = str(slot.get('team', '') or '').strip().lower()
    if team in ['ally', 'enemy']:
        return team

    actor_id = slot.get('actor_id')
    chars = state.get('characters', []) if isinstance(state.get('characters'), list) else []
    actor = next((c for c in chars if str(c.get('id')) == str(actor_id)), None)
    actor_team = str((actor or {}).get('type', '') or '').strip().lower()
    if actor_team in ['ally', 'enemy']:
        return actor_team
    return None

def _validate_single_target_scope(state, source_slot_id, target_slot_id, target_scope):
    scope = _normalize_target_scope(target_scope, default='enemy')
    if scope == 'any':
        return None
    if scope == 'self':
        if str(source_slot_id or '') != str(target_slot_id or ''):
            return 'target_scope=self のため自分スロットのみ指定できます'
        return None
    source_team = _resolve_slot_team(state, source_slot_id)
    target_team = _resolve_slot_team(state, target_slot_id)
    if source_team not in ['ally', 'enemy'] or target_team not in ['ally', 'enemy']:
        return None
    if scope == 'enemy' and source_team == target_team:
        return 'target_scope=enemy のため味方スロットは指定できません'
    if scope == 'ally' and source_team != target_team:
        return 'target_scope=ally のため敵スロットは指定できません'
    return None

def _normalize_target_by_skill(skill_id, target, state=None, source_slot_id=None, allow_none=True):
    normalized = _default_target(target)
    inferred_mass = _infer_mass_type_from_skill(skill_id)
    if inferred_mass in ['mass_individual', 'mass_summation']:
        return {'type': inferred_mass, 'slot_id': None}, None

    target_scope = _infer_target_scope_from_skill(skill_id)
    if target_scope == 'self':
        if not source_slot_id:
            return None, 'self target requires source slot'
        return {'type': 'single_slot', 'slot_id': source_slot_id}, None

    if normalized.get('type') in ['mass_individual', 'mass_summation']:
        return None, 'this skill does not support mass target'
    if normalized.get('type') == 'none':
        if allow_none:
            return {'type': 'none', 'slot_id': None}, None
        return None, 'target.type none is not allowed here'
    if normalized.get('type') == 'single_slot':
        slot_id = _normalize_target_slot_id(normalized.get('slot_id'))
        if not slot_id:
            return None, 'single_slot target requires slot_id'
        if state and source_slot_id:
            target_scope = _infer_target_scope_from_skill(skill_id)
            scope_error = _validate_single_target_scope(state, source_slot_id, slot_id, target_scope)
            if scope_error:
                return None, scope_error
        return {'type': 'single_slot', 'slot_id': slot_id}, None
    return None, 'invalid target.type'

def _normalize_target_by_skill_compat(skill_id, target, state=None, source_slot_id=None, allow_none=True):
    """
    Backward-compat for tests/patches that monkeypatch _normalize_target_by_skill
    with older signatures.
    """
    try:
        return _normalize_target_by_skill(
            skill_id,
            target,
            state=state,
            source_slot_id=source_slot_id,
            allow_none=allow_none
        )
    except TypeError as e:
        msg = str(e)
        if 'unexpected keyword argument' in msg:
            try:
                return _normalize_target_by_skill(skill_id, target, allow_none=allow_none)
            except TypeError:
                return _normalize_target_by_skill(skill_id, target)
        raise

def _build_tags(skill_id, target):
    skill_tags = _collect_skill_tags(all_skill_data.get(skill_id))
    target_type = (target or {}).get('type')
    target_scope = _infer_target_scope_from_skill(skill_id)
    inferred_mass = _infer_mass_type_from_skill(skill_id)
    if inferred_mass in ['mass_individual', 'mass_summation']:
        mass_type = inferred_mass
    elif target_type in ['mass_individual', 'mass_summation']:
        mass_type = target_type
    else:
        mass_type = None
    return {
        'instant': Tag.INSTANT in skill_tags,
        'mass_type': mass_type,
        'no_redirect': target_scope in ['ally', 'self'],
    }


def _extract_skill_cost_entries(skill_data):
    if not isinstance(skill_data, dict):
        return []
    direct = skill_data.get('cost')
    if isinstance(direct, list):
        return direct

    rule_data = _extract_rule_data_from_skill(skill_data)
    if isinstance(rule_data, dict) and isinstance(rule_data.get('cost'), list):
        return rule_data.get('cost', [])
    return []

def _resolve_actor_for_slot(state, slot_id, room_id=None, get_room_state_fn=None):
    if not isinstance(state, dict) or not slot_id:
        return None
    slot = (state.get('slots', {}) or {}).get(slot_id)
    if not isinstance(slot, dict):
        return None
    actor_id = slot.get('actor_id')
    if not actor_id:
        return None
    chars = state.get('characters', []) if isinstance(state.get('characters'), list) else []
    actor = next((c for c in chars if str(c.get('id')) == str(actor_id)), None)
    if actor:
        return actor

    fallback_room_id = room_id
    if not fallback_room_id:
        fallback_room_id = str(state.get('room_id') or state.get('room') or '').strip()
    if not fallback_room_id:
        return None
    room_state = get_room_state_fn(fallback_room_id) if callable(get_room_state_fn) else {}
    room_state = room_state or {}
    room_chars = room_state.get('characters', []) if isinstance(room_state.get('characters'), list) else []
    return next((c for c in room_chars if str(c.get('id')) == str(actor_id)), None)
