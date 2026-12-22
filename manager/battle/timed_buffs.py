"""Dispatch the opt-in timing rows of active buffs."""
from contextlib import contextmanager
from contextvars import ContextVar
from copy import deepcopy
from functools import wraps
from random import random

from manager.battle.action_slot_mode import is_character_targetable
from manager.buffs.catalog import get_buff_by_id, get_buff_effect
from manager.logs import setup_logger
from manager.json_rule_v2 import BUFF_SKILL_TIMINGS

MAX_KILL_TRIGGERS = 32
_kill_budget = ContextVar("timed_buff_kill_budget", default=None)
_entry_depth = ContextVar("timed_buff_entry_depth", default=0)
_deferred_logs = ContextVar("timed_buff_logs", default=None)
logger = setup_logger(__name__)


@contextmanager
def collect_timed_buff_logs():
    """Keep timed buff log lines until the clash calculation finishes."""
    lines = []
    token = _deferred_logs.set(lines)
    try:
        yield lines
    finally:
        _deferred_logs.reset(token)


def log_timed_buff_effect(room, lines):
    if not room:
        return
    pending = _deferred_logs.get()
    if pending is not None:
        pending.extend(lines)
        return
    from manager.room_manager import broadcast_log

    for line in lines:
        broadcast_log(room, line, "skill-effect")


def roll_timed_chance(chance):
    return random() < chance


def buff_timing_order(buff):
    order = buff.get("timed_order") if isinstance(buff, dict) else None
    return tuple(order) if order else (0, 0, 0)


def buff_rows(actor, timing, *, expedition=None, buffs=None):
    if buffs is None:
        buffs = actor.get("special_buffs") or ()
    for buff in sorted(buffs, key=buff_timing_order):
        if not isinstance(buff, dict):
            continue
        order = buff_timing_order(buff)
        if expedition is not None and bool(order[0]) != expedition:
            continue
        try:
            delayed = int(buff.get("delay", 0) or 0) > 0
        except (TypeError, ValueError):
            delayed = True
        if delayed:
            continue
        name = buff.get("name")
        data = buff.get("data") or {}
        key = buff.get("buff_id") or (data.get("buff_id") if isinstance(data, dict) else None)
        rows = data.get("effects") if isinstance(data, dict) else None
        if rows is None:
            record = get_buff_by_id(key) if isinstance(key, str) else None
            effect = record.get("effect") if record else get_buff_effect(name)
            rows = effect.get("effects") if isinstance(effect, dict) else None
        rows = rows if isinstance(rows, list) else []
        if timing == "BATTLE_START" and order[0]:
            from manager.buffs.catalog import resolve_runtime_buff_effect

            legacy = (resolve_runtime_buff_effect(buff) or {}).get("battle_start_effect", [])
            rows = [{**row, "timing": timing, "target": row.get("target") or "self"}
                    for row in legacy if isinstance(row, dict)] + rows
        for index, row in enumerate(rows):
            if isinstance(row, dict) and row.get("timing") == timing:
                effect_type = str(row.get("type", "")).strip().upper()
                resolved = {**row, "type": effect_type, "_buff_timing_name": name or key or "バフ"}
                resolved["_timed_order"] = order
                row_key = f"{key or name}:{index}"
                if row.get("once_per_round"):
                    resolved["_buff_round_key"] = row_key
                if row.get("once_per_party"):
                    resolved["_buff_party_key"] = row_key
                if row.get("limit"):
                    resolved["_buff_limit_key"] = row_key
                if effect_type in {"APPLY_BUFF", "REMOVE_BUFF", "APPLY_BUFF_PER_N"} and row.get("buff_id") and not row.get("buff_name"):
                    referenced = get_buff_by_id(row["buff_id"])
                    if referenced:
                        resolved["buff_name"] = referenced.get("name")
                yield resolved


def run_timed_buffs(room, state, actor, timing, *, target=None, skill=None, target_skill=None,
                   base_damage=0, on_summon=None, expedition=None, rows=None,
                   shared_context=None):
    """Apply on the live room or on the isolated battle-entry candidate."""
    from manager.battle.effect_presentation import step_effects_collector
    from manager.battle.resolve_effect_runtime import _apply_effect_changes_like_duel
    from manager.game_logic import process_skill_effects

    if not isinstance(actor, dict):
        return [], 0
    if rows is None:
        rows = list(buff_rows(actor, timing, expedition=expedition))
    if not rows or (timing not in BUFF_SKILL_TIMINGS and timing not in {"ON_KILL", "ON_DAMAGE", "HIT_CONFIRMED"}
                    and not is_character_targetable(actor)):
        return [], 0
    context = {"room": room, "room_state": state, "characters": state.get("characters", []),
               "timeline": state.get("timeline", []), "round": state.get("round", 0),
               "trigger_target": target, "fired_effects": step_effects_collector(),
               "only_timed_buffs": True, **(shared_context or {})}
    context.setdefault("timed_party_use", set())
    destination = "target" if timing in BUFF_SKILL_TIMINGS or timing in {"ON_KILL", "HIT_CONFIRMED"} else "self"
    rows = [{**row, "target": row.get("target") or destination} for row in rows]
    depth = _entry_depth.get()
    if timing == "BATTLE_START" and depth >= MAX_KILL_TRIGGERS:
        logger.warning("戦闘突入時のバフ連鎖の上限に到達 room=%s", room)
        return [], 0
    token = _entry_depth.set(depth + 1) if timing == "BATTLE_START" else None
    try:
        bonus, logs, changes = process_skill_effects(rows, timing, actor, target, target_skill, context=context,
                                                    actor_skill_data=skill, base_damage=base_damage)
        _apply_effect_changes_like_duel(room, state, changes, actor, None, base_damage, logs,
                                       attacker_skill_data=skill, on_summon=on_summon, timed_buff=True)
    finally:
        if token is not None:
            _entry_depth.reset(token)
    return logs, bonus


