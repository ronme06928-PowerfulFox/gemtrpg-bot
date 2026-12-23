import copy
import json
import re

from manager.json_rule_audit import append_audit, append_audit_verbose

SCHEMA_SKILL_RULE_V2 = "skill_json_rule_v2"
LEGACY_SCHEMA_ALIASES = {"gdb.rule.v2"}
PHASE3_STRICT_DEFAULT = True
PHASE3_REQUIRE_SCHEMA = True
PHASE3_REQUIRE_BUFF_ID_FOR_APPLY = True
PHASE3_REQUIRE_BUFF_ID_FOR_REMOVE = True

# 管理フォームと検査が使う共通の選択肢。戦闘で使う既存の値をここに集約する。
EFFECT_TIMINGS = ("PRE_MATCH", "BEFORE_POWER_ROLL", "WIN", "CURB_SUCCESS", "LOSE", "HIT", "HIT_UNBROKEN", "UNOPPOSED",
    "AFTER_DAMAGE_APPLY", "RESOLVE_START", "RESOLVE_STEP_END", "RESOLVE_END", "END_MATCH",
    "END_ROUND", "IMMEDIATE", "BATTLE_START")
HIT_TIMINGS = ("HIT", "HIT_UNBROKEN")  # 打ごとに動き、打の指定と回数制限を付けられるスキルのタイミング
EFFECT_TARGETS = ("", "self", "target", "ALL_ENEMIES", "ALL_ALLIES", "ALL_OTHER_ALLIES",
    "ALL", "FILTERED_CHARACTERS", "KILLER", "KILLER_TEAM", "NEXT_ALLY", "PARTY_HP_LOWEST")
BUFF_SKILL_TIMINGS = frozenset(("PRE_MATCH", "HIT", "WIN", "LOSE", "UNOPPOSED", "END_MATCH"))
BUFF_EFFECT_TIMINGS = BUFF_SKILL_TIMINGS | {"START_ROUND", "END_ROUND", "BATTLE_START", "ON_KILL", "RESOLVE_START", "ON_DAMAGE",
                                             "HIT_CONFIRMED"}
BUFF_LIMIT_TIMINGS = ("HIT", "HIT_CONFIRMED", "ON_DAMAGE")  # 「1回のスキル使用でN回まで」を数えられるバフのタイミング
POWER_DESTINATIONS = ("base", "dice", "match")
EFFECT_POWER_DESTINATIONS = {
    "CONSUME_BUFF_COUNT_FOR_POWER": ("base", "match"),
    "APPLY_BUFF_FROM_CHARACTER_COUNT": ("base", "match", "stack"),
}
BUFF_TIMING_LABELS = {
    "PRE_MATCH": "使用時", "HIT": "的中時", "WIN": "マッチ勝利時", "LOSE": "マッチ敗北時",
    "UNOPPOSED": "一方攻撃時", "END_MATCH": "マッチ終了時", "START_ROUND": "ラウンド開始時",
    "END_ROUND": "ラウンド終了時", "BATTLE_START": "戦闘突入時", "ON_KILL": "相手を戦闘不能にしたとき",
    "RESOLVE_START": "戦闘開始時", "ON_DAMAGE": "被弾時", "HIT_CONFIRMED": "的中確定時",
}

SKILL_RULE_SOURCE_KEYS = [
    "rule_data",
    "rule_data_json",
    "rule_json",
    "rule",
    "ruleData",
    "special_rule",
    "特記定義",
]

STATE_STACK_SUM_PARAM_KEYS = {
    "状態異常スタック合計",
    "状態異常スタック合算",
    "状態異常スタック総数",
    "status_stack_sum",
    "status_stack_total",
    "debuff_stack_sum",
}

_STATE_STACK_SUM_PARAM_KEYSET_LOWER = {k.lower() for k in STATE_STACK_SUM_PARAM_KEYS}
_STATE_STACK_SUM_PARAM_KEYSET_LOWER.update({
    "状態異常スタック合計".lower(),
    "状態異常スタック合算".lower(),
    "状態異常スタック総数".lower(),
})


