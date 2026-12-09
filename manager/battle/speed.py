"""ラウンド開始時の速度値と同速判定。"""

from collections import defaultdict
from html import escape
from random import randint as roll_speed_range

from manager.battle.field_effects import get_stage_speed_roll_mod
from manager.status import _safe_int, get_status_value
from manager.buffs.handlers.speed_mod import SpeedModBuff


SPEED_STYLE_LABEL = "速度スタイル"
SPEED_STYLES = ("標準", "堅実", "奔放")


def get_speed_style(params):
    value = next(
        (param.get("value") for param in params
         if isinstance(param, dict) and param.get("label") == SPEED_STYLE_LABEL),
        None,
    )
    return value if value in SPEED_STYLES else SPEED_STYLES[0]


def roll_speed(state, char):
    try:
        agility = get_status_value(char, "敏捷")
    except (TypeError, ValueError):
        agility = 0

    minimum = 2 + agility // 6
    maximum = 5 + (agility + 3) // 6
    params = char.get("params") or []
    overrides = {}
    for param in params:
        label = param.get("label")
        if label in ("速度最小値", "速度最大値") and label not in overrides:
            value = _safe_int(param.get("value"), None)
            if value is not None:
                overrides[label] = value
    minimum = max(1, overrides.get("速度最小値", minimum))
    maximum = max(minimum, overrides.get("速度最大値", maximum))

    style = get_speed_style(params)
    if style == "堅実" and maximum - minimum >= 3:
        minimum += 1
        maximum -= 1
    elif style == "奔放":
        minimum = max(1, minimum - 1)
        maximum += 1

    roll = roll_speed_range(minimum, maximum)
    modifier = SpeedModBuff.get_speed_modifier(char) + get_stage_speed_roll_mod(state, char)
    return {
        "speed_stat": agility,
        "speed_min": minimum,
        "speed_max": maximum,
        "speed_roll": roll,
        "speed_modifier": modifier,
        "speed": max(1, roll + modifier),
    }


def sort_speed_timeline(timeline, roll_dice):
    groups = defaultdict(list)
    for entry in timeline:
        groups[entry["speed"]].append(entry)

    tiebreak = []
    tie_rolls = {}
    for initiative, group in groups.items():
        if len(group) < 2:
            continue
        rolls = {entry["id"]: _safe_int(roll_dice("1d6").get("total"), 1) for entry in group}
        tie_rolls.update(rolls)
        tiebreak.append({"initiative": initiative, "group": sorted(rolls), "rolls": rolls})

    # 追加の出目も同じなら、キャラID順とキャラ内のスロット生成順で並べる。
    timeline.sort(key=lambda entry: (-entry["speed"], -tie_rolls.get(entry["id"], 0), str(entry["char_id"])))
    return tiebreak


def build_speed_log(timeline, characters):
    names = {char["id"]: char.get("name", char["id"]) for char in characters if char.get("id")}
    lines = ["行動順が決まりました:<br>"]
    for index, entry in enumerate(timeline, 1):
        name = escape(str(names.get(entry["char_id"], entry["char_id"])))
        modifier = entry["speed_modifier"]
        adjustment = f"{modifier:+d}" if modifier else ""
        breakdown = f"{entry['speed_min']}〜{entry['speed_max']}({entry['speed_roll']}){adjustment} = {entry['speed']}"
        lines.append(f"{index}. {name} ({breakdown})<br>")
    return "".join(lines)
