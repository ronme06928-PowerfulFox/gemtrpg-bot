"""宣言中の相手と対決した場合の見込み。ルームの状態は変えない。"""
from copy import deepcopy
import logging

from extensions import all_skill_data
from manager.drill.match import calculate_match
from manager.battle.reaction_slots import mass_partner, match_partner, select_reaction
from manager.battle.skill_rules import (
    _get_inherent_skill_cancel_reason, _infer_target_scope_from_skill_data, _is_same_team_slot_pair,
    is_defense_or_evasion_skill, is_unmatchable_skill,
)
from manager.battle.timeline_helpers import _is_actor_placed

logger=logging.getLogger(__name__)


def calculate_room_odds(room, source, target, candidates, yield_work=lambda: None):
    from events.battle.intent_targets import _build_tags, _infer_mass_type_from_skill, _normalize_target_by_skill
    from events.battle.common_routes import _try_apply_redirect
    snapshot=deepcopy({'characters':room.get('characters',[]),'battle_state':room['battle_state']})
    battle=snapshot['battle_state']
    battle.setdefault('resolve',{})
    slots=battle['slots']
    if source==target or slots[source].get('actor_id')==slots[target].get('actor_id'):
        return {}
    if any(slots[key].get('disabled') or not _is_actor_placed(snapshot,slots[key].get('actor_id'))
           for key in (source,target)):
        return {}
    intents=battle.setdefault('intents',{})
    for intent in intents.values():
        if intent.get('skill_id'):
            intent['committed']=True  # Forecast the announced selection after commitment.
    opponent=intents.get(target,{})
    opponent_id=opponent.get('skill_id')
    opponent_skill=all_skill_data.get(opponent_id)
    if (not opponent_skill or is_unmatchable_skill(opponent_skill)
            or _infer_target_scope_from_skill_data(opponent_skill)=='self'):
        return {}
    characters={char['id']:char for char in snapshot.get('characters',[])}
    # Each candidate is forecast as the latest declaration, so it may redirect the opponent (B03 §6).
    latest=max((int(intent.get(key) or 0) for intent in intents.values() for key in ('intent_rev','committed_at')),
               default=0)+1
    unredirected=deepcopy((opponent,slots[target]))
    result={}
    failed=[]
    for skill_id in dict.fromkeys(candidates):
        yield_work()
        skill=all_skill_data.get(skill_id)
        if not skill or _infer_mass_type_from_skill(skill_id) or is_unmatchable_skill(skill):
            continue
        if _infer_target_scope_from_skill_data(skill)=='self':
            continue
        if _get_inherent_skill_cancel_reason(skill,opponent_skill):
            continue
        selection={'type':'single_slot','slot_id':target}
        selection,error=_normalize_target_by_skill(skill_id,selection,state=battle,source_slot_id=source,allow_none=False)
        if error:
            continue
        intents[source]={**intents.get(source,{}),'skill_id':skill_id,'committed':True,
                         'target':selection,'tags':_build_tags(skill_id,selection),
                         'intent_rev':latest,'committed_at':latest}
        intents[target],slots[target]=deepcopy(unredirected)
        _try_apply_redirect(None,None,battle,source)
        paired=_answers(snapshot,battle,intents,source,target,skill)
        if not paired:
            continue
        try:
            odds=calculate_match(characters[slots[source]['actor_id']],characters[slots[target]['actor_id']],skill_id,opponent_id,
                                 trusted=True)
        except Exception as error:
            failed.append(f'{skill_id}: {error}')
            continue
        result[skill_id]={key:odds[key] for key in ('advantage','win_rate','has_excluded_effects')}
    if failed:
        logger.warning('Forecast skipped %d of %d skills (%s)',len(failed),len(candidates),'; '.join(failed[:3]))
    return result


def _answers(snapshot, battle, intents, source, target, skill):
    """この宣言のとき、`source` と `target` の枠が対決するか。広域と、待機した防御・回避も含む。"""
    slots = battle['slots']
    if (intents[target].get('tags') or {}).get('mass_type'):
        return mass_partner(snapshot, slots, intents, target, slots[source].get('actor_id')) == source
    if match_partner(snapshot, slots, intents, source) == target:
        return True
    if is_defense_or_evasion_skill(skill) or _is_same_team_slot_pair(slots, source, target):
        return False
    reaction = select_reaction(snapshot, battle, intents, slots[target].get('actor_id'))
    return bool(reaction) and reaction.slot == target
