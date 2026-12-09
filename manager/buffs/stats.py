"""バフの解除・有無の確認・フラグ消し、バフによるステータス補正。"""
from manager.buffs.stack_resources import _get_stack_resource_stat_bonus
from manager.labels import normalize_buff_name, normalize_status_name
from manager.logs import setup_logger
from manager.passives.effects import get_passive_stat_mod

logger = setup_logger(__name__)


def remove_buff(char_obj, buff_name):
    """バフを削除する"""
    if not char_obj or 'special_buffs' not in char_obj: return
    buff_name = normalize_buff_name(buff_name)
    char_obj['special_buffs'] = [
        b for b in char_obj['special_buffs']
        if normalize_buff_name(b.get('name')) != buff_name
    ]


def clear_newly_applied_flags(state_or_characters):
    """
    newly_applied フラグを一括でクリアする。
    引数は room_state(dict) か characters(list) のどちらでも受け付ける。
    Returns:
        int: クリアしたフラグ数
    """
    if isinstance(state_or_characters, dict):
        characters = state_or_characters.get('characters', [])
    elif isinstance(state_or_characters, list):
        characters = state_or_characters
    else:
        characters = []

    cleared = 0
    for char in characters:
        if not isinstance(char, dict):
            continue
        buffs = char.get('special_buffs', [])
        if not isinstance(buffs, list):
            continue
        for buff in buffs:
            if isinstance(buff, dict) and ('newly_applied' in buff):
                del buff['newly_applied']
                cleared += 1
    return cleared


def clear_round_limited_flags(state_or_characters):
    """
    1ラウンド限定で有効なフラグをラウンド開始時にクリアする。

    NOTE:
    - `clear_newly_applied_flags` はマッチ単位で頻繁に呼ばれるため、
      ラウンド単位フラグのクリアはこの関数に分離する。
    """
    if isinstance(state_or_characters, dict):
        characters = state_or_characters.get('characters', [])
    elif isinstance(state_or_characters, list):
        characters = state_or_characters
    else:
        characters = []

    cleared = 0
    for char in characters:
        if not isinstance(char, dict):
            continue
        flags = char.get('flags')
        if not isinstance(flags, dict):
            continue
        if 'fissure_received_this_round' in flags:
            flags.pop('fissure_received_this_round', None)
            cleared += 1
    return cleared


def get_buff_stat_mod(char_obj, stat_name):
    """
    キャラクターのバフから特定のステータス補正値の合計を取得

    Args:
        char_obj (dict): キャラクターオブジェクト
        stat_name (str): ステータス名（例: "基礎威力", "物理補正"）

    Returns:
        int: 補正値の合計
    """
    stat_name = normalize_status_name(stat_name)
    if not char_obj or 'special_buffs' not in char_obj:
        return 0

    total_mod = 0
    for buff in char_obj.get('special_buffs', []):
        # ディレイ中のバフは無効
        if buff.get('delay', 0) > 0:
            continue

        total_mod += _get_stack_resource_stat_bonus(buff, stat_name)

        # stat_modsを取得 (トップレベル or data内)
        stat_mods = buff.get('stat_mods')
        if not stat_mods and 'data' in buff:
            stat_mods = buff['data'].get('stat_mods')

        # キャッシュされていない場合、または動的パターンの可能性がある場合は解決を試みる
        if not stat_mods:
            from manager.buffs.catalog import resolve_runtime_buff_effect
            effect_data = resolve_runtime_buff_effect(buff)
            if effect_data:
                stat_mods = effect_data.get('stat_mods')

        if not isinstance(stat_mods, dict):
            # stat_modsが辞書でない場合はスキップ
            continue

        normalized_mods = {normalize_status_name(k): v for k, v in stat_mods.items()}
        if stat_name in normalized_mods:
            try:
                mod_value = int(normalized_mods[stat_name])
                total_mod += mod_value
            except (ValueError, TypeError) as e:
                logger.warning(
                    f"バフ '{normalize_buff_name(buff.get('name'))}' の stat_mods['{stat_name}'] が不正: {normalized_mods.get(stat_name)}"
                )
                continue

    return total_mod + get_passive_stat_mod(char_obj, stat_name)

def get_buff_stat_mod_details(char_obj, stat_name):
    """
    キャラクターのバフから特定のステータス補正値の詳細リストを取得

    Returns:
        list: [{'source': 'バフ名', 'value': 2, 'type': 'buff'/'debuff'}, ...]
    """
    stat_name = normalize_status_name(stat_name)
    if not char_obj or 'special_buffs' not in char_obj:
        return []

    details = []
    for buff in char_obj.get('special_buffs', []):
        if buff.get('delay', 0) > 0:
            continue

        stack_bonus = _get_stack_resource_stat_bonus(buff, stat_name)
        if stack_bonus != 0:
            details.append({
                'source': normalize_buff_name(buff.get('name')),
                'value': stack_bonus,
                'type': 'buff'
            })

        stat_mods = buff.get('stat_mods')
        if not stat_mods and 'data' in buff:
            stat_mods = buff['data'].get('stat_mods')

        if not stat_mods:
            from manager.buffs.catalog import resolve_runtime_buff_effect
            effect_data = resolve_runtime_buff_effect(buff)
            if effect_data:
                stat_mods = effect_data.get('stat_mods')

        if not isinstance(stat_mods, dict):
            continue

        normalized_mods = {normalize_status_name(k): v for k, v in stat_mods.items()}
        if stat_name in normalized_mods:
            try:
                mod_value = int(normalized_mods[stat_name])
                if mod_value != 0:
                    details.append({
                        'source': normalize_buff_name(buff.get('name')),
                        'value': mod_value,
                        'type': 'buff' if mod_value > 0 else 'debuff'
                    })
            except (ValueError, TypeError):
                continue
    return details

def has_buff_named(char_obj, buff_name):
    if not isinstance(char_obj, dict):
        return False
    buff_name = normalize_buff_name(buff_name)
    buffs = char_obj.get('special_buffs', [])
    if not isinstance(buffs, list):
        return False
    return any(
        isinstance(buff, dict) and normalize_buff_name(buff.get('name')) == buff_name
        for buff in buffs
    )