class JsonRuleV2Error(ValueError):
    def __init__(self, message, *, path=""):
        self.path = str(path or "")
        super().__init__(f"{self.path}: {message}" if self.path else str(message))


def _coerce_int(value, default=0):
    try:
        return int(value)
    except Exception:
        return default


def _safe_json_object_loads(raw, *, path=""):
    try:
        parsed = json.loads(str(raw))
    except Exception as exc:
        raise JsonRuleV2Error(f"invalid JSON object ({exc})", path=path) from exc
    if not isinstance(parsed, dict):
        raise JsonRuleV2Error("JSON root must be object", path=path)
    return parsed


def _resolve_buff_name_by_id(buff_id, buff_resolver=None):
    from manager.buffs.catalog import get_buff_by_id

    data = (buff_resolver or get_buff_by_id)(str(buff_id or "").strip())
    if not isinstance(data, dict):
        return ""
    return str(data.get("name", "") or "").strip()


def parse_status_stack_sum_param(param_value):
    raw = str(param_value or "").strip()
    if not raw:
        return None

    m = re.match(r"^(.+?)\s*[:：・]\s*(.*)$", raw)
    if not m:
        if raw.lower() in _STATE_STACK_SUM_PARAM_KEYSET_LOWER:
            return {"is_stack_sum": True, "names": [], "error": "state names are required"}
        return None

    key = str(m.group(1) or "").strip().lower()
    if key not in _STATE_STACK_SUM_PARAM_KEYSET_LOWER:
        return None

    names_raw = str(m.group(2) or "").strip()
    if not names_raw:
        return {"is_stack_sum": True, "names": [], "error": "state names are required"}

    names = []
    for token in re.split(r"[,，、\s/・|]+", names_raw):
        name = str(token or "").strip()
        if not name:
            continue
        if name not in names:
            names.append(name)
    if not names:
        return {"is_stack_sum": True, "names": [], "error": "state names are required"}

    return {"is_stack_sum": True, "names": names, "error": ""}


def _validate_condition_param_notation(param_value, *, path):
    parsed = parse_status_stack_sum_param(param_value)
    if parsed is None:
        return
    if parsed.get("error"):
        raise JsonRuleV2Error(
            "status stack sum param must enumerate state names (e.g. 状態異常スタック合計:出血,破裂,亀裂)",
            path=path,
        )


def _validate_condition_row(condition_obj, *, path):
    if condition_obj is None:
        return
    if not isinstance(condition_obj, dict):
        raise JsonRuleV2Error("condition must be object", path=path)
    _validate_condition_param_notation(condition_obj.get("param"), path=f"{path}.param")


def _check_power_destination(value, choices, *, path):
    if value not in (None, *choices):
        raise JsonRuleV2Error(f"apply_to must be one of {', '.join(choices)}", path=f"{path}.apply_to")


def _normalize_cost_entries(rows, *, path=""):
    if rows is None:
        return []
    if isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list):
        raise JsonRuleV2Error("cost must be list", path=path)
    out = []
    for idx, row in enumerate(rows):
        row_path = f"{path}[{idx}]"
        if not isinstance(row, dict):
            raise JsonRuleV2Error("cost entry must be object", path=row_path)
        c_type = str(row.get("type", "") or "").strip()
        c_value = _coerce_int(row.get("value", 0), 0)
        if not c_type or c_value <= 0:
            continue
        out.append({"type": c_type, "value": c_value})
    return out