def run_timed_group(room, state, characters, timing, *, expedition_only=False, on_summon=None, context=None,
                    before_relics=None):
    shared = {"timed_party_use": set(), **(context or {})}
    logs = []
    if not expedition_only:
        for actor in characters:
            lines, _ = run_timed_buffs(room, state, actor, timing, expedition=False,
                                      on_summon=on_summon, shared_context=shared)
            logs.extend(lines)

    def dispatch(actors, priorities):
        ordered = [(row["_timed_order"], actor, row) for actor in actors
                   for row in buff_rows(actor, timing, expedition=True)
                   if row["_timed_order"][0] in priorities]
        for _, actor, row in sorted(ordered, key=lambda item: item[0]):
            lines, _ = run_timed_buffs(room, state, actor, timing, rows=[row],
                                      on_summon=on_summon, shared_context=shared)
            logs.extend(lines)

    if before_relics:
        dispatch(characters, (1,))
        before_relics()
        dispatch(state["characters"], (2,))
    else:
        dispatch(characters, (1, 2))
    return logs


def run_resolve_start(room, state, battle_state, skills):
    from manager.battle.action_slot_mode import get_action_unavailable_reason, is_round_action_locked
    from manager.battle.condition_eval import _get_value_for_condition
    from manager.battle.party_effects import deployed_party

    characters = list(state.get("characters", []))
    if not any(any(buff_rows(char, "RESOLVE_START")) for char in characters):
        return
    attributes = {}
    slots = battle_state.get("slots", {})
    for slot_id, intent in battle_state.get("resolve_snapshot_intents", {}).items():
        if not intent.get("committed") or not intent.get("skill_id") or intent.get("tags", {}).get("instant"):
            continue
        slot = slots.get(slot_id, {})
        if slot.get("disabled") or slot.get("target_only"):
            continue
        actor_id = slot.get("actor_id")
        skill = skills.get(intent["skill_id"])
        attribute = _get_value_for_condition(skill, "属性", source_type="skill")
        if actor_id and attribute:
            attributes.setdefault(actor_id, set()).add(attribute)

    teams = {}
    for team in {char.get("type", "ally") for char in characters}:
        actionable = [attributes.get(char["id"], set()) for char in deployed_party(state, team)
                      if not get_action_unavailable_reason(char)
                      and not is_round_action_locked(char, state.get("round"))]
        teams[team] = set.intersection(*actionable) if actionable else set()
    run_timed_group(room, state, characters, "RESOLVE_START",
                    context={"declared_attributes": attributes, "party_declared_attributes": teams})


_hit_targets_before = ContextVar("hit_targets_before", default=None)


def snapshot_hit_targets(state):
    """行動の使用時より前の、全員の状態の写し（hit_target_before の元）。"""
    return {char.get("id"): {**char, "states": deepcopy(char.get("states", []))}
            for char in (state or {}).get("characters", []) if isinstance(char, dict)}


def records_hit_targets(resolve):
    """1回の行動の解決のあいだ、使用時より前の状態の写しを持つ。"""
    @wraps(resolve)
    def wrapper(room, state, *args, **kwargs):
        token = _hit_targets_before.set(snapshot_hit_targets(state))
        try:
            return resolve(room, state, *args, **kwargs)
        finally:
            _hit_targets_before.reset(token)
    return wrapper


def confirm_hit(room, state, attacker, target, skill, *, before=None, counts=None):
    """攻撃が相手に的中したあと、生存している相手ごとに HIT_CONFIRMED のバフの行を動かす。"""
    if not isinstance(attacker, dict) or not isinstance(target, dict) or int(target.get("hp", 0) or 0) <= 0:
        return []
    before = before if before is not None else (_hit_targets_before.get() or {})
    shared = {"hit_target_before": before.get(target.get("id"), target), "skill_use_counts": counts}
    return run_timed_buffs(room, state, attacker, "HIT_CONFIRMED", target=target, skill=skill,
                           shared_context=shared)[0]


def on_damage_context(target, skill, context=None):
    if skill and any(buff_rows(target, "ON_DAMAGE")):
        return {**(context or {}), "actor_skill_data": skill}
    return context


def process_skill_hit(room, state, victim, attacker, skill, damage, *, rows=None, counts=None):
    if damage <= 0 or not skill or attacker is victim:
        return []
    return run_timed_buffs(room, state, victim, "ON_DAMAGE", target=attacker, skill=skill,
                           base_damage=damage, rows=rows, shared_context={"skill_use_counts": counts})[0]


def process_kill(room, state, victim, cause):
    from manager.constants import DamageSource

    if not isinstance(cause, dict) or not isinstance(state, dict):
        return
    actor = cause.get("actor")
    if not isinstance(actor, dict) or actor is victim or actor.get("type") == victim.get("type"):
        return
    if cause.get("damage_type") == DamageSource.THORNS:
        return
    skill = cause.get("skill_data")
    if not (skill or cause.get("skill_id") or cause.get("damage_type") == "timed_buff"):
        return
    if not any(buff_rows(actor, "ON_KILL")):
        return
    inherited = _kill_budget.get()
    budget = inherited if inherited is not None else [MAX_KILL_TRIGGERS]
    if budget[0] <= 0:
        logger.warning("ON_KILL 連鎖の上限に到達 room=%s", room)
        return
    budget[0] -= 1
    token = _kill_budget.set(budget) if inherited is None else None
    try:
        run_timed_buffs(room, state, actor, "ON_KILL", target=victim, skill=skill)
    finally:
        if token is not None:
            _kill_budget.reset(token)
