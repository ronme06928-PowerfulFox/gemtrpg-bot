from manager.battle.hidden_passives import reveal_passive
import json
from manager.battle.action_slot_mode import is_round_action_locked
from extensions import all_skill_data, socketio

from manager.room_manager import (
    get_room_state, save_specific_room_state, broadcast_log,
    broadcast_state_update, _update_char_stat
)
from manager.skill_tag_names import Tag
from manager.game_logic import get_status_value, remove_buff, apply_buff, process_skill_effects
from manager.battle.runtime_actions import format_skill_name_for_log
from manager.battle.skill_rules import _has_skill_tag, _extract_rule_data_from_skill
from manager.summons.service import apply_summon_change
from manager.granted_skills.service import apply_grant_skill_change, consume_granted_skill_use
from manager.battle.skill_access import GEM_PROTECT_LIMIT_MESSAGE, is_gem_protect_skill, mark_gem_protect_used
from manager.logs import setup_logger

logger = setup_logger(__name__)

_room_save_specific_room_state = save_specific_room_state
def save_specific_room_state(room_name):
    try:
        return _room_save_specific_room_state(room_name)
    except Exception as exc:
        logger.error(f"save_specific_room_state failed room={room_name}: {exc}")
        return False

def _safe_emit(event_name, payload, **kwargs):
    emit_fn = getattr(socketio, "emit", None)
    if callable(emit_fn):
        try:
            emit_fn(event_name, payload, **kwargs)
        except Exception:
            return



