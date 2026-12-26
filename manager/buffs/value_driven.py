"""付与時の data.value で強さが決まるバフ（Bu-32〜47）。DB の effect は空で、効果はこの表が作る。"""


def _power(tag, sign):
    def build(value):
        return {
            "power_bonus": [{
                "condition": {"source": "skill", "param": "tags", "operator": "CONTAINS", "value": tag},
                "operation": "FIXED",
                "value": sign * value,
                "apply_to": "base",
            }]
        }
    return build


def _stat(stat, sign):
    return lambda value: {"stat_mods": {stat: sign * value}}


def _fissure(consume):
    return lambda value: {"state_bonus": [{"stat": "亀裂", "operation": "FIXED", "value": value, "consume": consume}]}


def _rate(value, sign):
    rate = 1.0 + sign * value / 100.0
    return max(0.0, rate) if sign < 0 else rate


def _incoming(sign):
    def build(value):
        rate = _rate(value, sign)
        return {"damage_multiplier": rate, "incoming_damage_multiplier": rate}
    return build


def _outgoing(sign):
    return lambda value: {"outgoing_damage_multiplier": _rate(value, sign)}


VALUE_DRIVEN_EFFECTS = {
    "Bu-32": _power("攻撃", 1),
    "Bu-33": _power("守備", 1),
    "Bu-34": _power("攻撃", -1),
    "Bu-35": _power("守備", -1),
    "Bu-36": _stat("物理補正", 1),
    "Bu-37": _stat("物理補正", -1),
    "Bu-38": _stat("魔法補正", 1),
    "Bu-39": _stat("魔法補正", -1),
    "Bu-40": _fissure(False),
    "Bu-41": _fissure(True),
    "Bu-42": _stat("行動回数", 1),
    "Bu-43": _incoming(1),
    "Bu-44": _incoming(-1),
    "Bu-45": _outgoing(1),
    "Bu-46": _outgoing(-1),
    "Bu-47": lambda value: {"on_damage_state": {"stat": "出血", "value": value}},
}

VALUE_DRIVEN_BUFF_IDS = frozenset(VALUE_DRIVEN_EFFECTS)
# 受けた人に不利なもの
HARMFUL_BUFF_IDS = frozenset(("Bu-34", "Bu-35", "Bu-37", "Bu-39", "Bu-43", "Bu-46", "Bu-47"))


def read_value(buff_entry):
    """バフの行から強さの値を読む。読めなければ None。"""
    if not isinstance(buff_entry, dict):
        return None
    data = buff_entry.get("data")
    for raw in (buff_entry.get("value"), data.get("value") if isinstance(data, dict) else None):
        try:
            return int(raw)
        except (TypeError, ValueError):
            continue
    return None


def build_value_driven_effect(buff_id, value, apply_to=None):
    """`apply_to` は威力のバフ（Bu-32〜35）の行き先。省略時は基礎威力。"""
    build = VALUE_DRIVEN_EFFECTS.get(buff_id)
    effect = build(value) if build else {}
    if apply_to == "match":
        for row in effect.get("power_bonus", []):
            row["apply_to"] = apply_to
    return effect
