"""スキルの保存形式と既存の配信形式の変換・管理用の検査。"""
from copy import deepcopy
from pathlib import Path
import json
import re

from flask import has_app_context
from manager.battle.power_preview import MAX_DICE
from manager.skill_tag_names import Tag
from manager.cache_paths import SKILLS_CACHE_FILE
from .skill_effect_tags import derive_skill_effect_tags
from .skill_tag_validation import inspect_tag_conditions, walk_objects

_NO_CORRECTION_NOTES = json.loads(
    (Path(__file__).resolve().parents[2] / "data" / "skill_no_correction_notes.json").read_text(encoding="utf-8")
)


def omits_correction(category, notes):
    expected = _NO_CORRECTION_NOTES.get(category) if isinstance(category, str) else None
    if not expected or not isinstance(notes, str):
        return False
    for sentence in re.findall(r"(?:\[\[[^\]\n]+\]\]|[^。\n])+。?", notes):
        plain = re.sub(r"\[\[[^|\]\n]+\|([^\]\n]+)\]\]", r"\1", sentence)
        if plain.strip().removesuffix("。") == expected.removesuffix("。"):
            return True
    return False


def standard_palette(payload, entry_id):
    """威力・補正・名前から決まる、チャットパレットの定型。"""
    category = payload.get("分類")
    correction = {"物理": "+1d{物理補正}", "魔法": "+1d{魔法補正}"}.get(category, "")
    if omits_correction(category, payload.get("特記")):
        correction = ""
    name, base, dice = (payload.get(key, "") for key in ("デフォルト名称", "基礎威力", "ダイス威力"))
    return f"{base}{dice}{correction} 【{entry_id or ''} {name}】"


_DICE_TERM = re.compile(r"\+(?:(\d+)d(?:(\d+)|\{(?:物理補正|魔法補正)\})|\d+)")


def read_dice(text):
    """ダイス威力の面数を左から返す。能力補正と固定の値は数えない。読めなければ None。"""
    if not isinstance(text, str) or _DICE_TERM.sub("", text):
        return None
    terms = [(int(match[1]), int(match[2])) for match in _DICE_TERM.finditer(text) if match[2]]
    if sum(count for count, _ in terms) > MAX_DICE:
        return None
    return [faces for count, faces in terms for _ in range(count)]


def palette_command(palette):
    """チャットパレットから、名前と先頭のコマンドを除いた式を返す。"""
    command = re.sub(r"【.*?】|\[.*?\]", "", palette).strip()
    command = re.sub(r"^/(?:sroll|sr|roll|r)\s*", "", command, flags=re.IGNORECASE)
    return re.sub(r"\s+", "", command.rsplit(":", 1)[-1])


def _inspect_dice(payload, rule, add):
    """技のダイスと、打の指定・強硬・チャットパレットを照らす。"""
    dice = read_dice(payload.get("ダイス威力", ""))
    if dice is None:
        add("ダイス威力", f"「+1d3+2d4」の形で、合わせて{MAX_DICE}個までにしてください。引くダイスは使えません")
        return
    palette = payload.get("チャットパレット", "")
    if palette and read_dice(re.sub(r"^\d+", "", palette_command(palette))) != dice:
        add("チャットパレット", "技のダイスがダイス威力の項目と違います")
    effects = rule.get("effects")
    for index, row in enumerate(effects if isinstance(effects, list) else []):
        die = row.get("die") if isinstance(row, dict) else None
        if type(die) is int and die > len(dice):
            add(f"特記処理.effects[{index}].die", f"{die}番目のダイスがありません（この技は{len(dice)}個）")
    if "hard_dice" in rule:
        hard = rule["hard_dice"]
        if payload.get("分類") not in ("物理", "魔法"):
            add("特記処理.hard_dice", "強硬は攻撃の技だけに指定できます")
        elif (not isinstance(hard, list) or any(type(value) is not int or not 1 <= value <= len(dice) for value in hard)
              or len(set(hard)) != len(hard)):
            add("特記処理.hard_dice", f"強硬のダイスは、1〜{len(dice)}の番号を重複なく並べてください")


PREFIXES = ("Ps", "Pb", "Pp", "Ms", "Mb", "Mp", "D", "B", "C", "E")
TEXT_FIELDS = ("デフォルト名称", "チャットパレット", "分類", "距離", "属性", "取得コスト",
               "基礎威力", "ダイス威力", "コスト", "特記", "発動時効果")
DEFAULTS = {**dict.fromkeys(TEXT_FIELDS, ""), "分類": "補助", "特記処理": {}}


def from_cache(record):
    from .kinds import CatalogValidationError
    payload = {**deepcopy(DEFAULTS), **{key: deepcopy(record[key])
        for key in (*TEXT_FIELDS, "特記処理", "marks") if key in record}}
    raw = payload["特記処理"]
    if isinstance(raw, str):
        try:
            payload["特記処理"] = json.loads(raw) if raw.strip() else {}
        except ValueError as exc:
            raise CatalogValidationError({"特記処理": "JSONの形が違います"}) from exc
    if not isinstance(payload["特記処理"], dict):
        raise CatalogValidationError({"特記処理": "オブジェクトが必要です"})
    return payload