def handle_skill_declaration(room, data, username, sid=None):
    state = get_room_state(room)
    if not state: return

    actor_id = data.get('actor_id')
    target_id = data.get('target_id')
    skill_id = data.get('skill_id')
    commit = data.get('commit', False)
    prefix = data.get('prefix')

    actor = next((c for c in state['characters'] if str(c.get('id')) == str(actor_id)), None)
    target = next((c for c in state['characters'] if str(c.get('id')) == str(target_id)), None)

    if not actor: return
    if commit and is_round_action_locked(actor, state.get("round")):
        _safe_emit('new_log', {'message': '途中参加したキャラクターは次のラウンドから行動できます。', 'type': 'error'}, to=sid or room)
        return


    skill_data = all_skill_data.get(skill_id)

    from manager.game_logic import calculate_skill_preview
    preview_context = {
        'room': room,
        'characters': state.get('characters', []),
        'timeline': state.get('timeline', []),
        'room_state': state,
        'battle_state': state.get('battle_state', {}),
    }
    preview = calculate_skill_preview(actor, target, skill_data, context=preview_context)

    result_data = {
        'side': 'attacker' if 'attacker' in prefix else 'defender',
        'skill_id': skill_id,
        'final_command': preview['final_command'],
        'min_damage': preview['min_damage'],
        'max_damage': preview['max_damage'],
        'skill_details': preview['skill_details'],
        'correction_details': preview['correction_details'],
        'senritsu_dice_reduction': preview['senritsu_dice_reduction'],
        'senritsu_penalty': preview['senritsu_dice_reduction'],
        'power_breakdown': preview.get('power_breakdown', {}),
        'declared': commit,
        'prefix': prefix,
        'enableButton': True
    }

    if commit and prefix.startswith('immediate'):
        if actor.get('flags', {}).get('immediate_action_used', False):
            _safe_emit('new_log', {'message': '即時発動は1キャラクターにつき1ラウンドに1回までです。', 'type': 'error'}, to=sid or room)
            return
        if is_gem_protect_skill(skill_data) and actor.get('used_gem_protect_this_battle', False):
            _safe_emit('new_log', {'message': GEM_PROTECT_LIMIT_MESSAGE, 'type': 'error'}, to=sid or room)
            return

        logger.info(f"[Immediate] Executing {skill_id} for {actor['name']}")

        rule_json_str = (
            skill_data.get("rule_data_json")
            or skill_data.get("special_rule")
            or skill_data.get("特記処理")
            or "{}"
        )
        try:
            rd = rule_json_str if isinstance(rule_json_str, dict) else json.loads(str(rule_json_str))
            effects_array = rd.get("effects", [])

            for cost in rd.get("cost", []):
                c_val = int(cost.get("value", 0))
                c_type = cost.get("type")
                if c_val > 0 and c_type:
                    curr = get_status_value(actor, c_type)
                    _update_char_stat(room, actor, c_type, curr - c_val, username=f"[{format_skill_name_for_log(skill_id, skill_data, actor)}]")
        except:
            effects_array = []
            pass

        state = get_room_state(room)
        context = {'room': room, 'characters': state['characters']}

        _, logs_imm, changes_imm = process_skill_effects(effects_array, "IMMEDIATE", actor, target, None, context=context)

        _, logs_pre, changes_pre = process_skill_effects(effects_array, "PRE_MATCH", actor, target, None, context=context)

        logs = logs_imm + logs_pre
        changes = changes_imm + changes_pre

        for (c, type, name, value) in changes:
            if type == "APPLY_STATE":
                curr = get_status_value(c, name)
                _update_char_stat(room, c, name, curr + value, username=f"[{format_skill_name_for_log(skill_id, skill_data, actor)}]")
            elif type == "APPLY_BUFF":
                apply_buff(c, name, value["lasting"], value["delay"], data=value.get("data"), count=value.get("count"))
                broadcast_log(room, f"[{name}] applied to {c['name']}", "state-change")
            elif type == "REMOVE_BUFF":
                remove_buff(c, name)
            elif type == "SET_FLAG":
                if 'flags' not in c: c['flags'] = {}
                c['flags'][name] = value
            elif type == "SUMMON_CHARACTER":
                res = apply_summon_change(room, state, c, value)
                if res.get("ok"):
                    broadcast_log(room, res.get("message", "Summon applied"), "state-change")
                else:
                    logger.warning("[immediate summon failed] %s", res.get("message"))
            elif type == "REVEAL_PASSIVE":
                reveal_passive(room, c, name, (state or {}).get("round", 0))
            elif type == "GRANT_SKILL":
                grant_payload = dict(value) if isinstance(value, dict) else {}
                if "skill_id" not in grant_payload:
                    grant_payload["skill_id"] = name
                res = apply_grant_skill_change(room, state, actor, c, grant_payload)
                if res.get("ok"):
                    broadcast_log(room, res.get("message", "Grant skill applied"), "state-change")
                else:
                    logger.warning("[immediate grant_skill failed] %s", res.get("message"))

        if 'flags' not in actor: actor['flags'] = {}
        actor['flags']['immediate_action_used'] = True
        consume_granted_skill_use(actor, skill_id)
        mark_gem_protect_used(actor, skill_data)
        from manager.battle.gem_blessing_presentation import queue_immediate_gem
        display_name = format_skill_name_for_log(skill_id, skill_data, actor).partition(': ')[2]
        queue_immediate_gem(state.setdefault('battle_state', {}), actor, skill_id, skill_data, display_name or skill_id)

        broadcast_log(room, f"{actor['name']} used immediate skill: {skill_data.get('name', skill_id)}", "info")
        broadcast_state_update(room)
        save_specific_room_state(room)

        return

    _safe_emit('skill_declaration_result', result_data, to=room)

def _consume_duel_skill_cost(room, actor, skill_data):
    """Pay once before use effects; granted-skill usage is recorded by the caller."""
    spent = {'hp': 0, 'mp': 0, 'fp': 0}
    from manager.battle.gem_blessing_presentation import presentation_battle_state
    mark_gem_protect_used(actor, skill_data, presentation_battle_state(room, get_room_state) if is_gem_protect_skill(skill_data) else None)
    if _has_skill_tag(skill_data, Tag.FREE_COST):
        return spent
    # 宣言時に決まったコスト（場の効果の追加分を含む）があれば、それを払う。
    costs = skill_data.get('effective_cost') or _extract_rule_data_from_skill(skill_data).get('cost', [])
    skill_id = skill_data.get('id') or skill_data.get('スキルID')
    for cost in costs:
        value = int(cost.get('value', 0))
        stat = cost.get('type')
        if value <= 0 or not stat:
            continue
        current = get_status_value(actor, stat)
        _update_char_stat(room, actor, stat, current - value,
                          username=f"[{format_skill_name_for_log(skill_id, skill_data, actor)}]")
        if str(stat).lower() in spent:
            spent[str(stat).lower()] += max(0, min(current, value))
    return spent
