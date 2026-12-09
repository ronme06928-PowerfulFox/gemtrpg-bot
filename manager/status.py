"""キャラクターのステータスの読み書き（バフ・パッシブの補正込み）。"""
from manager.buffs.stats import get_buff_stat_mod
from manager.labels import normalize_status_name


def get_status_value(char_obj, status_name):
    """キャラクターから特定のステータス値を取得する（バフ補正込み）"""
    if not char_obj: return 0
    status_name = normalize_status_name(status_name)
    if status_name == 'HP': return int(char_obj.get('hp', 0))
    if status_name == 'MP': return int(char_obj.get('mp', 0))

    # 敏捷と速度値は別概念:
    # - 敏捷   : パラメータ値（旧称「速度」。STATUS_NAME_ALIASES で吸収）
    # - 速度値 : ロール後の値
    if status_name == '速度値':
        total_speed = char_obj.get('totalSpeed')
        if total_speed is not None:
            return int(total_speed)
        return 0

    # ★ 追加: 行動回数のデフォルト値は 1
    if status_name == '行動回数':
        # paramsになくてもデフォルトで1を返す (その後バフ補正が乗る)
        val = 0
        found = False
        for param in char_obj.get('params', []):
            if normalize_status_name(param.get('label')) == status_name:
                try:
                    val = int(param.get('value', 0))
                    found = True
                    break
                except ValueError: pass
        if not found:
            val = 1

        # バフ補正を加算して返す
        buff_mod = get_buff_stat_mod(char_obj, status_name)
        return max(1, val + buff_mod) # 最低1回は保証

    base_value = 0
    found = False

    # 1. params (固定値) から検索
    for param in char_obj.get('params', []):
        if normalize_status_name(param.get('label')) == status_name:
            try:
                base_value = int(param.get('value', 0))
                found = True
                break
            except ValueError: pass

    # 2. states (変動値) から検索 (paramsになかった場合のみ、または優先度定義によるが現状はparams優先の実装だったためそれに倣う)
    #    ただし元のコードはparamsで見つかればreturnしていたため、同名のものがある場合はparams優先
    if not found:
        state = next((s for s in char_obj.get('states', []) if normalize_status_name(s.get('name')) == status_name), None)
        if state:
            try:
                base_value = int(state.get('value', 0))
            except ValueError: pass

    # 3. バフによる補正を加算
    #    実行時に get_buff_stat_mod が定義されている前提
    buff_mod = get_buff_stat_mod(char_obj, status_name)

    return base_value + buff_mod


def set_status_value(char_obj, status_name, new_value):
    """キャラクターの特定のステータス値を設定する (0未満ガード付き)"""
    if not char_obj: return
    status_name = normalize_status_name(status_name)
    safe_new_value = max(0, int(new_value))

    if status_name == 'HP':
        char_obj['hp'] = safe_new_value
        return
    if status_name == 'MP':
        char_obj['mp'] = safe_new_value
        return

    state = next((s for s in char_obj.get('states', []) if normalize_status_name(s.get('name')) == status_name), None)
    if state:
        state['name'] = status_name
        state['value'] = safe_new_value
    else:
        # Check params if not in states
        # paramsの値を更新することで、get_status_valueがparams優先で取得する挙動と整合させる
        updated_param = False
        for param in char_obj.get('params', []):
            if normalize_status_name(param.get('label')) == status_name:
                param['label'] = status_name
                param['value'] = str(safe_new_value)
                updated_param = True
                break

        if not updated_param:
            if 'states' not in char_obj: char_obj['states'] = []
            char_obj['states'].append({"name": status_name, "value": safe_new_value})


def _safe_int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default
