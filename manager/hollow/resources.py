"""Definition and save-time checks for directly edited Hollow resources."""

from copy import deepcopy
from math import isfinite
import re

from manager.exploration_roll import EXPLORATION_SKILLS
from manager.catalog.kinds import get_kind, inspect_buff_effect, inspect_fields, inspect_marks

HOLLOW_IDS = {
    "tier": ("HT", 2), "hollow_map": ("HM", 2), "fixed_floor": ("HF", 2), "relic": ("HR", 2),
    "hollow_event": ("HE", 2), "treasure_chest": ("HC", 2), "drop_table": ("HD", 2),
    "hollow_buff": ("HBu", 2), "hollow_item": ("HI", 2),
    "hollow_load_stage": ("HL", 2), "hollow_recipe": ("HX", 2),
}
REWARD_KINDS = {"hollow_buff": "buff", "hollow_item": "item"}
GRADES = ("鉄級", "銅級", "銀級", "金級", "特異級")
EVENT_TYPES = ("normal", "elite", "chest", "miasma", "merchant")
DRAW_CATEGORIES = ("出血", "破裂", "亀裂", "戦慄", "荊棘", "蓄力", "凝魔", "斬撃", "打撃", "貫通", "汎用")
RELIC_CATEGORIES = (*DRAW_CATEGORIES, "出身強化")
NORMAL_ACQUISITION = "normal"
EVENT_ONLY = "event_only"

EVENT_TABLES = {"miasma": ("events", "event_id", "hollow_event"),
                "chest": ("chests", "chest_id", "treasure_chest")}
ENCOUNTER_TYPES = ("normal", "elite")
TARGET_PREFIXES = {
    "buff": (("buff", "Bu"), ("hollow_buff", "HBu")),
    "item": (("item", "I"), ("hollow_item", "HI")),
    "relic": (("relic", "HR"),),
}


def allows_relic_reference(source_kind, path, relic):
    return not (relic.get("acquisition") == EVENT_ONLY and (
        source_kind == "drop_table" or (source_kind == "hollow_recipe" and path == "result_id")
    ))


def reward_kind(kind, entry_id):
    if isinstance(entry_id, str):
        for target, prefix in TARGET_PREFIXES[kind]:
            if re.fullmatch(rf"{prefix}-\d{{2,}}", entry_id):
                return target
    return None


def inspect_grade(unit, errors):
    if unit.get("domain") == "hollow" and unit.get("allow_enemy", True):
        tags = [tag for tag in unit.get("tags", []) if isinstance(tag, str) and tag.startswith("等級:")]
        if len(tags) != 1 or tags[0][3:] not in GRADES:
            errors["tags"] = "敵ユニットには等級タグ（等級:鉄級〜等級:特異級）を1つ指定してください"


def _text(value):
    return isinstance(value, str) and bool(value.strip())


def _integer(value, minimum=0):
    return type(value) is int and value >= minimum


def _positive_integer(value):
    return _integer(value, 1)


def _floor(value):
    return _integer(value, 1) and value <= 50


def _tier_number(value):
    return _integer(value, 1) and value <= 5


def tier_number_error(payload, resources, entry_id, *, deprecated=False):
    number = payload.get("tier")
    if not _tier_number(number):
        return "区切りの番号は1〜5の整数を指定してください"
    if not deprecated and any(
        kind == "tier" and key != entry_id and not row["deprecated"] and row["payload"].get("tier") == number
        for (kind, key), row in resources.items()
    ):
        return f"T{number} は登録済みです"
    return None


UNIQUE_FIELDS = {"tier": "tier", "hollow_load_stage": "threshold", "hollow_recipe": "material_ids"}


def uniqueness_errors(kind, payload, resources, entry_id, *, deprecated=False):
    if kind == "tier":
        error = tier_number_error(payload, resources, entry_id, deprecated=deprecated)
        return {"tier": error} if error else {}
    field = UNIQUE_FIELDS.get(kind)
    if field and (kind == "hollow_recipe" or not deprecated) and any(
        other == kind and key != entry_id and (kind == "hollow_recipe" or not row["deprecated"])
        and row["payload"].get(field) == payload[field]
        for (other, key), row in resources.items()
    ):
        return {field: "同じ値の資源が登録済みです"}
    return {}