def to_memory(payload, entry_id):
    result = {"スキルID": entry_id, **deepcopy(payload)}
    rule = payload.get("特記処理", {})
    result["特記処理"] = json.dumps(rule, ensure_ascii=False) if rule else ""
    tags = []
    category = payload.get("分類", "")
    if category in (Tag.DEFENSE, Tag.EVADE):
        tags.extend((Tag.GUARD, category))
    elif category in ("物理", "魔法"):
        tags.append(Tag.ATTACK)
    elif category == "補助" and f"[{Tag.INSTANT}]" in payload.get("発動時効果", ""):
        tags.append(Tag.INSTANT)
    rule_tags = rule.get("tags", [])
    if not isinstance(rule_tags, list):
        rule_tags = []
    for tag in [*rule_tags, *derive_skill_effect_tags(rule)]:
        if tag not in tags:
            tags.append(tag)
    result["tags"] = tags
    return result


SKILL_DEFINITION = {
    "id_prefixes": PREFIXES, "id_pattern": r"(?:Ps|Pb|Pp|Ms|Mb|Mp|D|B|C|E)-\d{2,}",
    "fields": {**dict.fromkeys(TEXT_FIELDS, str), "特記処理": dict},
    "required": ("デフォルト名称",), "defaults": DEFAULTS,
    "choices": {"分類": ("物理", "魔法", "補助", "防御", "回避"),
                "距離": ("", "近接", "遠隔", "広域-個別", "広域-合算"), "属性": ("", "打撃", "斬撃", "貫通")},
    "cache_file": SKILLS_CACHE_FILE, "memory_name": "all_skill_data", "id_field": "スキルID",
    "from_cache": from_cache, "to_memory": to_memory,
}


def inspect_skill(payload, entry_id, stage, add):
    from manager.json_rule_v2 import (extract_and_normalize_skill_rule_data, JsonRuleV2Error,
                                      EFFECT_TIMINGS, EFFECT_TARGETS)
    from manager.skill_catalog_warnings import warn_catalog
    from manager.skill_catalog_validation import _lint_embedded_skill_constraints
    from extensions import all_buff_data, all_passive_data
    from models import CatalogEntry, CatalogDraft

    buffs = {key: {"payload": row, "deprecated": row.get("deprecated", False)} for key, row in all_buff_data.items()}
    if has_app_context():
        buffs = {row.entry_id: {"payload": row.payload, "deprecated": row.deprecated}
                 for row in CatalogEntry.query.filter_by(kind="buff").all()}
        buffs.update({row.target_id: {"payload": row.payload, "deprecated": False}
            for row in CatalogDraft.query.filter_by(kind="buff").all() if row.base_revision is None})

    def resolver(buff_id):
        return buffs.get(buff_id, {}).get("payload")

    rule = payload.get("特記処理", {})
    passive_ids = set(all_passive_data)
    rule_objects = list(walk_objects(rule, "特記処理"))
    if has_app_context() and any(str(row.get("type", "")).upper() == "REVEAL_PASSIVE" for _, row in rule_objects):
        passive_ids = {row.entry_id for row in CatalogEntry.query.filter_by(kind="passive", deprecated=False)}
    if "tags" in rule and (not isinstance(rule["tags"], list) or any(not isinstance(tag, str) for tag in rule["tags"])):
        add("特記処理.tags", "文字列の配列が必要です")
    _inspect_dice(payload, rule, add)
    inspect_tag_conditions(rule, "特記処理", add, edited_skill=payload)
    for path, row in rule_objects:
        if str(row.get("type", "")).upper() == "REVEAL_PASSIVE":
            key = row.get("passive_id")
            if not isinstance(key, str) or key not in passive_ids:
                add(f"{path}.passive_id", "公開済みの特殊パッシブを指定してください")
        for key, choices in (("timing", EFFECT_TIMINGS), ("target", EFFECT_TARGETS)):
            if key in row and row[key] not in choices:
                add(f"{path}.{key}", "未定義の選択肢です")
        if "buff_id" in row:
            target = row["buff_id"]
            if not isinstance(target, str) or target not in buffs:
                add(f"{path}.buff_id", f"バフの参照先が存在しません: {target}")
            elif buffs[target]["deprecated"]:
                add(f"{path}.buff_id", f"参照先は廃止されています: {target}", "warning")
        if isinstance(row.get("buff_name"), str):
            name = row["buff_name"]
            if name and not any(item["payload"].get("name") == name for item in buffs.values()):
                add(f"{path}.buff_name", f"未登録のバフ名です: {name}", "warning")
    normalized = None
    if rule:
        try:
            # dict入力の暗黙schema補完を避け、保存されるJSONを厳密に読む。
            normalized = extract_and_normalize_skill_rule_data({"rule_data": json.dumps(rule, ensure_ascii=False)},
                skill_id=entry_id, strict=True, buff_resolver=resolver)
        except JsonRuleV2Error as exc:
            add("特記処理" + exc.path.partition(".rule_data")[2], str(exc))
    if normalized:
        for problem in _lint_embedded_skill_constraints(normalized.get("effects"), skill_id=entry_id, source_path="特記処理"):
            add(problem["path"], problem["error"])
    record = to_memory(payload, entry_id or "")
    expected = standard_palette(payload, entry_id)
    if payload.get("チャットパレット", "") != expected:
        add("チャットパレット", f"定型と異なります（例: {expected}）", "warning")
    for warning in warn_catalog({entry_id or "": record}, buff_resolver=resolver):
        add("特記処理", warning["message"], "warning")
