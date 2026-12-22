"""宣言どおりに対決する相手の枠と、一方攻撃に反応する枠を、その時点の盤面から求める。

待機中という状態は保存しない（計画74 §6「待機」）。
"""
from extensions import all_skill_data
from manager.battle.action_slot_mode import get_action_unavailable_reason
from manager.battle.clash_host import Choice
from manager.battle.match_rules import is_defense_or_evasion_skill, is_unmatchable_skill
from manager.battle.skill_rules import _is_non_clashable_ally_support_pair, _is_same_team_slot_pair, is_evade_skill
from manager.battle.system_skills import consume_auto_defense_charge, get_system_skill
from manager.battle.timeline_helpers import _is_actor_placed


def _skill(intents, slot_id, skills):
    return (skills or all_skill_data).get((intents.get(slot_id) or {}).get("skill_id")) or {}


def _target_slot(intent):
    target = (intent or {}).get("target") or {}
    return target.get("slot_id") if target.get("type") == "single_slot" else None


def _fastest(slots, slot_ids):
    return min(slot_ids, default=None, key=lambda slot_id: (
        -int(slots[slot_id].get("initiative") or 0), int(slots[slot_id].get("index_in_actor") or 0), str(slot_id)))


def _can_act(state, slots, intents, slot_id):
    """まだ使っていない宣言済みの枠で、本人が場にいて行動できるか。"""
    slot, intent = slots.get(slot_id) or {}, intents.get(slot_id) or {}
    if (slot.get("disabled") or not intent.get("committed") or not intent.get("skill_id")
            or (intent.get("tags") or {}).get("instant")):
        return False
    actor_id = slot.get("actor_id")
    actor = next((char for char in state.get("characters", []) if char.get("id") == actor_id), None)
    return _is_actor_placed(state, actor_id) and not get_action_unavailable_reason(actor)


def match_partner(state, slots, intents, slot_id, skills=None):
    """互いに狙い合い、まだ対決できる相手の枠。成立しないなら None。"""
    other = _target_slot(intents.get(slot_id))
    if not other or other == slot_id or _target_slot(intents.get(other)) != slot_id:
        return None
    if not all(_can_act(state, slots, intents, side) for side in (slot_id, other)):
        return None
    mine, theirs = _skill(intents, slot_id, skills), _skill(intents, other, skills)
    if is_unmatchable_skill(mine) or is_unmatchable_skill(theirs):
        return None
    return None if _is_non_clashable_ally_support_pair(slots, slot_id, other, mine, theirs) else other


def mass_partner(state, slots, intents, mass_slot, actor_id, skills=None):
    """広域に応じる、この人の最速の枠。応じる枠がなければ None。"""
    tags = (intents.get(mass_slot) or {}).get("tags") or {}
    if (not tags.get("mass_type") or not _can_act(state, slots, intents, mass_slot)
            or is_unmatchable_skill(_skill(intents, mass_slot, skills))):
        return None
    return _fastest(slots, [slot_id for slot_id, slot in slots.items()
                            if slot.get("actor_id") == actor_id and _target_slot(intents.get(slot_id)) == mass_slot
                            and not _is_same_team_slot_pair(slots, slot_id, mass_slot)
                            and _can_act(state, slots, intents, slot_id)
                            and not is_unmatchable_skill(_skill(intents, slot_id, skills))])


def is_waiting(state, slots, intents, slot_id, skills=None):
    """敵を狙う防御・回避で、宣言した対決がもう成立しない枠か。"""
    skill, other = _skill(intents, slot_id, skills), _target_slot(intents.get(slot_id))
    return bool(other and is_defense_or_evasion_skill(skill) and not _is_same_team_slot_pair(slots, slot_id, other)
                and not match_partner(state, slots, intents, slot_id, skills)
                and mass_partner(state, slots, intents, other, slots[slot_id].get("actor_id"), skills) != slot_id)


def select_reaction(state, battle_state, intents, actor_id, *, evade_only=False, skills=None):
    """再回避、待機の枠（速度の降順、枠番号の昇順）、「どうにかもがく」の順に1つ選ぶ。"""
    skills = skills or all_skill_data
    slots, resolve = battle_state["slots"], battle_state["resolve"]
    actor = next((char for char in state.get("characters", []) if char.get("id") == actor_id), None)
    if not get_action_unavailable_reason(actor):
        saved = (resolve.get("evading") or {}).get(str(actor_id))
        if saved:
            return Choice("again", saved["slot"], {**skills.get(saved["skill_id"], {}), "id": saved["skill_id"]}, saved)
        waiting = [slot_id for slot_id, slot in slots.items()
                   if slot.get("actor_id") == actor_id and _can_act(state, slots, intents, slot_id)
                   and is_waiting(state, slots, intents, slot_id, skills)
                   and not is_unmatchable_skill(_skill(intents, slot_id, skills))
                   and (not evade_only or is_evade_skill(_skill(intents, slot_id, skills)))]
        if waiting:
            best = _fastest(slots, waiting)
            return Choice("reserved", best, declared_skill(intents, best, skills))
    charge = None if evade_only else consume_auto_defense_charge(battle_state, actor_id)
    return Choice("reserved", None, get_system_skill(charge["skill_id"])) if charge else None


def declared_skill(intents, slot_id, skills=None):
    """枠の技。宣言時に決まったコストがあれば添える。"""
    intent = intents.get(slot_id) or {}
    skill = _skill(intents, slot_id, skills)
    cost = intent.get("effective_cost")
    return {**skill, "effective_cost": cost} if cost else skill
