from extensions import all_skill_data as _default_all_skill_data
from manager.dice_roller import roll_dice as _default_roll_dice
from manager.game_logic import (
    calculate_skill_preview as _default_calculate_skill_preview,
    get_status_value as _default_get_status_value,
)
from manager.room_manager import (
    _update_char_stat as _default_update_char_stat,
    get_room_state as _default_get_room_state,
)
from manager.logs import setup_logger
from manager.battle.origin_power import apply_origin_power_floor

logger = setup_logger(__name__)
all_skill_data = _default_all_skill_data
calculate_skill_preview = _default_calculate_skill_preview
get_status_value = _default_get_status_value
roll_dice = _default_roll_dice
_update_char_stat = _default_update_char_stat
get_room_state = _default_get_room_state

# Dependency placeholders are rebound from core at runtime.
# This keeps behavior aligned with core-level monkeypatches in tests.

def _trigger_skill_timing_effects(*_args, **_kwargs):
    return {}


def _consume_fear_dice_reduction(room, actor, preview):
    reduction = int((preview or {}).get('senritsu_dice_reduction', 0) or 0)
    if reduction > 0:
        current = int(get_status_value(actor, "戦慄") or 0)
        _update_char_stat(room, actor, "戦慄", max(0, current - reduction), username="[戦慄消費]")


def _roll_power_for_slot(battle_state, slot_id, intents_override=None):
    from manager.battle.effect_presentation import step_effects_collector
    if not isinstance(intents_override, dict):
        intents_override = battle_state.get('__resolve_intents_override')
    intents = intents_override if isinstance(intents_override, dict) else battle_state.get('intents', {})
    intent = intents.get(slot_id, {})
    skill_id = intent.get('skill_id')
    if not skill_id:
        return 0

    skill_data = all_skill_data.get(skill_id, {}) if isinstance(all_skill_data, dict) else {}
    slots = battle_state.get('slots', {}) if isinstance(battle_state, dict) else {}
    slot_data = slots.get(slot_id, {}) if isinstance(slots, dict) else {}
    attacker_actor_id = slot_data.get('actor_id')
    target = intent.get('target', {}) if isinstance(intent, dict) else {}

    target_slot_id = None
    if isinstance(target, dict) and target.get('type') == 'single_slot':
        target_slot_id = target.get('slot_id')
    elif isinstance(target, dict) and target.get('type') in ['mass_individual', 'mass_summation']:
        # For mass skills, pick one representative defender (highest initiative) for preview context.
        candidates = []
        attacker_team = slot_data.get('team')
        for defender_slot_id, defender_intent in intents.items():
            if not isinstance(defender_intent, dict) or not defender_intent.get('committed', False):
                continue
            defender_target = defender_intent.get('target', {}) or {}
            if defender_target.get('type') != 'single_slot':
                continue
            if defender_target.get('slot_id') != slot_id:
                continue
            defender_slot_data = slots.get(defender_slot_id, {}) if isinstance(slots, dict) else {}
            if attacker_team and defender_slot_data.get('team') == attacker_team:
                continue
            candidates.append((
                -int(defender_slot_data.get('initiative', 0) or 0),
                str(defender_slot_id),
                defender_slot_id,
            ))
        if candidates:
            candidates.sort()
            target_slot_id = candidates[0][2]

    room_state = battle_state.get('__room_state_ref__') if isinstance(battle_state, dict) else None
    if not isinstance(room_state, dict):
        room_name = battle_state.get('__room_name') if isinstance(battle_state, dict) else None
        if room_name:
            room_state = get_room_state(room_name)
    if isinstance(room_state, dict):
        chars_by_id = {
            c.get('id'): c
            for c in room_state.get('characters', [])
            if isinstance(c, dict) and c.get('id')
        }
        attacker_char = chars_by_id.get(attacker_actor_id)
        defender_char = None
        if target_slot_id and isinstance(slots, dict):
            defender_slot_data = slots.get(target_slot_id, {}) or {}
            defender_char = chars_by_id.get(defender_slot_data.get('actor_id'))
        defender_skill_data = None
        if target_slot_id and isinstance(intents.get(target_slot_id), dict):
            defender_skill_id = intents.get(target_slot_id, {}).get('skill_id')
            if defender_skill_id and isinstance(all_skill_data, dict):
                defender_skill_data = all_skill_data.get(defender_skill_id, {})

        if isinstance(attacker_char, dict) and isinstance(skill_data, dict):
            try:
                attacker_char['_base_power_bonus'] = 0
                attacker_char['_final_power_bonus'] = 0
                if isinstance(defender_char, dict):
                    defender_char['_base_power_bonus'] = 0
                    defender_char['_final_power_bonus'] = 0
                room_name = battle_state.get('__room_name') if isinstance(battle_state, dict) else None
                if room_name:
                    _trigger_skill_timing_effects(
                        room=room_name,
                        state=room_state,
                        characters_by_id=chars_by_id,
                        timing='BEFORE_POWER_ROLL',
                        actor_char=attacker_char,
                        target_char=defender_char or attacker_char,
                        skill_data=skill_data,
                        target_skill_data=defender_skill_data,
                        base_damage=0,
                        emit_source='before_power_roll',
                        fired_effects=step_effects_collector(),
                    )
                context = {
                    'room_state': room_state,
                    'battle_state': room_state.get('battle_state', {}) if isinstance(room_state, dict) else {},
                    'timeline': room_state.get('timeline', []) if isinstance(room_state, dict) else [],
                    'characters': room_state.get('characters', []) if isinstance(room_state, dict) else [],
                }
                preview = calculate_skill_preview(attacker_char, defender_char or attacker_char, skill_data, context=context)
                final_command = (preview or {}).get('final_command') or "0"
            except Exception as e:
                logger.warning(
                    "[roll_power_slot] preview failed slot=%s skill=%s target_slot=%s error=%s",
                    slot_id, skill_id, target_slot_id, e
                )
            else:
                total = int(apply_origin_power_floor(roll_dice(final_command), defender_char).get('total', 0) or 0)
                _consume_fear_dice_reduction(room_name, attacker_char, preview)
                logger.info(
                    "[roll_power_slot] slot=%s skill=%s command=%s total=%s mode=preview target_slot=%s",
                    slot_id, skill_id, final_command, total, target_slot_id
                )
                return max(0, total)

    # Fallback: static power expression from skill data.
    try:
        base_power = int(
            skill_data.get(
                '基礎威力',
                skill_data.get('base_power', 0)
            ) or 0
        )
    except Exception:
        base_power = 0
    dice_part = str(
        skill_data.get(
            'ダイス威力',
            skill_data.get('dice_power', '')
        ) or ''
    ).strip()
    if base_power and dice_part:
        command = f"{base_power}{dice_part}" if dice_part.startswith(('+', '-')) else f"{base_power}+{dice_part}"
    elif dice_part:
        command = dice_part
    elif base_power:
        command = str(base_power)
    else:
        command = "1d20"

    try:
        total = int((roll_dice(command) or {}).get('total', 0) or 0)
    except Exception:
        total = 0
    logger.info(
        "[roll_power_slot] slot=%s skill=%s command=%s total=%s mode=fallback",
        slot_id, skill_id, command, total
    )
    return max(0, total)
