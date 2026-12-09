"""出身国のボーナス・色彩と、その判定に使う同じ速さの判定。"""
import re

from manager.battle.skill_rules import is_attack_skill, is_evade_skill
from manager.buffs.apply import apply_buff
from manager.buffs.stats import has_buff_named
from manager.status import get_status_value

# 出身国ボーナスとして常時付与するバフ定義
# ※ id=1,2,12 は「他国ボーナス選択」対象
ORIGIN_BONUS_BUFFS = {
    1: {"buff_id": "Bu-21", "name": "色とりどりの輝石"},
    2: {"buff_id": "Bu-22", "name": "空を巡る叡智"},
    3: {"buff_id": "Bu-10", "name": "小麦色の風"},
    4: {"buff_id": "Bu-13", "name": "大魔女の末裔"},
    5: {"buff_id": "Bu-14", "name": "神樹の恩寵"},
    6: {"buff_id": "Bu-15", "name": "厄災を探究せし理性"},
    7: {"buff_id": "Bu-16", "name": "厄災と共に生きる知恵"},
    8: {"buff_id": "Bu-17", "name": "反撃の石"},
    9: {"buff_id": "Bu-18", "name": "誉れ高き刃"},
    10: {"buff_id": "Bu-09", "name": "爆縮", "count": 8},
    11: {"buff_id": "Bu-24", "name": "いずれ彩られる純白"},
    12: {"buff_id": "Bu-20", "name": "世界を見下ろす黒鳥"},
    13: {"buff_id": "Bu-19", "name": "畏怖の衣"},
}

BONUS_SELECTABLE_ORIGINS = {1, 2, 12}

ORIGIN_WADATSUMI = 9
ORIGIN_FLODIAS = 14
ORIGIN_AL_CARMEIL = 15
ORIGIN_GRAND_LITTERAL_BLANC = 11
ORIGIN_ALTOMAGIA = 16
ORIGIN_EMRIDA = 17

COLORATION_BUFF_ID = "Bu-28"
COLORATION_BUFF_NAME = "色彩"

ORIGIN_BONUS_BUFFS.update({
    ORIGIN_FLODIAS: {"buff_id": "Bu-26", "name": "活力の行き重なる落合"},
    ORIGIN_AL_CARMEIL: {"buff_id": "Bu-25", "name": "砂海を流離う行人"},
    ORIGIN_ALTOMAGIA: {"buff_id": "Bu-23", "name": "狭霧に息づく神秘"},
    ORIGIN_EMRIDA: {"buff_id": "Bu-27", "name": "盛夏と共鳴る高揚"},
})

def _parse_origin_value(raw_value):
    try:
        val_str = str(raw_value).strip()
        match = re.match(r'^(-?\d+)', val_str)
        if match:
            return int(match.group(1))
        return int(raw_value)
    except Exception:
        return 0


def get_origin_and_bonus_ids(char_obj):
    """
    キャラクターの「出身」「ボーナス(故郷)」IDを取得する。
    """
    if not char_obj:
        return 0, 0

    origin_val = 0
    bonus_val = 0
    params = char_obj.get('params', [])

    for p in params:
        label = p.get('label')
        int_val = _parse_origin_value(p.get('value', '0'))

        if label == '出身':
            origin_val = int_val
        elif label in ['ボーナス', '故郷']:
            bonus_val = int_val

    return origin_val, bonus_val


def get_origin_bonus_buffs(char_obj):
    """
    出身/ボーナス設定から、初期付与すべき出身国ボーナスバフ一覧を返す。
    """
    origin_val, bonus_val = get_origin_and_bonus_ids(char_obj)
    selected_origin_ids = []

    # 自国バフ
    if origin_val in ORIGIN_BONUS_BUFFS:
        selected_origin_ids.append(origin_val)

    # 特殊3国のみ「他国ボーナス」を追加
    if origin_val in BONUS_SELECTABLE_ORIGINS and bonus_val in ORIGIN_BONUS_BUFFS:
        if bonus_val not in selected_origin_ids:
            selected_origin_ids.append(bonus_val)
    # 旧データ互換: 出身が未設定でボーナスだけある場合
    elif origin_val == 0 and bonus_val in ORIGIN_BONUS_BUFFS:
        if bonus_val not in selected_origin_ids:
            selected_origin_ids.append(bonus_val)

    return [dict(ORIGIN_BONUS_BUFFS[o_id]) for o_id in selected_origin_ids]