def _normalize_effect_rows(
    effects,
    *,
    path="effects",
    require_buff_id_for_apply=False,
    require_buff_id_for_remove=False,
    buff_resolver=None,
    in_buff=False,
):
    if effects is None:
        return []
    if isinstance(effects, dict):
        effects = [effects]
    if not isinstance(effects, list):
        raise JsonRuleV2Error("effects must be list", path=path)

    out = []
    for idx, effect in enumerate(effects):
        e_path = f"{path}[{idx}]"
        if not isinstance(effect, dict):
            raise JsonRuleV2Error("effect entry must be object", path=e_path)
        row = copy.deepcopy(effect)
        effect_type = str(row.get("type", "") or "").strip().upper()
        if not effect_type:
            raise JsonRuleV2Error("effect.type is required", path=f"{e_path}.type")
        row["type"] = effect_type
        _validate_condition_row(row.get("condition"), path=f"{e_path}.condition")
        if "min_hp" in row and (type(row["min_hp"]) is not int or row["min_hp"] < 0):
            raise JsonRuleV2Error("min_hp must be a non-negative integer", path=f"{e_path}.min_hp")

        for key in ("die", "limit"):
            if key not in row and effect_type != "REUSE_DIE":
                continue
            if type(row.get(key)) is not int or row[key] < 1:
                raise JsonRuleV2Error(f"{key} must be a positive integer", path=f"{e_path}.{key}")
            if row.get("timing") not in (BUFF_LIMIT_TIMINGS if in_buff else HIT_TIMINGS) or (in_buff and key == "die"):
                raise JsonRuleV2Error(f"{key} is not available here", path=f"{e_path}.{key}")

        choices = EFFECT_POWER_DESTINATIONS.get(effect_type)
        if choices:
            _check_power_destination(row.get("apply_to"), choices, path=e_path)
        if isinstance(row.get("data"), dict):
            _check_power_destination(row["data"].get("apply_to"), ("base", "match"), path=f"{e_path}.data")

        if effect_type == "REVEAL_PASSIVE":
            passive_id = row.get("passive_id")
            if not isinstance(passive_id, str) or not re.fullmatch(r"Pa-\d{2,}", passive_id):
                raise JsonRuleV2Error("REVEAL_PASSIVE requires a passive ID", path=f"{e_path}.passive_id")

        if effect_type in {"APPLY_BUFF", "REMOVE_BUFF", "APPLY_BUFF_PER_N"}:
            buff_id = str(row.get("buff_id", "") or "").strip()
            buff_name = str(row.get("buff_name", "") or "").strip()
            if not buff_id and not buff_name:
                raise JsonRuleV2Error(
                    "APPLY/REMOVE/APPLY_BUFF_PER_N needs buff_id or buff_name",
                    path=e_path,
                )
            if effect_type in {"APPLY_BUFF", "APPLY_BUFF_PER_N"} and require_buff_id_for_apply and not buff_id:
                raise JsonRuleV2Error(
                    f"{effect_type} requires buff_id in skill_json_rule_v2",
                    path=e_path,
                )
            if effect_type == "REMOVE_BUFF" and require_buff_id_for_remove and not buff_id:
                raise JsonRuleV2Error(
                    "REMOVE_BUFF requires buff_id in skill_json_rule_v2",
                    path=e_path,
                )
            resolved = _resolve_buff_name_by_id(buff_id, buff_resolver) if buff_id else ""
            if buff_id and not resolved:
                raise JsonRuleV2Error(
                    f"cannot resolve buff_name from buff_id '{buff_id}'",
                    path=e_path,
                )
            if buff_id and buff_name and resolved and str(buff_name) != str(resolved):
                raise JsonRuleV2Error(
                    f"buff_name '{buff_name}' does not match buff_id '{buff_id}' ({resolved})",
                    path=e_path,
                )
            if buff_id and not buff_name:
                buff_name = resolved
            if buff_id:
                row["buff_id"] = buff_id
            row["buff_name"] = buff_name

        if effect_type == "SCHEDULE_EFFECT":
            nested_effect = row.get("effect")
            if not isinstance(nested_effect, dict):
                raise JsonRuleV2Error(
                    "SCHEDULE_EFFECT requires effect object",
                    path=f"{e_path}.effect",
                )
            nested_type = str(nested_effect.get("type", "") or "").strip().upper()
            if not nested_type:
                raise JsonRuleV2Error(
                    "scheduled effect.type is required",
                    path=f"{e_path}.effect.type",
                )
            nested_effect["type"] = nested_type
            if nested_type == "APPLY_BUFF":
                row["effect"] = _normalize_effect_rows([nested_effect], path=f"{e_path}.effect",
                                                       buff_resolver=buff_resolver)[0]
            round_offset = _coerce_int(row.get("round_offset", 1), 0)
            repeat_count = _coerce_int(row.get("repeat_count", 1), 0)
            if round_offset <= 0:
                raise JsonRuleV2Error(
                    "SCHEDULE_EFFECT round_offset must be positive",
                    path=f"{e_path}.round_offset",
                )
            if repeat_count <= 0:
                raise JsonRuleV2Error(
                    "SCHEDULE_EFFECT repeat_count must be positive",
                    path=f"{e_path}.repeat_count",
                )
            row["round_offset"] = round_offset
            row["repeat_count"] = repeat_count

        if effect_type == "APPLY_BUFF_FROM_CHARACTER_COUNT":
            buff_id = str(row.get("buff_id", "") or "").strip()
            buff_name = str(row.get("buff_name", "") or "").strip()
            if not buff_id and not buff_name:
                raise JsonRuleV2Error(
                    "APPLY_BUFF_FROM_CHARACTER_COUNT needs buff_id or buff_name",
                    path=e_path,
                )
            if not isinstance(row.get("character_filter"), dict):
                raise JsonRuleV2Error(
                    "APPLY_BUFF_FROM_CHARACTER_COUNT requires character_filter object",
                    path=f"{e_path}.character_filter",
                )
            value_per_character = _coerce_int(row.get("value_per_character", 1), 0)
            if value_per_character == 0:
                raise JsonRuleV2Error(
                    "value_per_character must be a non-zero integer",
                    path=f"{e_path}.value_per_character",
                )
            row["value_per_character"] = value_per_character

        if row.get("target") == "FILTERED_CHARACTERS" and not isinstance(
            row.get("character_filter"),
            dict,
        ):
            raise JsonRuleV2Error(
                "FILTERED_CHARACTERS requires character_filter object",
                path=f"{e_path}.character_filter",
            )

        out.append(row)
    return out