def default_name(kind, payload):
    if kind == "hollow_load_stage":
        return f"魔力負荷 {payload.get('threshold', '')}"
    if kind == "hollow_recipe":
        return "特別な組み合わせ"
    return None


def _multiplier(value):
    return (type(value) is int and value > 0) or (type(value) is float and isfinite(value) and value > 0)


def _object(value, fields, required, path, errors):
    if not isinstance(value, dict):
        errors[path or "payload"] = "オブジェクトが必要です"
        return False
    prefix = path + "." if path else ""
    for key in value.keys() - fields.keys():
        errors[prefix + key] = "未定義の項目です"
    for key in required:
        if key not in value:
            errors[prefix + key] = "必須の項目です"
    for key, check in fields.items():
        if key in value and not check(value[key]):
            errors[prefix + key] = "値の型または範囲が不正です"
    return True


def _array(value, path, errors, *, maximum=None):
    if not isinstance(value, list) or (maximum is not None and len(value) > maximum):
        errors[path] = "配列が必要です" if maximum is None else f"{maximum}件以下の配列が必要です"
        return ()
    return enumerate(value)


def _inspect_tier(data, _errors):
    for field in ("boss_exp", "boss_radiance"):
        if data[field] is None:
            data[field] = data["tier"]


def _inspect_map(data, errors):
    _object(data["category_weights"], dict.fromkeys(DRAW_CATEGORIES, _integer), (), "category_weights", errors)
    _object(data["event_weights"], dict.fromkeys(EVENT_TYPES, _integer), (), "event_weights", errors)
    for kind, (field, id_field, _) in EVENT_TABLES.items():
        rows = data[field]
        for index, row in _array(rows, field, errors):
            _object(row, {id_field: _text, "weight": _integer}, (id_field, "weight"),
                    f"{field}[{index}]", errors)
        if not errors and data["event_weights"].get(kind, 0) > 0 and not any(row["weight"] > 0 for row in rows):
            errors[field] = "正の重みの行を1件以上指定してください"
    encounters = data["encounters"]
    if _object(encounters, dict.fromkeys(ENCOUNTER_TYPES, lambda value: isinstance(value, list)),
               (), "encounters", errors):
        for kind in ENCOUNTER_TYPES:
            path = f"encounters.{kind}"
            for index, row in _array(encounters.get(kind, []), path, errors):
                _object(row, {"formation_id": _text, "weight": _integer},
                        ("formation_id", "weight"), f"{path}[{index}]", errors)


def _condition(value):
    return isinstance(value, str) and (value in ("hp_lowest", "bled_last_round")
                                      or (value.startswith("has_tag:") and bool(value[8:].strip())))


def nth_positions(value):
    return value if isinstance(value, list) else [value]


def _valid_positions(value):
    positions = nth_positions(value)
    return (bool(positions) and all(_integer(n, 1) and n <= 6 for n in positions)
            and len(set(positions)) == len(positions))


def _inspect_relic(data, errors):
    if not data["buff_id"] and "exploration_effect" not in data:
        errors["buff_id"] = "効果のバフか探索効果を指定してください"
    if "exploration_effect" in data:
        field = "floor_hp_recovery_multiplier"
        _object(data["exploration_effect"], {field: lambda value: _integer(value, 2)}, (field,),
                "exploration_effect", errors)
    target = data["target"]
    fields = {"type": lambda value: value in ("all", "condition", "nth", "field_allies")}
    mode = target.get("type") if isinstance(target, dict) else None
    if mode == "condition":
        fields["condition"] = _condition
    elif mode == "nth":
        fields["n"] = _valid_positions
    if _object(target, fields, tuple(fields), "target", errors) and mode == "nth":
        positions = target.get("n")
        if isinstance(positions, list) and _valid_positions(positions):
            target["n"] = sorted(positions)


def _inspect_recipe(data, errors):
    ids = data["material_ids"]
    if not 2 <= len(ids) <= 4 or not all(_text(key) for key in ids) or len(set(ids)) != len(ids):
        errors["material_ids"] = "異なる淵遺物IDを2〜4個指定してください"
    else:
        data["material_ids"] = sorted(ids)


