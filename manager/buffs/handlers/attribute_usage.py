"""Battle-long power adjustment from an actor's declared attribute usage."""
from manager.buffs.catalog import resolve_runtime_buff_effect


OPERATION = "ATTRIBUTE_USAGE"
ATTRIBUTES = ("斬撃", "打撃", "貫通")
STATE_KEY = "attribute_usage"


def is_usage_rule(rule):
    return isinstance(rule, dict) and rule.get("operation") == OPERATION


def inspect_usage_rules(effect, add):
    rows = effect.get("power_bonus")
    if not isinstance(rows, list):
        return
    for index, row in enumerate(rows):
        if not is_usage_rule(row):
            continue
        path = f"effect.power_bonus[{index}]"
        if row.keys() - {"operation", "apply_to", "min_bonus", "value", "max_bonus"}:
            add(path, "属性使用の補正に未定義の項目があります")
        minimum, initial, maximum = (row.get(key) for key in ("min_bonus", "value", "max_bonus"))
        if row.get("apply_to") not in ("base", "match"):
            add(f"{path}.apply_to", "属性使用の補正は base か match を指定してください")
        if (any(type(value) is not int for value in (minimum, initial, maximum))
                or not minimum <= initial <= maximum):
            add(path, "属性使用の補正は下限・開始値・上限の順に整数を指定してください")


def active_rule(actor):
    for buff in actor.get("special_buffs", []):
        if not isinstance(buff, dict) or buff.get("delay", 0) > 0:
            continue
        rows = resolve_runtime_buff_effect(buff).get("power_bonus")
        if isinstance(rows, list):
            for row in rows:
                if is_usage_rule(row):
                    return row
    return None


def power_bonus(actor, rule, context):
    battle = (context or {}).get("battle_state")
    if battle is None:
        battle = ((context or {}).get("room_state") or {}).get("battle_state", {})
    entry = battle.get(STATE_KEY, {}).get(str(actor.get("id")))
    return entry["value"] if entry is not None else rule["value"]


def _entry(state, actor, rule):
    rows = state.setdefault("battle_state", {}).setdefault(STATE_KEY, {})
    return rows.setdefault(str(actor["id"]), {
        "value": rule["value"], "used": [], "current": [], "previous": [],
        "round": state.get("round", 0), "slots": [],
    })


def initialize(state, actor):
    rule = active_rule(actor)
    if rule is not None and actor.get("id"):
        _entry(state, actor, rule)


def _advance(entry, number):
    if entry["round"] != number:
        previous = entry["current"] if entry["round"] == number - 1 else []
        entry.update(round=number, previous=previous, current=[], slots=[])


def advance_round(state):
    for entry in state.get("battle_state", {}).get(STATE_KEY, {}).values():
        _advance(entry, state["round"])


def record(state, actor, rule, attribute, slot_id):
    entry = _entry(state, actor, rule)
    _advance(entry, state["round"])
    if slot_id in entry["slots"]:
        return

    if attribute not in entry["used"]:
        entry["used"].append(attribute)
        entry["value"] = min(rule["max_bonus"], entry["value"] + 1)
    elif attribute in entry["previous"]:
        entry["value"] = max(rule["min_bonus"], entry["value"] - 1)
    if attribute not in entry["current"]:
        entry["current"].append(attribute)
    entry["slots"].append(slot_id)