def normalize_timed_buff_effects(effects):
    from manager.battle.effect_handlers import EFFECT_SCHEMAS

    path = "effect.effects"
    if not isinstance(effects, list):
        raise JsonRuleV2Error("effects must be list", path=path)
    rows = _normalize_effect_rows(effects, path=path, in_buff=True)
    for index, row in enumerate(rows):
        row_path = f"{path}[{index}]"
        timing = row.get("timing")
        if not isinstance(timing, str) or timing not in BUFF_EFFECT_TIMINGS:
            raise JsonRuleV2Error("unsupported buff timing", path=f"{row_path}.timing")
        schema = EFFECT_SCHEMAS.get(row["type"])
        if schema is None:
            raise JsonRuleV2Error("unsupported effect type", path=f"{row_path}.type")
        if row.get("target", "") not in EFFECT_TARGETS:
            raise JsonRuleV2Error("unsupported effect target", path=f"{row_path}.target")
        for field, spec in schema["fields"].items():
            value = row.get(field, row.get("name") if field == "state_name" else None)
            if spec.get("required") and (value is None or value == ""):
                raise JsonRuleV2Error("effect field is required", path=f"{row_path}.{field}")
            field_type = spec.get("type", "")
            types = {"int": (int,), "number": (int, float), "bool": (bool,), "string": (str,)}
            expected = (str,) if field_type.endswith("_ref") else types.get(field_type)
            if value is not None and expected and type(value) not in expected:
                raise JsonRuleV2Error(f"invalid {field_type} effect field", path=f"{row_path}.{field}")
        if isinstance(row.get("character_filter"), dict):
            _validate_condition_row(row["character_filter"].get("condition"), path=f"{row_path}.character_filter.condition")
        if "if_any_character" in row:
            filters = row["if_any_character"]
            if not isinstance(filters, dict):
                raise JsonRuleV2Error("if_any_character must be object", path=f"{row_path}.if_any_character")
            _validate_condition_row(filters.get("condition"), path=f"{row_path}.if_any_character.condition")
        if "chance" in row and (type(row["chance"]) not in (int, float) or not 0 <= row["chance"] <= 1):
            raise JsonRuleV2Error("chance must be a number from 0 to 1", path=f"{row_path}.chance")
        for field in ("once_per_round", "once_per_party"):
            if field in row and type(row[field]) is not bool:
                raise JsonRuleV2Error(f"{field} must be boolean", path=f"{row_path}.{field}")
    return rows