def _inspect_event(data, errors):
    fields = {"label": _text, "difficulty": _integer, "skill": lambda value: value in EXPLORATION_SKILLS,
              "effect": lambda value: isinstance(value, dict), "failure_effect": lambda value: isinstance(value, dict),
              "cost_shards": _positive_integer,
              **dict.fromkeys(("target", "failure_target"), lambda value: value in ("selected", "all"))}
    for index, row in _array(data["choices"], "choices", errors, maximum=4):
        path = f"choices[{index}]"
        if not _object(row, fields, ("label",), path, errors):
            continue
        if "difficulty" in row and "skill" not in row:
            errors[f"{path}.skill"] = "判定の技能を指定してください"
        if "difficulty" not in row and ("skill" in row or "failure_effect" in row):
            errors[f"{path}.difficulty"] = "判定の難易度を指定してください"
        for field, target in (("effect", "target"), ("failure_effect", "failure_target")):
            effect = row.get(field, {})
            kind = effect.get("kind") if isinstance(effect, dict) else None
            is_buff = kind == "buff"
            if field in row:
                _inspect_choice_effect(effect, kind, f"{path}.{field}", errors)
            if is_buff != (target in row):
                errors[f"{path}.{target}"] = "バフの効果にだけ対象を指定してください"


def _inspect_choice_effect(effect, kind, path, errors):
    if not isinstance(kind, str):
        errors[f"{path}.kind"] = "効果の種類を指定してください"
        return
    fields = {"kind": lambda value: value == kind}
    if kind in ("damage", "party_damage", "shards"):
        fields["value"] = _positive_integer
    elif kind == "random_relic":
        fields["rank"] = _tier_number
    elif kind == "party_recovery":
        percents = ("hp_percent", "mp_percent")
        fields.update(dict.fromkeys(percents, lambda value: _positive_integer(value) and value <= 100))
        if not any(key in effect for key in percents):
            errors[path] = "HPかMPの回復率を指定してください"
        _object(effect, fields, ("kind",), path, errors)
        return
    elif kind in TARGET_PREFIXES:
        fields["id"] = _text
        if kind == "buff":
            fields["battles"] = _positive_integer
    else:
        errors[f"{path}.kind"] = "未定義の効果の種類です"
        return
    _object(effect, fields, tuple(fields), path, errors)


def _inspect_drop_table(data, errors):
    for index, row in _array(data["rows"], "rows", errors):
        fields = {"kind": lambda value: value in ("item", "relic", "shards"), "weight": _integer}
        if isinstance(row, dict) and row.get("kind") == "shards":
            fields["value"] = _positive_integer
        else:
            fields["id"] = _text
        _object(row, fields, tuple(fields), f"rows[{index}]", errors)


SCHEMAS = {
    "tier": (
        {"tier": _tier_number, "description": lambda value: isinstance(value, str),
         "hp_multiplier": _multiplier, "attack_multiplier": _multiplier,
         "boss_exp": _integer, "boss_radiance": _integer},
        {"description": "", "hp_multiplier": 1, "attack_multiplier": 1,
         "boss_exp": None, "boss_radiance": None}, _inspect_tier,
    ),
    "hollow_map": (
        {"tier": _tier_number, "description": lambda value: isinstance(value, str),
         "image": lambda value: isinstance(value, str),
         **dict.fromkeys(("event_weights", "encounters", "category_weights"), lambda value: isinstance(value, dict)),
         "events": lambda value: isinstance(value, list), "chests": lambda value: isinstance(value, list),
         "boss_formation_id": _text, "boss_stage_id": _text},
        {"description": "", "image": "", "event_weights": {}, "encounters": {}, "category_weights": {},
         "events": [], "chests": []}, _inspect_map,
    ),
    "fixed_floor": (
        {"floor": _floor, "type": lambda value: value in ("town", "camp"),
         "text": lambda value: isinstance(value, str)},
        {"text": ""}, None,
    ),
    "relic": (
        {"category": lambda value: value in RELIC_CATEGORIES, "rank": _tier_number,
         "acquisition": lambda value: value in (NORMAL_ACQUISITION, EVENT_ONLY),
         "buff_id": lambda value: value == "" or _text(value),
         "exploration_effect": lambda value: isinstance(value, dict),
         "cost_buff_id": lambda value: isinstance(value, str),
         **dict.fromkeys(("flavor", "image"), lambda value: isinstance(value, str)),
         "target": lambda value: isinstance(value, dict)},
        {"flavor": "", "image": "", "cost_buff_id": "", "buff_id": "", "target": {"type": "all"},
         "acquisition": NORMAL_ACQUISITION}, _inspect_relic,
    ),
    "hollow_load_stage": ({"threshold": _integer, "buff_id": _text}, {}, None),
    "hollow_recipe": ({"material_ids": lambda value: isinstance(value, list), "result_id": _text},
                      {}, _inspect_recipe),
    "hollow_event": (
        {"text": lambda value: isinstance(value, str),
         "choices": lambda value: isinstance(value, list)},
        {"text": "", "choices": []}, _inspect_event,
    ),
    "treasure_chest": (
        {"text": lambda value: isinstance(value, str), "drop_table_id": _text},
        {"text": ""}, None,
    ),
    "drop_table": ({"rows": lambda value: isinstance(value, list)}, {}, _inspect_drop_table),
}


