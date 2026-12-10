from manager.battle.hidden_passives import reveal_passive
from copy import deepcopy
import json
from manager.battle.action_slot_mode import is_round_action_locked
from extensions import all_skill_data, socketio

from manager.room_manager import (
    get_room_state, save_specific_room_state, broadcast_log,
    broadcast_state_update, _update_char_stat
)
from manager.skill_tag_names import Tag
from manager.constants import DamageSource, THORNS_DAMAGE_CATS
from manager.battle.damage_context import build_damage_context
from manager.battle.timed_buffs import confirm_hit, on_damage_context
from manager.battle.condition_eval import check_condition
from manager.battle.match_losses import record_match_loss, reduce_match_loss_damage
from manager.game_logic import (
    get_status_value, compute_damage_multipliers,
    remove_buff, apply_buff, process_skill_effects
)
from manager.battle.skill_effects import apply_skill_effects_bidirectional
from manager.dice_roller import roll_dice
from manager.battle.origin_power import apply_origin_power_floor
from manager.battle.origin_effects import get_effective_origin_id
from manager.buffs.stats import clear_newly_applied_flags

from manager.battle.core import (
    format_skill_display_from_command, process_on_damage_buffs,
    format_skill_name_for_log,
    process_on_hit_buffs
)
from manager.battle.skill_rules import _has_skill_tag, _resolve_skill_role, _extract_rule_data_from_skill
from manager.battle.match_rules import (
    is_feint_skill as _is_feint_skill, is_normal_skill as _is_normal_skill,
    is_defense_or_evasion_skill as _is_defense_or_evasion_skill,
    damage_from_rolls as _compute_match_damage_from_rolls,
    feint_damage, scale_damage, decide_match,
)

from manager.battle.duel_log_utils import _extract_skill_id_from_data, format_duel_result_lines
from manager.summons.service import apply_summon_change
from manager.granted_skills.service import apply_grant_skill_change, consume_granted_skill_use
from manager.battle.skill_access import GEM_PROTECT_LIMIT_MESSAGE, is_gem_protect_skill, mark_gem_protect_used
from manager.buffs.bleed import consume_bleed_maintenance_stack
from manager.buffs.handlers.dodge_lock import DodgeLockBuff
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



def _apply_feint_half_if_needed(final_damage, winner_skill_data, loser_skill_data, log_snippets):
    dmg = int(final_damage or 0)
    if dmg <= 0:
        return 0
    if _is_feint_skill(winner_skill_data) and _is_normal_skill(loser_skill_data):
        if isinstance(log_snippets, list):
            log_snippets.append("[牽制半減]")
    return feint_damage(dmg, winner_skill_data, loser_skill_data)

def _apply_total_damage_multiplier(attacker, defender, raw_damage, log_snippets=None, incoming_label='防', *, skill):
    mult_info = compute_damage_multipliers(attacker, defender, context={"actor_skill_data": skill})
    final_damage = scale_damage(raw_damage, mult_info.get('final', 1.0))
    if isinstance(log_snippets, list):
        incoming_logs = mult_info.get('incoming_logs', []) or []
        outgoing_logs = mult_info.get('outgoing_logs', []) or []
        incoming = float(mult_info.get('incoming', 1.0) or 1.0)
        outgoing = float(mult_info.get('outgoing', 1.0) or 1.0)
        if incoming_logs:
            log_snippets.append(f"({incoming_label}:{'/'.join(incoming_logs)} x{incoming:.2f})")
        if outgoing_logs:
            log_snippets.append(f"(攻:{'/'.join(outgoing_logs)} x{outgoing:.2f})")
    return final_damage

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
    rule_data = _extract_rule_data_from_skill(skill_data)
    skill_id = skill_data.get('id') or skill_data.get('スキルID')
    for cost in rule_data.get('cost', []):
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