def normalize_skill_rule_object(rule_obj, *, source_path="rule_data", strict=PHASE3_STRICT_DEFAULT, buff_resolver=None):
    if rule_obj is None:
        rule_obj = {}
    if not isinstance(rule_obj, dict):
        raise JsonRuleV2Error("rule object must be dict", path=source_path)

    out = copy.deepcopy(rule_obj)
    raw_schema = str(out.get("schema", "") or "").strip()
    explicit_v2 = raw_schema == SCHEMA_SKILL_RULE_V2
    schema = raw_schema
    if not schema:
        if strict and PHASE3_REQUIRE_SCHEMA:
            raise JsonRuleV2Error(
                "schema is required in strict mode",
                path=f"{source_path}.schema",
            )
        out["schema"] = SCHEMA_SKILL_RULE_V2
    elif schema in LEGACY_SCHEMA_ALIASES:
        if strict:
            raise JsonRuleV2Error(
                f"legacy schema alias '{schema}' is not accepted in strict mode",
                path=f"{source_path}.schema",
            )
        out["schema"] = SCHEMA_SKILL_RULE_V2
    elif schema != SCHEMA_SKILL_RULE_V2 and strict:
        raise JsonRuleV2Error(
            f"unsupported schema '{schema}' in strict mode",
            path=f"{source_path}.schema",
        )

    # normalize common containers
    out["effects"] = _normalize_effect_rows(
        out.get("effects", []),
        path=f"{source_path}.effects",
        require_buff_id_for_apply=(explicit_v2 and PHASE3_REQUIRE_BUFF_ID_FOR_APPLY),
        require_buff_id_for_remove=(explicit_v2 and PHASE3_REQUIRE_BUFF_ID_FOR_REMOVE),
        buff_resolver=buff_resolver,
    )
    power_bonus_rows = out.get("power_bonus", [])
    if isinstance(power_bonus_rows, dict):
        power_bonus_rows = [power_bonus_rows]
    if power_bonus_rows is None:
        power_bonus_rows = []
    if not isinstance(power_bonus_rows, list):
        raise JsonRuleV2Error("power_bonus must be list", path=f"{source_path}.power_bonus")
    for idx, row in enumerate(power_bonus_rows):
        pb_path = f"{source_path}.power_bonus[{idx}]"
        if not isinstance(row, dict):
            raise JsonRuleV2Error("power_bonus entry must be object", path=pb_path)
        _validate_condition_row(row.get("condition"), path=f"{pb_path}.condition")
        _validate_condition_param_notation(row.get("param"), path=f"{pb_path}.param")
        _check_power_destination(row.get("apply_to"), POWER_DESTINATIONS, path=pb_path)
    out["power_bonus"] = power_bonus_rows
    out["cost"] = _normalize_cost_entries(out.get("cost", []), path=f"{source_path}.cost")
    if "tags" in out and not isinstance(out.get("tags"), list):
        tags = out.get("tags")
        out["tags"] = [str(tags)] if tags not in [None, ""] else []
    append_audit_verbose(
        "normalize_skill_rule_object_ok",
        source_path=source_path,
        strict=bool(strict),
        schema=out.get("schema"),
        effects_count=len(out.get("effects", []) if isinstance(out.get("effects"), list) else []),
        cost_count=len(out.get("cost", []) if isinstance(out.get("cost"), list) else []),
    )
    return out