def apply_origin_bonus_buffs(char_obj):
    """
    出身国ボーナスバフを付与する。
    特殊3国(1,2,12)は「自国+ボーナス国」の2種を同時付与する。
    """
    if not char_obj:
        return

    for buff in get_origin_bonus_buffs(char_obj):
        payload = {
            "buff_id": buff.get("buff_id"),
            "origin_bonus": True,
        }
        apply_buff(
            char_obj,
            buff.get("name"),
            -1,
            0,
            data=payload,
            count=buff.get("count"),
        )


def get_effective_origin_id(char_obj):
    """
    キャラクターの有効な出身IDを取得する。
    優先順位:
    1. 出身が特殊3国(1/2/12)で、'ボーナス'(or '故郷') が 0 以外ならその値。
    2. それ以外は '出身' の値。
    3. 旧データ互換として、出身が 0 かつボーナスのみ存在する場合はボーナス値。
    """
    origin_val, bonus_val = get_origin_and_bonus_ids(char_obj)

    if origin_val in BONUS_SELECTABLE_ORIGINS and bonus_val != 0:
        return bonus_val
    if origin_val == 0 and bonus_val != 0:
        return bonus_val
    return origin_val


def _canonical_team(raw_value):
    text = str(raw_value or '').strip().lower()
    if text in {'ally', 'friend', 'friends', 'player'}:
        return 'ally'
    if text in {'enemy', 'foe', 'opponent', 'npc', 'boss'}:
        return 'enemy'
    return text


def _resolve_context_characters(state=None, context=None):
    if isinstance(context, dict):
        characters = context.get('characters')
        if isinstance(characters, list):
            return characters
        room_state = context.get('room_state')
        if isinstance(room_state, dict) and isinstance(room_state.get('characters'), list):
            return room_state.get('characters', [])
    if isinstance(state, dict) and isinstance(state.get('characters'), list):
        return state.get('characters', [])
    return []


def _iter_active_characters(state=None, context=None):
    from manager.battle.action_slot_mode import is_character_deployed

    for char in _resolve_context_characters(state=state, context=context):
        if not isinstance(char, dict):
            continue
        if int(char.get('hp', 0) or 0) <= 0:
            continue
        if bool(char.get('is_escaped', False)):
            continue
        if not is_character_deployed(char):
            continue
        yield char


def _resolve_battle_state_from_context(state=None, context=None):
    if isinstance(context, dict):
        battle_state = context.get('battle_state')
        if isinstance(battle_state, dict):
            return battle_state
        room_state = context.get('room_state')
        if isinstance(room_state, dict) and isinstance(room_state.get('battle_state'), dict):
            return room_state.get('battle_state', {})
    if isinstance(state, dict) and isinstance(state.get('battle_state'), dict):
        return state.get('battle_state', {})
    return {}


def _resolve_actor_round_speed(actor_char, state=None, context=None):
    if not isinstance(actor_char, dict):
        return 0
    try:
        speed_val = int(get_status_value(actor_char, '速度値') or 0)
    except Exception:
        speed_val = 0
    if speed_val > 0:
        return speed_val

    # Fallback for flows where speed is kept as aggregate fields.
    for speed_key in ('totalSpeed', 'speed', 'initiative'):
        try:
            fallback_speed = int(actor_char.get(speed_key, 0) or 0)
        except Exception:
            fallback_speed = 0
        if fallback_speed > 0:
            return fallback_speed

    actor_id = actor_char.get('id')
    if not actor_id:
        return 0

    battle_state = _resolve_battle_state_from_context(state=state, context=context)
    slots = battle_state.get('slots', {}) if isinstance(battle_state, dict) else {}
    if not isinstance(slots, dict):
        return 0

    slot_speeds = []
    for slot in slots.values():
        if not isinstance(slot, dict):
            continue
        if str(slot.get('actor_id')) != str(actor_id):
            continue
        if bool(slot.get('disabled', False)):
            continue
        try:
            initiative = int(slot.get('initiative', 0) or 0)
        except Exception:
            initiative = 0
        if initiative > 0:
            slot_speeds.append(initiative)

    if not slot_speeds:
        return 0
    return max(slot_speeds)