def execute_duel_match(
    room, state, actor_a_char, actor_d_char, skill_data_a, skill_data_d, preview_a, preview_d, *, fired_effects
):
    """Resolve a prepared clash with the round's characters and power previews."""
    username = "[select_resolve_clash]"
    actor_name_a = actor_a_char.get('name', str(actor_a_char.get('id')))
    actor_name_d = actor_d_char.get('name', str(actor_d_char.get('id')))
    skill_id_a = _extract_skill_id_from_data(skill_data_a)
    skill_id_d = _extract_skill_id_from_data(skill_data_d)
    command_a = preview_a.get('final_command') or "0"
    command_d = preview_d.get('final_command') or "0"
    effects_array_a = _extract_rule_data_from_skill(skill_data_a).get('effects', [])
    effects_array_d = _extract_rule_data_from_skill(skill_data_d).get('effects', [])

    for actor, name, preview, skill_id in (
        (actor_a_char, actor_name_a, preview_a, skill_id_a),
        (actor_d_char, actor_name_d, preview_d, skill_id_d),
    ):
        actor['_base_power_bonus'] = 0
        actor['_final_power_bonus'] = 0
        penalty = int(preview.get('senritsu_dice_reduction', 0))
        if penalty > 0:
            curr = get_status_value(actor, "戦慄")
            _update_char_stat(room, actor, "戦慄", max(0, curr - penalty), username=f"[{name}:戦慄 cost -{penalty}]")
        if skill_id:
            actor.setdefault('used_skills_this_round', []).append(skill_id)
            consume_granted_skill_use(actor, skill_id)

    roll_a = roll_dice(command_a)
    roll_d = roll_dice(command_d)
    result_a = apply_origin_power_floor(deepcopy(roll_a), actor_d_char)
    result_d = apply_origin_power_floor(deepcopy(roll_d), actor_a_char)
    log_snippets = []

    def grant_win_fp(char):
        if not char: return
        curr = get_status_value(char, 'FP')
        _update_char_stat(room, char, 'FP', curr + 1, username="[マッチ勝利]")

    attacker_category = str(skill_data_a.get("分類") or skill_data_a.get("attribute") or "")
    defender_category = str(skill_data_d.get("分類") or skill_data_d.get("attribute") or "")
    damage_report = {'A': [], 'D': []}
    _damage_context_for = lambda source_actor, damage_type=DamageSource.SKILL_EFFECT: build_damage_context(actor=source_actor, skill_data=skill_data_a if source_actor is actor_a_char else (skill_data_d if source_actor is actor_d_char else None), damage_type=damage_type)
    def _apply_origin_counter(winner, loser, winner_skill, winner_total, loser_total, save=True):
        # ギァン・バルフ「反撃の石」: 防御スキルでマッチに勝つと威力差を反撃ダメージとして与える。
        if not winner or not loser or get_effective_origin_id(winner) != 8:
            return
        if _resolve_skill_role(winner_skill) != 'defense':
            return
        diff = int(winner_total) - int(loser_total)
        if diff <= 0:
            return
        curr_hp = get_status_value(loser, 'HP')
        _update_char_stat(room, loser, 'HP', curr_hp - diff, username="[反撃の石]", source=DamageSource.SKILL_EFFECT, save=save, damage_context=_damage_context_for(winner))
        loser_key = _report_key_for_char(loser)
        if loser_key:
            damage_report[loser_key].append({'source': '反撃の石', 'value': diff})
        broadcast_log(room, f"[反撃の石] 反撃ダメージ: {diff}", "info", save=save)
    def _report_key_for_char(char):
        if actor_a_char and isinstance(char, dict) and char.get('id') == actor_a_char.get('id'):
            return 'A'
        if actor_d_char and isinstance(char, dict) and char.get('id') == actor_d_char.get('id'):
            return 'D'
        return None
    def _apply_defensive_win(winner_side):
        winner_is_a = winner_side == 'attacker'
        winner = actor_a_char if winner_is_a else actor_d_char
        loser = actor_d_char if winner_is_a else actor_a_char
        skill = skill_data_a if winner_is_a else skill_data_d
        loser_skill = skill_data_d if winner_is_a else skill_data_a
        skill_id = skill_id_a if winner_is_a else skill_id_d
        name = actor_name_a if winner_is_a else actor_name_d
        role = _resolve_skill_role(skill)
        if _resolve_skill_role(loser_skill) not in {'defense', 'evade'}:
            grant_win_fp(winner)
        _, logs, _, events = apply_skill_effects_bidirectional(
            room, state, winner_side, actor_a_char, actor_d_char,
            skill_data_a, skill_data_d, 0, pre_damage_bonus=pre_bonus[winner_side],
        )
        for event in events:
            key = 'A' if actor_a_char and event.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and event.get('target_id') == actor_d_char.get('id') else None)
            if key:
                damage_report[key].append(event)
        log_snippets.extend(logs)
        if role == 'evade' and winner:
            apply_buff(winner, "再回避ロック", 1, 0, data={"skill_id": skill_id, "buff_id": "Bu-05"})
            log_snippets.append("[再回避可能]")
        elif role == 'defense':
            winner_total = result_a['total'] if winner_is_a else result_d['total']
            loser_total = result_d['total'] if winner_is_a else result_a['total']
            _apply_origin_counter(winner, loser, skill, winner_total, loser_total)
        success = "回避成功" if role == 'evade' else "防御成功"
        return f"<strong> → {name} の勝利</strong> ({success})"

    def _apply_select_resolve_result_changes(changes, primary_target=None, source_actor=None):
        extra_primary_damage = 0
        for (char, effect_type, name, value) in changes:
            if not isinstance(char, dict):
                continue
            if effect_type == "APPLY_STATE":
                if name == 'HP':
                    base_curr = int(char.get('hp', 0) or 0)
                elif name == 'MP':
                    base_curr = int(char.get('mp', 0) or 0)
                else:
                    state_obj = next((s for s in char.get('states', []) if s.get('name') == name), None)
                    try:
                        base_curr = int((state_obj or {}).get('value', 0) or 0)
                    except Exception:
                        base_curr = 0
                _update_char_stat(room, char, name, base_curr + int(value or 0), username=f"[{name}]", save=False)
            elif effect_type == "SET_STATUS":
                _update_char_stat(room, char, name, int(value or 0), username=f"[{name}]", save=False)
            elif effect_type == "APPLY_BUFF":
                apply_buff(char, name, value["lasting"], value["delay"], data=value.get("data"), count=value.get("count"))
            elif effect_type == "REMOVE_BUFF":
                remove_buff(char, name)
            elif effect_type == "CUSTOM_DAMAGE":
                amount = int(value or 0)
                target_key = _report_key_for_char(char)
                if target_key:
                    damage_report[target_key].append({'source': name, 'value': amount})
                if name == "DEAL_TARGET_MAX_HP_DAMAGE":
                    _update_char_stat(room, char, 'HP', max(0, int(char.get('hp', 0) or 0) - amount), username=f"[{name}]", source=DamageSource.SKILL_EFFECT, save=False, damage_context=_damage_context_for(source_actor))
                elif primary_target and char.get('id') == primary_target.get('id'):
                    extra_primary_damage += amount
                else:
                    curr_hp = int(char.get('hp', 0) or 0)
                    _update_char_stat(room, char, 'HP', max(0, curr_hp - amount), username=f"[{name}]", source=DamageSource.SKILL_EFFECT, save=False, damage_context=_damage_context_for(source_actor))
            elif effect_type == "CONSUME_BLEED_MAINTENANCE":
                consume_bleed_maintenance_stack(char, amount=int(value or 1))
            elif effect_type == "SET_FLAG":
                char.setdefault('flags', {})[name] = value
            elif effect_type == "SUMMON_CHARACTER":
                res = apply_summon_change(room, state, char, value)
                if res.get("ok"):
                    broadcast_log(room, res.get("message", "Summon applied"), "state-change", save=False)
                else:
                    logger.warning("[select_resolve result timing summon failed] %s", res.get("message"))
            elif effect_type == "REVEAL_PASSIVE":
                reveal_passive(room, char, name, (state or {}).get("round", 0))
            elif effect_type == "GRANT_SKILL":
                grant_payload = dict(value) if isinstance(value, dict) else {}
                grant_payload.setdefault("skill_id", name)
                res = apply_grant_skill_change(room, state, source_actor, char, grant_payload)
                if res.get("ok"):
                    broadcast_log(room, res.get("message", "Grant skill applied"), "state-change", save=False)
                else:
                    logger.warning("[select_resolve result timing grant_skill failed] %s", res.get("message"))
        return extra_primary_damage
    def _run_select_resolve_result_timing(timing, actor, target, effects, target_skill, primary_target=None, base_damage=0):
        if not actor or not isinstance(effects, list):
            return 0
        source_skill = skill_data_a if actor is actor_a_char else skill_data_d
        ctx = {'fired_effects': fired_effects, 'timeline': state.get('timeline', []), 'characters': state.get('characters', []), 'room': room, 'actor_skill_data': source_skill}
        bonus, logs, changes = process_skill_effects(effects, timing, actor, target, target_skill, context=ctx, base_damage=base_damage)
        if logs:
            log_snippets.extend(logs)
        return int(bonus or 0) + int(_apply_select_resolve_result_changes(changes, primary_target=primary_target, source_actor=actor) or 0)
    pre_bonus = {'attacker': 0, 'defender': 0}
    total_a = result_a.get('total', 0)
    total_d = result_d.get('total', 0)
    base_a, _ = _compute_match_damage_from_rolls(total_a, total_d, skill_data_d)
    base_d, _ = _compute_match_damage_from_rolls(total_d, total_a, skill_data_a)
    if total_a > total_d:
        pre_bonus['attacker'] += _run_select_resolve_result_timing(
            "END_MATCH", actor_a_char, actor_d_char, effects_array_a, skill_data_d,
            primary_target=actor_d_char, base_damage=base_a,
        )
        _run_select_resolve_result_timing("END_MATCH", actor_d_char, actor_a_char, effects_array_d, skill_data_a, base_damage=base_a)
        pre_bonus['attacker'] += _run_select_resolve_result_timing(
            "WIN", actor_a_char, actor_d_char, effects_array_a, skill_data_d,
            primary_target=actor_d_char, base_damage=base_a + pre_bonus['attacker'],
        )
        _run_select_resolve_result_timing("LOSE", actor_d_char, actor_a_char, effects_array_d, skill_data_a, base_damage=base_a + pre_bonus['attacker'])
    elif total_d > total_a:
        _run_select_resolve_result_timing("END_MATCH", actor_a_char, actor_d_char, effects_array_a, skill_data_d, base_damage=base_d)
        pre_bonus['defender'] += _run_select_resolve_result_timing(
            "END_MATCH", actor_d_char, actor_a_char, effects_array_d, skill_data_a,
            primary_target=actor_a_char, base_damage=base_d,
        )
        pre_bonus['defender'] += _run_select_resolve_result_timing(
            "WIN", actor_d_char, actor_a_char, effects_array_d, skill_data_a,
            primary_target=actor_a_char, base_damage=base_d + pre_bonus['defender'],
        )
        _run_select_resolve_result_timing("LOSE", actor_a_char, actor_d_char, effects_array_a, skill_data_d, base_damage=base_d + pre_bonus['defender'])
    else:
        _run_select_resolve_result_timing("END_MATCH", actor_a_char, actor_d_char, effects_array_a, skill_data_d, base_damage=0)
        _run_select_resolve_result_timing("END_MATCH", actor_d_char, actor_a_char, effects_array_d, skill_data_a, base_damage=0)

    for (actor, cat) in [(actor_a_char, attacker_category), (actor_d_char, defender_category)]:
        if not actor:
            continue
        thorn_val = get_status_value(actor, "荊棘")
        if thorn_val <= 0:
            continue
        if cat in THORNS_DAMAGE_CATS:
            _update_char_stat(room, actor, "HP", actor["hp"] - thorn_val,
                              username="[荊棘自傷]", source=DamageSource.THORNS,
                              damage_context=_damage_context_for(actor, DamageSource.THORNS))
        entangle_val = get_status_value(actor, "荊棘重絡")
        if entangle_val > 0:
            _update_char_stat(room, actor, "荊棘重絡", entangle_val - 1, username="[荊棘重絡消費]")
        else:
            _update_char_stat(room, actor, "荊棘", 0, username="[荊棘消滅]")
    decision = decide_match(skill_data_a, skill_data_d, result_a['total'], result_d['total'])
    if decision.branch == 'effects_only':
        winner_message = "<strong>Skill effects only</strong>"

    elif decision.branch == 'unmatchable':
        winner_message = "<strong> → 相互一方攻撃(マッチ不可)</strong>"
        broadcast_log(room, "相互一方攻撃", "info", save=False)

        dmg_a = 0
        if _is_defense_or_evasion_skill(skill_data_a):
            dmg_a = 0
            log_snippets.append(f"attacker category {attacker_category} causes no damage")
        else:
            dmg_a = decision.damage_d

        if actor_d_char:

            kiretsu = get_status_value(actor_d_char, "亀裂")
            bonus_dmg, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                room, state, 'attacker', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                dmg_a, pre_damage_bonus=pre_bonus['attacker'],
            )
            for evt in dmg_evts:
                t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                if t_key: damage_report[t_key].append(evt)
            log_snippets.extend(logs)

            if kiretsu > 0: damage_report['D'].append({'source': 'fissure', 'value': kiretsu})
            if dmg_a > 0: damage_report['D'].append({'source': 'ダイスダメージ', 'value': dmg_a})

            final_dmg_a = dmg_a + kiretsu + bonus_dmg

            if final_dmg_a > 0 or custom_dmg > 0:
                 extra_hit = process_on_hit_buffs(actor_a_char, actor_d_char, final_dmg_a, log_snippets)
                 final_dmg_a += extra_hit
                 if extra_hit > 0: damage_report['D'].append({'source': 'on_hit', 'value': extra_hit})

                 final_dmg_a = _apply_total_damage_multiplier(
                     actor_a_char,
                     actor_d_char,
                     final_dmg_a,
                     log_snippets=log_snippets,
                     incoming_label='防',
                     skill=skill_data_a,
                 )

                 _update_char_stat(room, actor_d_char, "HP", actor_d_char["hp"] - final_dmg_a, username=f"{username}(相殺", source=DamageSource.MATCH_LOSS, save=False, damage_context=_damage_context_for(actor_a_char, DamageSource.MATCH_LOSS))
                 buff_dmg = process_on_damage_buffs(room, actor_d_char, final_dmg_a, username, log_snippets, attacker_char=actor_a_char, context=on_damage_context(actor_d_char, skill_data_a))
                 if buff_dmg > 0: damage_report['D'].append({'source': 'on_damage', 'value': buff_dmg})

        dmg_d = 0
        if _is_defense_or_evasion_skill(skill_data_d):
            dmg_d = 0
            log_snippets.append(f"defender category {defender_category} causes no damage")
        else:
            dmg_d = decision.damage_a

        if actor_a_char:

            kiretsu = get_status_value(actor_a_char, "亀裂")
            bonus_dmg, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                room, state, 'defender', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                dmg_d, pre_damage_bonus=pre_bonus['defender'],
            )
            for evt in dmg_evts:
                t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                if t_key: damage_report[t_key].append(evt)
            log_snippets.extend(logs)

            if kiretsu > 0: damage_report['A'].append({'source': 'fissure', 'value': kiretsu})
            if dmg_d > 0: damage_report['A'].append({'source': 'ダイスダメージ', 'value': dmg_d})

            final_dmg_d = dmg_d + kiretsu + bonus_dmg

            if final_dmg_d > 0 or custom_dmg > 0:
                 extra_hit = process_on_hit_buffs(actor_d_char, actor_a_char, final_dmg_d, log_snippets)
                 final_dmg_d += extra_hit
                 if extra_hit > 0: damage_report['A'].append({'source': 'on_hit', 'value': extra_hit})

                 final_dmg_d = _apply_total_damage_multiplier(
                     actor_d_char,
                     actor_a_char,
                     final_dmg_d,
                     log_snippets=log_snippets,
                     incoming_label='攻',
                     skill=skill_data_d,
                 )

                 _update_char_stat(room, actor_a_char, "HP", actor_a_char["hp"] - final_dmg_d, username=f"{username}(相殺", source=DamageSource.MATCH_LOSS, save=False, damage_context=_damage_context_for(actor_d_char, DamageSource.MATCH_LOSS))
                 buff_dmg = process_on_damage_buffs(room, actor_a_char, final_dmg_d, username, log_snippets, attacker_char=actor_d_char, context=on_damage_context(actor_a_char, skill_data_d))
                 if buff_dmg > 0: damage_report['A'].append({'source': 'on_damage', 'value': buff_dmg})

    elif decision.branch == 'defense_defense':
        winner_message = "<strong> → 双方防御のため、ダメージなし</strong>"
    elif decision.branch == 'defense_evade':
        winner_message = "<strong> → 防御と回避のためスキル不発</strong>"
    elif decision.branch == 'evade_evade':
        winner_message = "<strong> → 回避どうしのためスキル不発</strong>"

    elif decision.branch == 'guard_defense':
        if decision.winner == 1:

            damage = decision.damage_d
            kiretsu = get_status_value(actor_d_char, "亀裂")
            bonus_damage, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                room, state, 'attacker', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                damage, pre_damage_bonus=pre_bonus['attacker'],
            )
            for evt in dmg_evts:
                t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                if t_key: damage_report[t_key].append(evt)
            log_snippets.extend(logs)

            if kiretsu > 0: damage_report['D'].append({'source': 'fissure', 'value': kiretsu})
            if damage > 0: damage_report['D'].append({'source': '差分ダメージ', 'value': damage})

            final_damage = damage + kiretsu + bonus_damage
            final_damage = _apply_total_damage_multiplier(
                actor_a_char,
                actor_d_char,
                final_damage,
                log_snippets=log_snippets,
                incoming_label='防',
                skill=skill_data_a,
            )
            final_damage = _apply_feint_half_if_needed(final_damage, skill_data_a, skill_data_d, log_snippets)
            final_damage = reduce_match_loss_damage(actor_d_char, actor_a_char, skill_data_d, final_damage, check_condition)

            _update_char_stat(room, actor_d_char, 'HP', actor_d_char['hp'] - final_damage, username=username, source=DamageSource.MATCH_LOSS, damage_context=_damage_context_for(actor_a_char, DamageSource.MATCH_LOSS))
            buff_dmg = process_on_damage_buffs(room, actor_d_char, final_damage, username, log_snippets, attacker_char=actor_a_char, context=on_damage_context(actor_d_char, skill_data_a))
            if buff_dmg > 0: damage_report['D'].append({'source': 'on_damage', 'value': buff_dmg})

            winner_message = f"<strong> → {actor_name_a} の勝利</strong> (ダメージ軽減)"
        else:
            winner_message = _apply_defensive_win('defender')

    elif decision.branch == 'guard_evade':
        if decision.winner == 1:

            damage = decision.damage_d
            kiretsu = get_status_value(actor_d_char, "亀裂")
            bonus_damage, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                room, state, 'attacker', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                damage, pre_damage_bonus=pre_bonus['attacker'],
            )
            for evt in dmg_evts:
                t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                if t_key: damage_report[t_key].append(evt)
            log_snippets.extend(logs)
            final_damage = damage + kiretsu + bonus_damage
            final_damage = _apply_total_damage_multiplier(
                actor_a_char,
                actor_d_char,
                final_damage,
                log_snippets=log_snippets,
                incoming_label='防',
                skill=skill_data_a,
            )
            final_damage = _apply_feint_half_if_needed(final_damage, skill_data_a, skill_data_d, log_snippets)
            final_damage = reduce_match_loss_damage(actor_d_char, actor_a_char, skill_data_d, final_damage, check_condition)
            _update_char_stat(room, actor_d_char, 'HP', actor_d_char['hp'] - final_damage, username=username, source=DamageSource.MATCH_LOSS, damage_context=_damage_context_for(actor_a_char, DamageSource.MATCH_LOSS))
            buff_dmg = process_on_damage_buffs(room, actor_d_char, final_damage, username, log_snippets, attacker_char=actor_a_char, context=on_damage_context(actor_d_char, skill_data_a))

            if DodgeLockBuff.has_re_evasion(actor_d_char):
                 remove_buff(actor_d_char, "再回避ロック")
                 log_snippets.append("[再回避失敗！ロック解除]")

            winner_message = f"<strong> → {actor_name_a} の勝利</strong> (回避失敗)"
        else:
            winner_message = _apply_defensive_win('defender')

    elif decision.branch == 'attacker_evade':
        if decision.winner == 1:
            winner_message = _apply_defensive_win('attacker')
        elif decision.winner == -1:

            damage = decision.damage_a
            if actor_a_char:
                kiretsu = get_status_value(actor_a_char, "亀裂")
                bonus_damage, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                    room, state, 'defender', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                    damage, pre_damage_bonus=pre_bonus['defender'],
                )
                for evt in dmg_evts:
                    t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                    if t_key: damage_report[t_key].append(evt)
                log_snippets.extend(logs)

                if kiretsu > 0: damage_report['A'].append({'source': 'fissure', 'value': kiretsu})
                if damage > 0: damage_report['A'].append({'source': 'ダイスダメージ', 'value': damage})

                final_damage = damage + kiretsu + bonus_damage
                final_damage = _apply_total_damage_multiplier(
                    actor_d_char,
                    actor_a_char,
                    final_damage,
                    log_snippets=log_snippets,
                    incoming_label='攻',
                    skill=skill_data_d,
                )
                final_damage = _apply_feint_half_if_needed(final_damage, skill_data_d, skill_data_a, log_snippets)
                final_damage = reduce_match_loss_damage(actor_a_char, actor_d_char, skill_data_a, final_damage, check_condition)

                _update_char_stat(room, actor_a_char, 'HP', actor_a_char['hp'] - final_damage, username=username, source=DamageSource.MATCH_LOSS, damage_context=_damage_context_for(actor_d_char, DamageSource.MATCH_LOSS))
                buff_dmg = process_on_damage_buffs(room, actor_a_char, final_damage, username, log_snippets, attacker_char=actor_d_char, context=on_damage_context(actor_a_char, skill_data_d))
                if buff_dmg > 0: damage_report['A'].append({'source': 'on_damage', 'value': buff_dmg})

                winner_message = f"<strong> → {actor_name_d} の勝利</strong> (カウンター)"

    elif decision.branch == 'compare_attacker':
        if _resolve_skill_role(skill_data_a) in {'defense', 'evade'}:
            winner_message = _apply_defensive_win('attacker')
        else:

            is_defender_using_defense = _is_defense_or_evasion_skill(skill_data_d)

            if not is_defender_using_defense:
                grant_win_fp(actor_a_char)

            _, damage_source = _compute_match_damage_from_rolls(result_a['total'], result_d['total'], skill_data_d)
            damage = decision.damage_d
            if actor_d_char:
                kiretsu = get_status_value(actor_d_char, "亀裂")
                logger.debug(f"[NORMAL MATCH] Attacker wins. Calling apply_skill_effects_bidirectional")
                bonus_damage, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                    room, state, 'attacker', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                    damage, pre_damage_bonus=pre_bonus['attacker'],
                )
                for evt in dmg_evts:
                    t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                    if t_key: damage_report[t_key].append(evt)
                log_snippets.extend(logs)

                if kiretsu > 0: damage_report['D'].append({'source': 'fissure', 'value': kiretsu})
                if damage > 0: damage_report['D'].append({'source': damage_source, 'value': damage})

                extra_hit_dmg = process_on_hit_buffs(actor_a_char, actor_d_char, damage + kiretsu + bonus_damage, log_snippets)
                if extra_hit_dmg > 0: damage_report['D'].append({'source': 'on_hit', 'value': extra_hit_dmg})

                final_damage = damage + kiretsu + bonus_damage + extra_hit_dmg
                final_damage = _apply_total_damage_multiplier(
                    actor_a_char,
                    actor_d_char,
                    final_damage,
                    log_snippets=log_snippets,
                    incoming_label='防',
                    skill=skill_data_a,
                )
                final_damage = _apply_feint_half_if_needed(final_damage, skill_data_a, skill_data_d, log_snippets)
                final_damage = reduce_match_loss_damage(actor_d_char, actor_a_char, skill_data_d, final_damage, check_condition)

                _update_char_stat(room, actor_d_char, 'HP', actor_d_char['hp'] - final_damage, username=username, source=DamageSource.MATCH_LOSS, save=False, damage_context=_damage_context_for(actor_a_char, DamageSource.MATCH_LOSS))
                buff_dmg = process_on_damage_buffs(room, actor_d_char, final_damage, username, log_snippets, attacker_char=actor_a_char, context=on_damage_context(actor_d_char, skill_data_a))
                if buff_dmg > 0: damage_report['D'].append({'source': 'on_damage', 'value': buff_dmg})

                if actor_d_char and DodgeLockBuff.has_re_evasion(actor_d_char):
                     remove_buff(actor_d_char, "再回避ロック")
                     log_snippets.append("[再回避失敗！ロック解除]")

                winner_message = f"<strong> → {actor_name_a} の勝利</strong>"

    elif decision.branch == 'compare_defender':
        if _resolve_skill_role(skill_data_d) in {'defense', 'evade'}:
            winner_message = _apply_defensive_win('defender')
        else:

            is_attacker_using_defense = _is_defense_or_evasion_skill(skill_data_a)

            if not is_attacker_using_defense:
                grant_win_fp(actor_d_char)

            _, damage_source = _compute_match_damage_from_rolls(result_d['total'], result_a['total'], skill_data_a)
            damage = decision.damage_a
            if actor_a_char:
                kiretsu = get_status_value(actor_a_char, "亀裂")
                bonus_damage, logs, custom_dmg, dmg_evts = apply_skill_effects_bidirectional(
                    room, state, 'defender', actor_a_char, actor_d_char, skill_data_a, skill_data_d,
                    damage, pre_damage_bonus=pre_bonus['defender'],
                )
                for evt in dmg_evts:
                    t_key = 'A' if actor_a_char and evt.get('target_id') == actor_a_char.get('id') else ('D' if actor_d_char and evt.get('target_id') == actor_d_char.get('id') else None)
                    if t_key: damage_report[t_key].append(evt)
                log_snippets.extend(logs)

                if kiretsu > 0: damage_report['A'].append({'source': 'fissure', 'value': kiretsu})
                if damage > 0: damage_report['A'].append({'source': damage_source, 'value': damage})

                extra_hit_dmg = process_on_hit_buffs(actor_d_char, actor_a_char, damage + kiretsu + bonus_damage, log_snippets)
                if extra_hit_dmg > 0: damage_report['A'].append({'source': 'on_hit', 'value': extra_hit_dmg})

                final_damage = damage + kiretsu + bonus_damage + extra_hit_dmg
                final_damage = _apply_total_damage_multiplier(
                    actor_d_char,
                    actor_a_char,
                    final_damage,
                    log_snippets=log_snippets,
                    incoming_label='攻',
                    skill=skill_data_d,
                )
                final_damage = _apply_feint_half_if_needed(final_damage, skill_data_d, skill_data_a, log_snippets)
                final_damage = reduce_match_loss_damage(actor_a_char, actor_d_char, skill_data_a, final_damage, check_condition)

                _update_char_stat(room, actor_a_char, 'HP', actor_a_char['hp'] - final_damage, username=username, source=DamageSource.MATCH_LOSS, save=False, damage_context=_damage_context_for(actor_d_char, DamageSource.MATCH_LOSS))
                buff_dmg = process_on_damage_buffs(room, actor_a_char, final_damage, username, log_snippets, attacker_char=actor_d_char, context=on_damage_context(actor_a_char, skill_data_d))
                if buff_dmg > 0: damage_report['A'].append({'source': 'on_damage', 'value': buff_dmg})

                winner_message = f"<strong> → {actor_name_d} の勝利</strong>"

            _apply_origin_counter(actor_d_char, actor_a_char, skill_data_d, result_d['total'], result_a['total'], save=False)
    else:
        winner_message = "<strong> → 不発</strong> (ダメージなし)"

        if log_snippets: winner_message += f" ({' '.join(log_snippets)})"


    if decision.winner and decision.branch not in ('effects_only', 'unmatchable'):
        lost_a = decision.winner == -1
        record_match_loss(state, actor_a_char if lost_a else actor_d_char, skill_data_a if lost_a else skill_data_d)
    for hitter, victim, skill, hit in ((actor_a_char, actor_d_char, skill_data_a, decision.hit_d),
                                       (actor_d_char, actor_a_char, skill_data_d, decision.hit_a)):
        if hit and _resolve_skill_role(skill) not in {'defense', 'evade'}:
            confirm_hit(room, state, hitter, victim, skill)

    skill_display_a = format_skill_display_from_command(command_a, skill_id_a, skill_data_a, actor_a_char)
    skill_display_d = format_skill_display_from_command(command_d, skill_id_d, skill_data_d, actor_d_char)

    legacy_lines = format_duel_result_lines(
        actor_name_a=actor_name_a,
        skill_display_a=skill_display_a,
        total_a=result_a.get('total', 0),
        actor_name_d=actor_name_d,
        skill_display_d=skill_display_d,
        total_d=result_d.get('total', 0),
        winner_message=winner_message,
        damage_report=damage_report,
        extra_lines=None
    )
    clear_newly_applied_flags(state)
    return {
        'roll_a': roll_a,
        'roll_d': roll_d,
        'power_a': result_a['total'],
        'power_d': result_d['total'],
        'log_lines': legacy_lines,
    }