def inspect_payload(kind, payload, entry_id, errors, warnings):
    # The unit repository passes a copy, so normalization never mutates the caller.
    if payload.setdefault("domain", "hollow") != "hollow":
        errors["domain"] = "ホロウ専用の資源には hollow を指定してください"
    data = {key: value for key, value in payload.items() if key != "domain"}
    if kind in REWARD_KINDS:
        base = REWARD_KINDS[kind]
        definition = get_kind(base)

        def add(field, message, level="error"):
            (errors if level == "error" else warnings)[field] = message

        invalid = inspect_fields(definition, data, add)
        inspect_marks(data, invalid, add)
        if base == "buff":
            inspect_buff_effect(data, entry_id, "approve", add)
            category = data.get("category")
            if isinstance(category, str) and category and category not in definition["categories"]:
                errors["category"] = "未定義の分類です"
        elif isinstance(data.get("effect"), dict) and data["effect"].get("type") == "buff":
            if not _text(data["effect"].get("buff_id")):
                errors["effect.buff_id"] = "バフIDを指定してください"
        payload.update(deepcopy(definition["defaults"]) | data)
        return

    fields, defaults, inspect = SCHEMAS[kind]
    required = fields.keys() - defaults.keys() - ({"exploration_effect"} if kind == "relic" else set())
    _object(data, {"name": _text, **fields}, required, "", errors)
    if not errors:
        payload.update(deepcopy(defaults) | data)
        if inspect:
            inspect(payload, errors)


def links(kind, payload):
    if kind == "hollow_map":
        for field, id_field, target in EVENT_TABLES.values():
            for index, row in enumerate(payload.get(field, [])):
                if key := row.get(id_field):
                    yield target, key, f"{field}[{index}].{id_field}"
        for encounter, rows in payload.get("encounters", {}).items():
            for index, row in enumerate(rows):
                yield "formation", row["formation_id"], f"encounters.{encounter}[{index}].formation_id"
        for target in ("formation", "stage"):
            field = "boss_" + target + "_id"
            if payload.get(field):
                yield target, payload[field], field
    elif kind == "relic":
        for field in ("buff_id", "cost_buff_id"):
            if key := payload.get(field):
                yield reward_kind("buff", key), key, field
    elif kind == "hollow_load_stage":
        key = payload["buff_id"]
        yield reward_kind("buff", key), key, "buff_id"
    elif kind == "hollow_recipe":
        for index, key in enumerate(payload["material_ids"]):
            yield "relic", key, f"material_ids[{index}]"
        yield "relic", payload["result_id"], "result_id"
    elif kind == "hollow_event":
        for index, choice in enumerate(payload.get("choices", [])):
            for field in ("effect", "failure_effect"):
                if field in choice and choice[field]["kind"] in TARGET_PREFIXES:
                    effect = choice[field]
                    yield reward_kind(effect["kind"], effect["id"]), effect["id"], f"choices[{index}].{field}.id"
    elif kind == "treasure_chest":
        yield "drop_table", payload["drop_table_id"], "drop_table_id"
    elif kind == "drop_table":
        for index, row in enumerate(payload["rows"]):
            if row["kind"] != "shards":
                yield reward_kind(row["kind"], row["id"]), row["id"], f"rows[{index}].id"
    elif kind == "hollow_item":
        effect = payload.get("effect", {})
        if effect.get("type") == "buff":
            key = effect["buff_id"]
            yield reward_kind("buff", key), key, "effect.buff_id"
