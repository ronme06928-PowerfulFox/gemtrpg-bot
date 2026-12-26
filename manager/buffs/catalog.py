# manager/buffs/catalog.py
"""
バフの効果の解決。効果は DB のカタログ（HBu- は遺物）と、値で決まるバフ（Bu-32〜47）で決まる。
"""

from manager.buffs.value_driven import HARMFUL_BUFF_IDS, VALUE_DRIVEN_BUFF_IDS, build_value_driven_effect, read_value


def _extract_buff_id(buff_entry):
    if not isinstance(buff_entry, dict):
        return ""
    buff_id = buff_entry.get("buff_id")
    if not buff_id and isinstance(buff_entry.get("data"), dict):
        buff_id = buff_entry["data"].get("buff_id")
    return str(buff_id or "").strip()


def _merge_effect_dict(base, override):
    result = dict(base or {})
    for key, value in (override or {}).items():
        if isinstance(value, dict) and isinstance(result.get(key), dict):
            nested = dict(result.get(key) or {})
            nested.update(value)
            result[key] = nested
        else:
            result[key] = value
    return result


def resolve_runtime_buff_effect(buff_entry):
    """
    Resolve runtime effect data from buff row.
    1) catalog by name (HBu- by id)
    2) overlay instance data
    3) for Bu-32..Bu-47, build the effect from data.value (manager.buffs.value_driven)
    """
    if not isinstance(buff_entry, dict):
        return {}

    buff_id = _extract_buff_id(buff_entry)
    name = buff_entry.get("name")
    base = get_buff_effect(name, buff_id) if buff_id.startswith("HBu-") else get_buff_effect(name)
    effect_data = dict(base) if isinstance(base, dict) else {}

    inst_data = buff_entry.get("data")
    if isinstance(inst_data, dict):
        effect_data = _merge_effect_dict(effect_data, inst_data)

    if buff_id not in VALUE_DRIVEN_BUFF_IDS:
        return effect_data

    value = read_value(buff_entry)
    if value is None:
        raise ValueError(f"{buff_id} requires integer data.value")

    fixed_effect = build_value_driven_effect(buff_id, value, effect_data.get("apply_to"))
    return _merge_effect_dict(effect_data, fixed_effect)


def _catalog_effect(record):
    effect = record.get("effect", {}).copy()
    for field in ("flavor", "description"):
        if record.get(field):
            effect[field] = record[field]
    return effect


def get_buff_effect(buff_name, buff_id=None):
    """バフの効果定義を返す。HBu- は遺物の定義、ほかは DB の共有辞書をバフ名で引く。"""
    if isinstance(buff_id, str) and buff_id.startswith("HBu-"):
        record = get_buff_by_id(buff_id)
        if not record:
            return None
        effect = _catalog_effect(record)
        if effect.get("type") == "stat_mod" and effect.get("stat") and effect.get("value") is not None:
            effect["stat_mods"] = {effect["stat"]: effect["value"]}
        return effect
    if not buff_name:
        return None
    record = find_buff_by_name(buff_name)
    return _catalog_effect(record) if record else None


def is_harmful(buff_entry):
    """受けた人に不利なバフ（デバフ）か。判定には使わず、画面の見分けだけに使う。"""
    buff_id = _extract_buff_id(buff_entry)
    effect = get_buff_effect(buff_entry.get("name"), buff_id) or {}
    return effect.get("category") == "debuff" or buff_id in HARMFUL_BUFF_IDS or bool(effect.get("state_receive_bonus"))


_ids_by_name = {}  # 名前 → 前に引いたID。引くたびに確かめるので、図鑑が変わっても古い物は返さない


def find_buff_by_name(buff_name):
    from extensions import all_buff_data
    record = all_buff_data.get(_ids_by_name.get(buff_name))
    if record and record.get("name") == buff_name:
        return record
    for key, record in all_buff_data.items():
        if record.get("name") == buff_name:
            _ids_by_name[buff_name] = key
            return record
    return None


def get_buff_by_id(buff_id):
    """公開・廃止・復元後の現在の共有辞書からバフを取得する。"""
    if isinstance(buff_id, str) and buff_id.startswith("HBu-"):
        from manager.hollow.runtime import get_reward
        return get_reward("hollow_buff", buff_id)
    from extensions import all_buff_data
    return all_buff_data.get(buff_id)
