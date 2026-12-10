"""確定したマッチの敗北の記録と、敗北時の被ダメージ軽減（B03 §8.6）。"""
from manager.buffs.catalog import resolve_runtime_buff_effect


def record_match_loss(state, loser, skill):
    """敗者と敗者自身のスキルを、戦闘中だけの記録にラウンドごとに足す。"""
    battle = (state or {}).get("battle_state")
    if not isinstance(battle, dict) or not isinstance(loser, dict):
        return
    losses = battle.setdefault("match_losses", {}).setdefault(str(state.get("round", 0)), [])
    losses.append({"char_id": loser.get("id"), "skill_id": (skill or {}).get("id")})


def other_ally_losses_this_round(state, owner):
    """このラウンドに負けた、持ち主と同じ陣営のキャラの人数。本人と召喚は数えない。"""
    battle = (state or {}).get("battle_state") or {}
    rows = (battle.get("match_losses") or {}).get(str(state.get("round", 0)), [])
    allies = {char.get("id") for char in state.get("characters", [])
              if char.get("type") == (owner or {}).get("type") and not char.get("is_summoned")}
    return len({row["char_id"] for row in rows if row["char_id"] in allies} - {(owner or {}).get("id")})


def reduce_match_loss_damage(loser, winner, loser_skill, damage, check_condition_fn):
    """持ち主のバフの match_loss_damage_reduction を、その敗北のダメージから引く。"""
    total = 0
    for buff in (loser or {}).get("special_buffs", []):
        if not isinstance(buff, dict) or buff.get("delay", 0) > 0:
            continue
        rule = (resolve_runtime_buff_effect(buff) or {}).get("match_loss_damage_reduction")
        if not isinstance(rule, dict):
            continue
        condition = rule.get("condition")
        if condition and not check_condition_fn(condition, loser, winner, actor_skill_data=loser_skill):
            continue
        total += int(rule.get("value", 0) or 0)
    return max(0, int(damage) - total)
