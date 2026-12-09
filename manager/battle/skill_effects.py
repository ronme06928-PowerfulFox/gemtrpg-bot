"""
スキル効果適用ロジックモジュール
"""
import json
import logging
from manager.game_logic import process_skill_effects, get_status_value, apply_buff, remove_buff
from manager.room_manager import _update_char_stat, broadcast_log
from manager.constants import DamageSource
from manager.battle.damage_context import build_damage_context
from manager.battle.hidden_passives import reveal_passive
from manager.summons.service import apply_summon_change
from manager.granted_skills.service import apply_grant_skill_change
from manager.buffs.bleed import consume_bleed_maintenance_stack

logger = logging.getLogger(__name__)


def apply_skill_effects_bidirectional(
    room, state, winner_side, a_char, d_char, a_skill, d_skill, damage_val=0, *, pre_damage_bonus
):
    """Apply HIT effects after the clash has applied END_MATCH, WIN and LOSE."""
    effects_a = []
    effects_d = []

    logger.debug(f"[apply_skill_effects_bidirectional] Called: winner={winner_side}, a_char={a_char['name'] if a_char else None}, d_char={d_char['name'] if d_char else None}")

    if a_skill:
        try:
            effects_a = json.loads(a_skill.get('特記処理', '{}')).get("effects", [])
        except:
            pass

    if d_skill:
        try:
            effects_d = json.loads(d_skill.get('特記処理', '{}')).get("effects", [])
        except:
            pass

    total_bonus_dmg = pre_damage_bonus
    custom_damage_applied = 0
    damage_events = []
    all_logs = []
    context = {
        'room': room,
        'characters': state.get('characters', []),
        'timeline': state.get('timeline', []),
    }

    primary_target = d_char if winner_side == 'attacker' else a_char

    # 内部関数: 変更内容の即時適用
    def apply_local_changes(changes, target_char, source_actor=None, source_skill=None, *, timed_change_ids):
        nonlocal custom_damage_applied

        # 重複防止のためのセット (char_id, type, name, str(value))
        applied_changes = set()

        for change in changes:
            char, type_, name, value = change
            # APPLY_STATE の場合、重複チェックを行う
            if type_ == "APPLY_STATE" and id(change) not in timed_change_ids:
                try:
                    # valueが辞書などの場合に対応するため文字列化してキーにする
                    change_key = (char.get('id'), type_, name, str(value))
                    if change_key in applied_changes:
                        logger.warning(f"[Duplicate Check] Skipping duplicate effect for {char['name']}: {name} value={value}")
                        continue
                    applied_changes.add(change_key)
                except Exception as e:
                    logger.error(f"[Duplicate Check] Error creating key: {e}")

            if type_ == "APPLY_STATE":
                # バフ補正を除外した基礎値のみを取得
                base_curr = 0
                if name == 'HP':
                    base_curr = int(char.get('hp', 0))
                elif name == 'MP':
                    base_curr = int(char.get('mp', 0))
                else:
                    # statesから基礎値を取得
                    state_obj = next((s for s in char.get('states', []) if s.get('name') == name), None)
                    if state_obj:
                        try:
                            base_curr = int(state_obj.get('value', 0))
                        except ValueError:
                            base_curr = 0

                logger.debug(f"[APPLY_STATE] {char['name']}: {name} base_current={base_curr}, adding={value}, new={base_curr + value}")
                _update_char_stat(room, char, name, base_curr + value, username=f"[{name}]")
            elif type_ == "SET_STATUS":
                _update_char_stat(room, char, name, value, username=f"[{name}]")
            elif type_ == "CUSTOM_DAMAGE":
                damage_source = None
                if name == "破裂爆発":
                    damage_source = DamageSource.RUPTURE
                elif "亀裂" in name:
                    damage_source = DamageSource.FISSURE
                else:
                    damage_source = DamageSource.SKILL_EFFECT

                _update_char_stat(
                    room,
                    char,
                    'HP',
                    char['hp'] - value,
                    username=f"[{name}]",
                    source=damage_source,
                    damage_context=build_damage_context(
                        actor=source_actor,
                        skill_data=source_skill,
                        damage_type=damage_source,
                    ),
                )
                damage_events.append({'target_name': char['name'], 'target_id': char.get('id'), 'source': name, 'value': value})

                # ★修正: 対象が本来のダメージ対象(敗者)の場合のみ合計に加算
                if target_char and char.get('id') == target_char.get('id'):
                    custom_damage_applied += value
            elif type_ == "CONSUME_BLEED_MAINTENANCE":
                consumed, remaining = consume_bleed_maintenance_stack(char, amount=int(value or 1))
                if consumed > 0:
                    broadcast_log(room, f"[出血遷延] {char['name']} の維持効果を1消費 (残{remaining})", 'state-change')
            elif type_ == "APPLY_BUFF":
                apply_buff(char, name, value["lasting"], value["delay"], data=value.get("data"), count=value.get("count"))
                broadcast_log(room, f"[{name}] が {char['name']} に付与されました。", 'state-change')
            elif type_ == "REMOVE_BUFF":
                remove_buff(char, name)
            # Reuse effects are scheduled as virtual slots by Select/Resolve.
            elif type_ == "APPLY_STATE_TO_ALL_OTHERS":
                orig_target_id = char.get("id")
                orig_target_type = char.get("type")
                for other_char in state["characters"]:
                    if other_char.get("type") != orig_target_type and other_char.get("id") != orig_target_id:
                        curr = get_status_value(other_char, name)
                        _update_char_stat(room, other_char, name, curr + value, username=f"[{name}]")
            elif type_ == "SET_FLAG":
                if 'flags' not in char:
                    char['flags'] = {}
                char['flags'][name] = value
            elif type_ == "SUMMON_CHARACTER":
                res = apply_summon_change(room, state, char, value)
                if res.get("ok"):
                    broadcast_log(room, res.get("message", "召喚が発生した。"), "state-change")
                else:
                    logger.warning("[apply_skill_effects_bidirectional summon failed] %s", res.get("message"))
            elif type_ == "REVEAL_PASSIVE":
                reveal_passive(room, char, name, (state or {}).get("round", 0))
            elif type_ == "GRANT_SKILL":
                grant_payload = dict(value) if isinstance(value, dict) else {}
                if "skill_id" not in grant_payload:
                    grant_payload["skill_id"] = name
                res = apply_grant_skill_change(room, state, a_char, char, grant_payload)
                if res.get("ok"):
                    broadcast_log(room, res.get("message", "スキル付与が発生した。"), "state-change")
                else:
                    logger.warning("[apply_skill_effects_bidirectional grant_skill failed] %s", res.get("message"))

    if winner_side == 'attacker':
        effects, actor, target, actor_skill, target_skill = effects_a, a_char, d_char, a_skill, d_skill
    else:
        effects, actor, target, actor_skill, target_skill = effects_d, d_char, a_char, d_skill, a_skill
    context['actor_skill_data'] = actor_skill
    timed_change_ids = context['timed_change_ids'] = set()
    damage_bonus, logs, changes = process_skill_effects(
        effects, "HIT", actor, target, target_skill, context=context, base_damage=damage_val + total_bonus_dmg,
    )
    total_bonus_dmg += damage_bonus
    all_logs.extend(logs)
    apply_local_changes(
        changes, primary_target, source_actor=actor, source_skill=actor_skill, timed_change_ids=timed_change_ids,
    )

    return total_bonus_dmg, all_logs, custom_damage_applied, damage_events