def extract_and_normalize_skill_rule_data(
    skill_data,
    *,
    skill_id=None,
    strict=PHASE3_STRICT_DEFAULT,
    buff_resolver=None,
):
    if not isinstance(skill_data, dict):
        return {"schema": SCHEMA_SKILL_RULE_V2, "effects": [], "cost": []}

    source_raw = None
    source_key = None
    for key in SKILL_RULE_SOURCE_KEYS:
        if key not in skill_data:
            continue
        raw = skill_data.get(key)
        if raw in [None, ""]:
            continue
        source_raw = raw
        source_key = key
        break

    if source_raw is None:
        # fallback scan: keep compatibility with legacy sheets embedding JSON in unknown column keys
        for raw in skill_data.values():
            if not isinstance(raw, str):
                continue
            text = raw.strip()
            if not text.startswith("{"):
                continue
            if ('"effects"' not in text) and ('"cost"' not in text) and ('"tags"' not in text):
                continue
            source_raw = raw
            source_key = "embedded_json"
            break

    if source_raw is None:
        row = {"schema": SCHEMA_SKILL_RULE_V2, "effects": [], "cost": []}
        append_audit_verbose(
            "extract_skill_rule_data_empty",
            skill_id=str(skill_id or ""),
            strict=bool(strict),
        )
        return row

    source_path = f"skill[{skill_id or '?'}].{source_key or 'rule_data'}"
    try:
        if isinstance(source_raw, dict):
            obj = copy.deepcopy(source_raw)
            # Phase3 strict: persisted JSON strings must declare schema explicitly.
            # Internal in-memory dict fixtures/rules may omit schema, so we inject v2.
            if strict and PHASE3_REQUIRE_SCHEMA and not str(obj.get("schema", "") or "").strip():
                obj["schema"] = SCHEMA_SKILL_RULE_V2
        elif isinstance(source_raw, str):
            obj = _safe_json_object_loads(source_raw, path=source_path)
        else:
            raise JsonRuleV2Error("rule source must be dict or JSON string", path=source_path)
        out = normalize_skill_rule_object(obj, source_path=source_path, strict=strict, buff_resolver=buff_resolver)
        append_audit_verbose(
            "extract_skill_rule_data_ok",
            skill_id=str(skill_id or ""),
            source_key=str(source_key or ""),
            strict=bool(strict),
            schema=out.get("schema"),
        )
        return out
    except JsonRuleV2Error as exc:
        append_audit(
            "extract_skill_rule_data_error",
            skill_id=str(skill_id or ""),
            source_key=str(source_key or ""),
            strict=bool(strict),
            source_path=source_path,
            error=str(exc),
        )
        raise


def normalize_skill_constraints_rows(raw_rows, *, source_path="skill_constraints"):
    if raw_rows is None:
        return []
    if isinstance(raw_rows, dict):
        raw_rows = [raw_rows]
    if not isinstance(raw_rows, list):
        raise JsonRuleV2Error("skill_constraints must be list", path=source_path)

    out = []
    for idx, row in enumerate(raw_rows):
        row_path = f"{source_path}[{idx}]"
        if not isinstance(row, dict):
            raise JsonRuleV2Error("constraint entry must be object", path=row_path)
        normalized = copy.deepcopy(row)
        rule_id = str(normalized.get("id", "") or "").strip()
        if not rule_id:
            rule_id = f"auto:{source_path}:{idx}"
        normalized["id"] = rule_id

        mode = str(normalized.get("mode", "") or "").strip().lower()
        if mode not in {"block", "add_cost"}:
            raise JsonRuleV2Error("mode must be 'block' or 'add_cost'", path=f"{row_path}.mode")
        normalized["mode"] = mode
        normalized["priority"] = _coerce_int(normalized.get("priority", 100), 100)

        match = normalized.get("match", {})
        if match is None:
            match = {}
        if not isinstance(match, dict):
            raise JsonRuleV2Error("match must be object", path=f"{row_path}.match")
        normalized["match"] = match

        if mode == "add_cost":
            add_cost = _normalize_cost_entries(
                normalized.get("add_cost", []),
                path=f"{row_path}.add_cost",
            )
            normalized["add_cost"] = add_cost
        out.append(normalized)

    ids = [str(row.get("id", "")).strip() for row in out]
    dup = {rid for rid in ids if rid and ids.count(rid) > 1}
    if dup:
        append_audit(
            "normalize_skill_constraints_error",
            source_path=source_path,
            error=f"duplicate constraint id(s): {', '.join(sorted(dup))}",
        )
        raise JsonRuleV2Error(
            f"duplicate constraint id(s): {', '.join(sorted(dup))}",
            path=source_path,
        )
    append_audit_verbose(
        "normalize_skill_constraints_ok",
        source_path=source_path,
        count=len(out),
    )
    return out