def team_has_origin(actor_char, origin_id, state=None, context=None):
    actor_team = _canonical_team((actor_char or {}).get('type'))
    if not actor_team:
        return False

    enemy_team = 'enemy' if actor_team == 'ally' else 'ally'
    for char in _iter_active_characters(state=state, context=context):
        if str(char.get('id')) == str((actor_char or {}).get('id')):
            continue
        if _canonical_team(char.get('type')) != enemy_team:
            continue
        if get_effective_origin_id(char) == int(origin_id):
            return True
    return False


def _has_same_speed_peer_with_fallback(actor_char, state=None, context=None):
    if not isinstance(actor_char, dict):
        return False

    actor_speed = int(_resolve_actor_round_speed(actor_char, state=state, context=context) or 0)
    if actor_speed <= 0:
        return False

    actor_id = actor_char.get('id')
    for char in _iter_active_characters(state=state, context=context):
        if str(char.get('id')) == str(actor_id):
            continue
        other_speed = int(_resolve_actor_round_speed(char, state=state, context=context) or 0)
        if other_speed == actor_speed:
            return True
    return False


def has_same_speed_peer(actor_char, state=None, context=None):
    if not isinstance(actor_char, dict):
        return False

    actor_speed = int(get_status_value(actor_char, '速度値') or 0)
    if actor_speed <= 0:
        return False

    actor_id = actor_char.get('id')
    for char in _iter_active_characters(state=state, context=context):
        if str(char.get('id')) == str(actor_id):
            continue
        other_speed = int(get_status_value(char, '速度値') or 0)
        if other_speed == actor_speed:
            return True
    return False


def get_target_coloration_attack_bonus(actor_char, target_char, skill_data):
    actor_team = _canonical_team((actor_char or {}).get('type'))
    target_team = _canonical_team((target_char or {}).get('type'))
    target_is_enemy = bool(actor_team and target_team and actor_team != target_team)

    if not target_is_enemy:
        return 0
    if not is_attack_skill(skill_data):
        return 0
    if not has_buff_named(target_char, COLORATION_BUFF_NAME):
        return 0
    return 1


def compute_origin_skill_modifiers(actor_char, target_char, skill_data, state=None, context=None):
    modifiers = {
        'base_power_bonus': 0,
        'final_power_bonus': 0,
        'dice_power_bonus': 0,
    }
    if not isinstance(actor_char, dict):
        return modifiers

    origin_id = get_effective_origin_id(actor_char)
    actor_team = _canonical_team(actor_char.get('type'))
    target_team = _canonical_team((target_char or {}).get('type'))
    target_is_enemy = bool(actor_team and target_team and actor_team != target_team)

    modifiers['final_power_bonus'] += get_target_coloration_attack_bonus(actor_char, target_char, skill_data)

    # ワダツミ「誉れ高き刃」：斬撃スキルの基礎威力+1（卓上ルール本の出身国ボーナス）。
    if origin_id == ORIGIN_WADATSUMI and str((skill_data or {}).get('属性') or '') == '斬撃':
        modifiers['base_power_bonus'] += 1

    if origin_id == ORIGIN_FLODIAS and is_evade_skill(skill_data):
        modifiers['dice_power_bonus'] += 1
        if team_has_origin(actor_char, 13, state=state, context=context):
            modifiers['dice_power_bonus'] += 1

    if origin_id == ORIGIN_EMRIDA and _has_same_speed_peer_with_fallback(actor_char, state=state, context=context):
        modifiers['base_power_bonus'] += 1

    return modifiers


def build_origin_hit_changes(actor_char, target_char, context=None):
    logs = []
    changes = []
    if not isinstance(actor_char, dict) or not isinstance(target_char, dict):
        return logs, changes

    actor_team = _canonical_team(actor_char.get('type'))
    target_team = _canonical_team(target_char.get('type'))
    target_is_enemy = bool(actor_team and target_team and actor_team != target_team)

    if get_effective_origin_id(actor_char) == ORIGIN_GRAND_LITTERAL_BLANC and target_is_enemy:
        changes.append((
            target_char,
            "APPLY_BUFF",
            COLORATION_BUFF_NAME,
            {
                "lasting": 2,
                "delay": 0,
                "data": {"buff_id": COLORATION_BUFF_ID},
            }
        ))
        logs.append("[色彩付与]")

    return logs, changes


def get_round_end_origin_recoveries(char_obj):
    recoveries = {}
    origin_id = get_effective_origin_id(char_obj)
    if origin_id == 5:
        recoveries['HP'] = 3
    if origin_id == ORIGIN_ALTOMAGIA:
        recoveries['MP'] = 1
    return recoveries
