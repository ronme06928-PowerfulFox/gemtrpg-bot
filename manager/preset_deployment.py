"""プリセットを盤面へ適用する処理。"""

from __future__ import annotations

import copy
import json
import re
from dataclasses import dataclass

from manager.room_access import GM_ROLES
from manager.units.characters import build_character, skill_catalog
from manager.units.runtime import can_read, get_record, record_map, valid_deployment_target, visible_records
from manager.battle.combat_session import mark_combat_arrival
from manager.battle.enemy_behavior import normalize_behavior_profile
from manager.battle.lineup import deploy, is_deployed, set_boss
from manager.encounters import capture_candidate_buffs, record_arrivals
from manager.game_logic import process_battle_start
from manager.json_rule_v2 import JsonRuleV2Error, normalize_skill_constraints_rows
from manager.passives.effects import apply_passive_effect_buffs


MAX_DEPLOYED_CHARACTERS = 100
RECORD_TYPES = ("character", "enemy_formation", "ally_formation", "stage")
SIDES = ("ally", "enemy")
_CHARACTER_NUMBER_SUFFIX_RE = re.compile(r"\s*\[(味方|敵)\s*(\d+)\]\s*$")


class PresetDeploymentError(ValueError):
    def __init__(self, code, message, *, refresh_required=False):
        super().__init__(message)
        self.code = str(code or "deployment_error")
        self.message = str(message or "")
        self.refresh_required = bool(refresh_required)


@dataclass
class DeploymentBuild:
    state: dict
    summary: dict
    logs: list[str]
    buff_encounters: set[str]


def _safe_int(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError, OverflowError):
        return default


def _record_sort_key(record):
    rec = record if isinstance(record, dict) else {}
    meta = rec.get("catalog_meta") or {}
    return (
        meta.get("sort_order", 2147483647),
        str(rec.get("name") or rec.get("id") or "").lower(),
        str(rec.get("id") or ""),
    )


def _collection_sort_key(record):
    rec = record if isinstance(record, dict) else {}
    return (
        _safe_int(rec.get("sort_order"), 2147483647),
        str(rec.get("name") or rec.get("id") or "").lower(),
        str(rec.get("id") or ""),
    )


def _catalog_record(record_type, record):
    rec = record if isinstance(record, dict) else {}
    meta = rec.get("catalog_meta") or {}
    result = {
        "id": str(rec.get("id") or ""),
        "record_type": record_type,
        "name": str(rec.get("name") or rec.get("id") or ""),
        "description": str(rec.get("description") or ""),
        "catalog_meta": meta,
        "shared_via": str(rec.get("shared_via") or rec.get("visibility") or "public"),
    }
    if record_type == "character":
        result.update({
            "allow_ally": bool(rec.get("allow_ally", True)),
            "allow_enemy": bool(rec.get("allow_enemy", True)),
            "tag_ids": [str(value) for value in rec.get("tags", []) if str(value).strip()],
            **{key: rec.get(key) for key in ("image", "hp", "mp", "default_pattern_id")},
            **{key: rec.get(key) or [] for key in ("params", "skills", "passives", "hidden_passives", "patterns")},
        })
    elif record_type in {"enemy_formation", "ally_formation"}:
        members = rec.get("members") if isinstance(rec.get("members"), list) else []
        result.update({
            "member_count": sum(
                max(1, _safe_int(row.get("count"), 1))
                for row in members if isinstance(row, dict) and str(row.get("unit_id") or "").strip()
            ),
            "member_kinds": len([
                row for row in members
                if isinstance(row, dict) and str(row.get("unit_id") or "").strip()
            ]),
        })
    elif record_type == "stage":
        field_profile = rec.get("field_effect_profile")
        if isinstance(field_profile, str):
            try:
                field_profile = normalize_stage_field_effect_profile(field_profile)
            except Exception:
                field_profile = {}
        field_rules = field_profile.get("rules") if isinstance(field_profile, dict) else []
        result.update({
            "enemy_formation_id": str(rec.get("enemy_formation_id") or "") or None,
            "ally_formation_id": str(rec.get("ally_formation_id") or "") or None,
            "required_ally_count": max(0, _safe_int(rec.get("required_ally_count"), 0)),
            "has_background": bool(_stage_background(rec)),
            "background": stage_background_image(rec),
            "field_effect_count": len(field_rules) if isinstance(field_rules, list) else 0,
            "has_stage_avatar": bool(rec.get("stage_avatar")),
            "tags": [str(value) for value in rec.get("tags", []) if str(value).strip()],
        })
    return result


def build_deployment_catalog(
    store,
    *,
    user_id=None,
    is_author=False,
    room_role=None,
    bookmarks=None,
    users=None,
):
    visible = {}
    for record_type in RECORD_TYPES:
        rows = visible_records(record_map(store, record_type), is_author=is_author, room_role=room_role)
        visible[record_type] = {
            record_id: _catalog_record(record_type, record)
            for record_id, record in rows.items()
            if isinstance(record, dict)
        }

    collections = visible_records(record_map(store, "collection"), is_author=is_author, room_role=room_role)
    collection_counts = {}
    section_counts = {}
    for rows in visible.values():
        for record in rows.values():
            meta = record.get("catalog_meta") or {}
            collection_id = str(meta.get("collection_id") or "")
            section_id = str(meta.get("section_id") or "")
            if collection_id:
                collection_counts[collection_id] = collection_counts.get(collection_id, 0) + 1
                if section_id:
                    key = f"{collection_id}:{section_id}"
                    section_counts[key] = section_counts.get(key, 0) + 1

    sorted_ids = {
        record_type: sorted(rows, key=lambda record_id: _record_sort_key(rows[record_id]))
        for record_type, rows in visible.items()
    }
    return {
        "records": visible,
        "sorted_ids": sorted_ids,
        "catalog_collections": collections,
        "sorted_collection_ids": sorted(collections, key=lambda rid: _collection_sort_key(collections[rid])),
        "collection_counts": collection_counts,
        "section_counts": section_counts,
        "bookmarks": copy.deepcopy(bookmarks if isinstance(bookmarks, list) else []),
        "users": copy.deepcopy(users if isinstance(users, list) else []),
        "can_deploy": room_role in GM_ROLES,
        "max_deployed_characters": MAX_DEPLOYED_CHARACTERS,
    }


def normalize_deployment_request(raw):
    src = raw if isinstance(raw, dict) else {}
    stage_src = src.get("stage") if isinstance(src.get("stage"), dict) else None
    stage = None
    if stage_src:
        record_id = str(stage_src.get("record_id") or stage_src.get("id") or "").strip()
        if not record_id:
            raise PresetDeploymentError("invalid_stage", "ステージIDが必要です。")
        apply_src = stage_src.get("apply") if isinstance(stage_src.get("apply"), dict) else {}
        stage = {
            "record_id": record_id,
            "apply": {
                "enemy_formation": bool(apply_src.get("enemy_formation", True)),
                "ally_formation": bool(apply_src.get("ally_formation", False)),
                "background": bool(apply_src.get("background", True)),
                "field_effects": bool(apply_src.get("field_effects", True)),
                "stage_avatar": bool(apply_src.get("stage_avatar", True)),
            },
        }

    formations_src = src.get("formations") if isinstance(src.get("formations"), dict) else {}
    formations = {"ally": None, "enemy": None}
    for side in SIDES:
        row = formations_src.get(side)
        if not isinstance(row, dict):
            continue
        record_id = str(row.get("record_id") or row.get("id") or "").strip()
        if not record_id:
            continue
        mode = str(row.get("mode") or ("append" if side == "ally" else "replace")).strip().lower()
        if side == "ally":
            mode = "append"
        if mode not in {"append", "replace"}:
            raise PresetDeploymentError("invalid_mode", "編成の適用方法が不正です。")
        formations[side] = {
            "record_id": record_id,
            "mode": mode,
            "source": str(row.get("source") or "manual"),
        }

    character_rows = src.get("characters") if isinstance(src.get("characters"), list) else []
    characters = []
    combined = {}
    for row in character_rows:
        if not isinstance(row, dict):
            continue
        record_id = str(row.get("record_id") or row.get("id") or "").strip()
        side = str(row.get("side") or "enemy").strip().lower()
        count = _safe_int(row.get("count"), 0)
        if not record_id:
            raise PresetDeploymentError("invalid_character", "キャラクターIDが必要です。")
        if side not in SIDES:
            raise PresetDeploymentError("invalid_side", "配置する陣営が不正です。")
        if count <= 0:
            raise PresetDeploymentError("invalid_count", "追加数は1以上で指定してください。")
        user_id = str(row.get("user_id") or "").strip() or None
        key = (record_id, side, user_id)
        combined[key] = combined.get(key, 0) + count
    for (record_id, side, user_id), count in combined.items():
        characters.append({
            "record_id": record_id,
            "side": side,
            "count": count,
            "user_id": user_id,
        })

    lineup = None
    if isinstance(src.get("enemy_lineup"), list):
        lineup = [{
            "unit_id": str(row.get("unit_id") or "").strip(),
            "pattern_id": str(row.get("pattern_id") or "").strip() or None,
            "profile": normalize_behavior_profile(row["profile"]) if isinstance(row.get("profile"), dict) else None,
        } for row in src["enemy_lineup"] if isinstance(row, dict)]

    enemy_mode = src.get("enemy_mode", "replace")
    if enemy_mode not in ("append", "replace"):
        raise PresetDeploymentError("invalid_mode", "敵編成の適用方法が不正です。")
    if not stage and not any(formations.values()) and not characters and not lineup:
        raise PresetDeploymentError("empty_deployment", "配置するプリセットを選んでください。")
    return {
        "stage": stage,
        "formations": formations,
        "characters": characters,
        "enemy_lineup": lineup,
        "enemy_boss": src.get("enemy_boss") is True,
        "enemy_mode": enemy_mode,
        "replace_enemies": src.get("replace_enemies", "enemy_mode" in src) is True,
        "ally_user_id": str(src.get("ally_user_id") or "").strip() or None,
    }


def enemy_lineup(deployment, store):
    """登場する敵を番号の順に並べた ``{unit_id, pattern_id, profile}``。上書きがなければ編成とユニットの指定から作る。"""
    if deployment["enemy_lineup"] is not None:
        return copy.deepcopy(deployment["enemy_lineup"])
    formation, stage = deployment["formations"]["enemy"], deployment["stage"]
    formation_id = formation["record_id"] if formation else None
    if not formation and stage and stage["apply"]["enemy_formation"]:
        formation_id = (get_record(store, "stage", stage["record_id"]) or {}).get("enemy_formation_id")
    record = get_record(store, "enemy_formation", formation_id) if formation_id else None
    rows = [(row["preset_id"], row["count"], row["pattern_id"]) for row in _formation_rows(record, "enemy")]
    rows += [(row["record_id"], row["count"], None) for row in deployment["characters"] if row["side"] == "enemy"]
    return [{"unit_id": unit_id, "pattern_id": pattern_id, "profile": None}
            for unit_id, count, pattern_id in rows for _ in range(min(count, MAX_DEPLOYED_CHARACTERS + 1))]


def _require_deployable(store, record_type, record_id, access):
    record = get_record(store, record_type, record_id)
    if not isinstance(record, dict):
        raise PresetDeploymentError("not_found", f"資源が見つかりません: {record_id}", refresh_required=True)
    if not can_read(record, **access):
        raise PresetDeploymentError("permission_denied", f"資源を閲覧できません: {record_id}", refresh_required=True)
    if record.get("deprecated") or (record.get("catalog_meta") or {}).get("archived"):
        raise PresetDeploymentError("deprecated", f"資源は廃止済みです: {record_id}", refresh_required=True)
    if record_type in {"enemy_formation", "ally_formation"}:
        for row in _formation_rows(record, record_type.split("_")[0]):
            _require_deployable(store, "character", row["preset_id"], access)
        if not valid_deployment_target(store, record_type, record):
            raise PresetDeploymentError("invalid_reference", f"編成の陣営・パターンを確認してください: {record_id}",
                                        refresh_required=True)
    return record


def resolve_deployment_request(store, request_data, *, user_id=None, is_author=False, room_role=None):
    request_data = normalize_deployment_request(request_data)
    access = {
        "is_author": is_author,
        "room_role": room_role,
    }
    if room_role not in GM_ROLES:
        raise PresetDeploymentError("permission_denied", "配置にはルームowner・gm権限が必要です。")

    resolved = copy.deepcopy(request_data)
    stage = None
    if resolved.get("stage"):
        stage = _require_deployable(store, "stage", resolved["stage"]["record_id"], access)
        resolved["stage"]["record"] = copy.deepcopy(stage)

    for side, record_type in (("ally", "ally_formation"), ("enemy", "enemy_formation")):
        formation = resolved["formations"].get(side)
        if formation is None and stage and resolved["stage"]["apply"].get(f"{side}_formation"):
            stage_ref = str(stage.get(f"{side}_formation_id") or "").strip()
            if stage_ref:
                formation = {
                    "record_id": stage_ref,
                    "mode": resolved["enemy_mode"] if side == "enemy" else "append",
                    "source": "stage",
                }
                resolved["formations"][side] = formation
        if formation:
            formation["record"] = copy.deepcopy(
                _require_deployable(store, record_type, formation["record_id"], access)
            )

    for row in resolved["characters"]:
        record = _require_deployable(store, "character", row["record_id"], access)
        allow_key = "allow_ally" if row["side"] == "ally" else "allow_enemy"
        if not bool(record.get(allow_key, True)):
            raise PresetDeploymentError("side_not_allowed", "このキャラクターは指定陣営へ配置できません。")
        row["record"] = copy.deepcopy(record)

    for unit_id in dict.fromkeys(row["unit_id"] for row in resolved["enemy_lineup"] or []):
        if not _require_deployable(store, "character", unit_id, access).get("allow_enemy", True):
            raise PresetDeploymentError("side_not_allowed", "このキャラクターは指定陣営へ配置できません。")

    # 上書きがある間、元の編成とユニットの敵は出ない。
    replaced = resolved["enemy_lineup"] is not None
    total = len(resolved["enemy_lineup"] or [])
    for side, formation in resolved["formations"].items():
        if formation and not (replaced and side == "enemy"):
            total += sum(row["count"] for row in _formation_rows(formation["record"], side))
    total += sum(row["count"] for row in resolved["characters"] if not (replaced and row["side"] == "enemy"))
    resolved["new_character_count"] = total
    if total > MAX_DEPLOYED_CHARACTERS:
        raise PresetDeploymentError(
            "deployment_limit_exceeded",
            f"一度に配置できるのは{MAX_DEPLOYED_CHARACTERS}体までです（現在{total}体）。",
        )
    return resolved


def assign_runtime_character_number(char, existing_characters):
    """Assign the first unused side-local display number to a runtime character."""
    if not isinstance(char, dict):
        return char
    side = str(char.get("type") or char.get("team") or "enemy").strip().lower()
    side_label = "味方" if side == "ally" else "敵"
    used_numbers = set()
    for existing in existing_characters if isinstance(existing_characters, list) else []:
        if not isinstance(existing, dict):
            continue
        match = _CHARACTER_NUMBER_SUFFIX_RE.search(str(existing.get("name", "")))
        if match and match.group(1) == side_label:
            used_numbers.add(int(match.group(2)))
    suffix_num = 1
    while suffix_num in used_numbers:
        suffix_num += 1
    base_name = (
        str(char.get("baseName", "")).strip()
        or _CHARACTER_NUMBER_SUFFIX_RE.sub("", str(char.get("name", ""))).strip()
        or "Enemy"
    )
    char["baseName"] = base_name
    char["name"] = f"{base_name} [{side_label} {suffix_num}]"
    return char



def _char_side(char):
    if not isinstance(char, dict):
        return ""
    for key in ("type", "team", "side", "faction"):
        side = str(char.get(key) or "").strip().lower()
        if side in SIDES:
            return side
    return "ally" if char.get("is_ally") else "enemy" if char.get("is_enemy") else ""


def _cleanup_removed_refs(state, removed_ids):
    removed_ids = {str(value) for value in removed_ids if str(value)}
    if not removed_ids:
        return
    owners = state.get("character_owners")
    if isinstance(owners, dict):
        for char_id in removed_ids:
            owners.pop(char_id, None)
    timeline = state.get("timeline")
    if isinstance(timeline, list):
        state["timeline"] = [
            row for row in timeline
            if not (
                (isinstance(row, dict) and (
                    str(row.get("char_id") or "") in removed_ids
                    or str(row.get("id") or "") in removed_ids
                ))
                or (not isinstance(row, dict) and str(row) in removed_ids)
            )
        ]
    battle_state = state.get("battle_state")
    if isinstance(battle_state, dict):
        removed_slots = set()
        slots = battle_state.get("slots")
        if isinstance(slots, dict):
            for slot_id, slot in list(slots.items()):
                actor_id = str((slot or {}).get("actor_id", (slot or {}).get("actor_char_id", ""))) if isinstance(slot, dict) else ""
                if actor_id in removed_ids:
                    removed_slots.add(str(slot_id))
                    slots.pop(slot_id, None)
        elif isinstance(slots, list):
            kept = []
            for slot in slots:
                actor_id = str((slot or {}).get("actor_id", (slot or {}).get("actor_char_id", ""))) if isinstance(slot, dict) else ""
                if actor_id in removed_ids:
                    removed_slots.add(str((slot or {}).get("slot_id", (slot or {}).get("id", ""))))
                else:
                    kept.append(slot)
            battle_state["slots"] = kept
        for key in ("timeline", "tiebreak"):
            if isinstance(battle_state.get(key), list):
                battle_state[key] = [value for value in battle_state[key] if str(value) not in removed_slots]
        if isinstance(battle_state.get("intents"), dict):
            for slot_id in removed_slots:
                battle_state["intents"].pop(slot_id, None)
    state["ai_target_arrows"] = []


def _remove_side(state, side):
    chars = state.get("characters") if isinstance(state.get("characters"), list) else []
    removed = [str(char.get("id") or "") for char in chars if _char_side(char) == side]
    state["characters"] = [char for char in chars if _char_side(char) != side]
    _cleanup_removed_refs(state, removed)
    return [value for value in removed if value]


def normalize_stage_field_effect_profile(raw):
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return {}
        try:
            raw = json.loads(text)
        except json.JSONDecodeError as ex:
            raise PresetDeploymentError("invalid_stage", f"field_effect_profile is invalid JSON: {ex}") from ex
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise PresetDeploymentError("invalid_stage", "field_effect_profile must be an object")

    rules_src = raw.get("rules")
    if rules_src is None:
        rules_src = []
    if not isinstance(rules_src, list):
        raise PresetDeploymentError("invalid_stage", "field_effect_profile.rules must be an array")

    rules = []
    for idx, row in enumerate(rules_src):
        if not isinstance(row, dict):
            raise PresetDeploymentError("invalid_stage", f"field_effect_profile.rules[{idx}] must be an object")
        rule_type = str(row.get("type", "")).strip()
        if not rule_type:
            raise PresetDeploymentError("invalid_stage", f"field_effect_profile.rules[{idx}].type is required")
        rule = {
            "type": rule_type,
            "scope": str(row.get("scope", "ALL") or "ALL").strip().upper(),
            "priority": _safe_int(row.get("priority", 0), 0),
        }
        for key in ("value", "condition", "state_name", "rule_id", "display_name", "name", "description", "flavor_text", "flavor", "trigger_state_name"):
            if key in row:
                rule[key] = copy.deepcopy(row.get(key))
        constraints = row.get("skill_constraints")
        if constraints is not None:
            try:
                rule["skill_constraints"] = normalize_skill_constraints_rows(
                    constraints,
                    source_path=f"field_effect_profile.rules[{idx}].skill_constraints",
                )
            except JsonRuleV2Error as ex:
                raise PresetDeploymentError("invalid_stage", str(ex)) from ex
        rules.append(rule)
    return {"version": max(1, _safe_int(raw.get("version", 1), 1)), "rules": rules}


def normalize_stage_avatar(raw):
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return {}
        try:
            raw = json.loads(text)
        except json.JSONDecodeError as ex:
            raise PresetDeploymentError("invalid_stage", f"stage_avatar is invalid JSON: {ex}") from ex
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise PresetDeploymentError("invalid_stage", "stage_avatar must be an object")
    return {
        "enabled": bool(raw.get("enabled", True)),
        "name": str(raw.get("name", "")).strip(),
        "description": str(raw.get("description", "")).strip(),
        "icon": str(raw.get("icon", "")).strip(),
    }



def apply_stage_background_to_state(state, background):
    if not isinstance(background, dict) or not background:
        return False
    image = (
        background.get("background_image")
        or background.get("backgroundImage")
        or background.get("background_url")
        or background.get("backgroundUrl")
        or background.get("image_url")
        or background.get("image")
    )
    image = str(image or "").strip()
    if not image:
        return False

    map_data = state.get("battle_map_data")
    if not isinstance(map_data, dict):
        map_data = {}
        state["battle_map_data"] = map_data
    map_data["background_image"] = image
    if "scale" in background:
        map_data["background_scale"] = background.get("scale")
    if "background_scale" in background:
        map_data["background_scale"] = background.get("background_scale")
    for src_key, dst_key in (
        ("offset_x", "background_offset_x"),
        ("offset_y", "background_offset_y"),
        ("background_offset_x", "background_offset_x"),
        ("background_offset_y", "background_offset_y"),
    ):
        if src_key in background:
            map_data[dst_key] = background.get(src_key)

    return True



def stage_background_image(stage):
    target = {}
    apply_stage_background_to_state(target, _stage_background(stage))
    return target.get("battle_map_data", {}).get("background_image", "")


def _stage_background(stage):
    if not isinstance(stage, dict):
        return {}
    for key in ("background", "background_profile", "battle_background", "battle_map_data"):
        value = stage.get(key)
        if isinstance(value, dict) and value:
            return copy.deepcopy(value)
        if isinstance(value, str) and value.strip():
            return {"background_image": value.strip()}
    for key in ("background_image", "backgroundImage", "background_url", "backgroundUrl", "image_url", "image"):
        value = str(stage.get(key) or "").strip()
        if value:
            return {"background_image": value}
    return {}


def _stage_field_rows(profile, stage_id):
    rules = profile.get("rules") if isinstance(profile, dict) else []
    return [
        {
            "field_id": str(rule.get("rule_id") or f"stage_rule_{idx + 1}"),
            "source_type": "stage_preset",
            "source_id": str(stage_id or ""),
            "rule": copy.deepcopy(rule),
        }
        for idx, rule in enumerate(rules if isinstance(rules, list) else [])
        if isinstance(rule, dict)
    ]


def _owner_for(user_id, active_users, gm_user):
    users = active_users if isinstance(active_users, dict) else {}
    uid = str(user_id or "").strip()
    if uid and uid in users:
        return str(users[uid] or "GM"), uid
    gm = gm_user if isinstance(gm_user, dict) else {}
    return str(gm.get("username") or "GM"), str(gm.get("user_id") or "").strip() or None


def _formation_rows(formation, side):
    members = formation.get("members") if isinstance(formation, dict) else []
    rows = []
    for member in members if isinstance(members, list) else []:
        if not isinstance(member, dict):
            continue
        preset_id = str(member.get("unit_id") or "").strip()
        if not preset_id:
            continue
        rows.append({
            "preset_id": preset_id,
            "count": max(1, _safe_int(member.get("count"), 1)),
            "user_id": str(member.get("user_id") or "").strip() or None,
            "pattern_id": member.get("pattern_id"),
            "side": side,
        })
    return rows


def _replace_with_enemy_units(resolved):
    return (resolved["replace_enemies"] and resolved["enemy_mode"] == "replace"
            and not resolved["formations"].get("enemy")
            and (resolved["enemy_lineup"] is not None
                 or any(row["side"] == "enemy" for row in resolved["characters"])))


def build_deployment_candidate(state, resolved, store, *, gm_user=None, active_users=None):
    candidate = copy.deepcopy(state if isinstance(state, dict) else {})
    candidate.setdefault("characters", [])
    candidate.setdefault("character_owners", {})
    summary = {
        "added": {"ally": 0, "enemy": 0},
        "removed": {"ally": 0, "enemy": 0},
        "changes": [],
        "new_character_count": resolved.get("new_character_count", 0),
        "max_deployed_characters": MAX_DEPLOYED_CHARACTERS,
        "warnings": [],
        "issues": [],
        "can_apply": True,
        "ready": True,
    }
    summary["stage_changes"] = {}
    stage_row = resolved.get("stage")
    if stage_row:
        stage = stage_row["record"]
        apply_options = stage_row["apply"]
        if apply_options.get("background") and apply_stage_background_to_state(candidate, _stage_background(stage)):
            summary["changes"].append("背景")
            summary["stage_changes"]["background"] = stage.get("name") or stage_row["record_id"]
        if apply_options.get("field_effects"):
            profile = normalize_stage_field_effect_profile(stage.get("field_effect_profile"))
            candidate["stage_field_effect_profile"] = copy.deepcopy(profile)
            candidate["field_effects"] = _stage_field_rows(profile, stage_row["record_id"])
            summary["changes"].append(f"フィールド効果 {len(candidate['field_effects'])}件")
            summary["stage_changes"]["field_effects"] = {
                "mode": "replace",
                "before": len(state.get("field_effects") or []),
                "names": [rule.get("display_name") or rule.get("label") or rule.get("kind") or row["field_id"]
                          for row in candidate["field_effects"] for rule in [row["rule"]]],
            }
        if apply_options.get("stage_avatar"):
            avatar = normalize_stage_avatar(stage.get("stage_avatar"))
            candidate["stage_avatar_profile"] = avatar
            candidate["stage_avatar_enabled"] = bool(avatar.get("enabled", True))
            summary["changes"].append("ステージアバター")
        candidate["room_preset_state"] = {
            "selected_stage_id": stage_row["record_id"],
            "last_apply": copy.deepcopy(apply_options),
        }

    new_chars = []
    masters = skill_catalog()
    serial = len(candidate.get("characters", [])) + 1
    if _replace_with_enemy_units(resolved):
        summary["removed"]["enemy"] = len(_remove_side(candidate, "enemy"))
    for side in SIDES:
        formation = resolved["formations"].get(side)
        if formation and formation["mode"] == "replace":
            summary["removed"][side] += len(_remove_side(candidate, side))

    arrivals = []  # (ユニットID, 陣営, パターン, 個別の行動チャート, 担当)
    formation = resolved["formations"].get("ally")
    for row in _formation_rows(formation["record"], "ally") if formation else []:
        arrivals += [(row["preset_id"], "ally", None, None, resolved["ally_user_id"] or row["user_id"])] * row["count"]
    for row in resolved["characters"]:
        if row["side"] == "ally":
            arrivals += [(row["record_id"], "ally", None, None, row.get("user_id"))] * row["count"]
    arrivals += [(row["unit_id"], "enemy", row["pattern_id"], row["profile"], None)
                 for row in enemy_lineup(resolved, store)]

    for unit_id, side, pattern_id, profile, user_id in arrivals:
        record = get_record(store, "character", unit_id)
        if not isinstance(record, dict):
            raise PresetDeploymentError("invalid_reference", "編成内のキャラクターが見つかりません。", refresh_required=True)
        owner_name, owner_id = _owner_for(user_id, active_users, gm_user)
        try:
            char = build_character(record, side, serial, pattern_id=pattern_id, masters=masters,
                                   owner_name=owner_name, owner_id=owner_id, source_unit_id=unit_id)
        except ValueError as ex:
            raise PresetDeploymentError("invalid_reference", str(ex), refresh_required=True) from ex
        if profile is not None:
            char["flags"]["behavior_profile"] = copy.deepcopy(profile)
        serial += 1
        apply_passive_effect_buffs(char)
        assign_runtime_character_number(char, candidate["characters"])
        candidate["characters"].append(char)
        candidate["character_owners"][char["id"]] = owner_name
        new_chars.append(char)
        summary["added"][side] += 1

    summary["placement"] = {"unplaced": sum(not deploy(candidate, char) for char in new_chars)}
    leader = next((char for char in new_chars if char["type"] == "enemy"), None)
    if resolved["enemy_boss"] and candidate.get("combat_phase") != "active" and leader and is_deployed(leader):
        set_boss(candidate, leader)
    originals = {char.get("id"): char for char in state.get("characters", [])}
    remaining = {char.get("id") for char in candidate["characters"]}
    summary["maintained_names"] = [char.get("name", "") for key, char in originals.items() if key in remaining]
    summary["removed_ids"] = [key for key in originals if key not in remaining]
    summary["removed_names"] = [originals[key].get("name", "") for key in summary["removed_ids"]]
    summary["added_names"] = [char.get("name", "") for char in new_chars]
    arriving = [char for char in new_chars if mark_combat_arrival(candidate, char)]
    try:
        with capture_candidate_buffs(candidate["characters"]) as buff_encounters:
            logs = process_battle_start(None, arriving, state=candidate)
    except ValueError as ex:
        raise PresetDeploymentError("initialization_failed", str(ex)) from ex
    if candidate.get("play_mode") != "hollow":
        candidate["play_mode"] = "normal"
    if resolved["formations"].get("enemy") or resolved["enemy_lineup"]:
        candidate["battle_mode"] = "pve"
    return DeploymentBuild(candidate, summary, logs, buff_encounters)


def preview_deployment(state, request_data, store, **context):
    resolved = resolve_deployment_request(
        store,
        request_data,
        user_id=context.get("user_id"),
        is_author=context.get("is_author", False),
        room_role=context.get("room_role"),
    )
    build = build_deployment_candidate(
        state,
        resolved,
        store,
        gm_user=context.get("gm_user"),
        active_users=context.get("active_users"),
    )
    users = context.get("active_users") or {}
    assignees = [resolved["ally_user_id"]] + [row["user_id"] for row in resolved["characters"] if row["side"] == "ally"]
    for user_id in dict.fromkeys(value for value in assignees if value and value not in users):
        build.summary["warnings"].append(f"担当 {user_id} は不在です。GMを担当に設定します。")
    return copy.deepcopy(build.summary)


def apply_deployment(state, request_data, store, *, expected_unplaced=None, room=None, **context):
    resolved = resolve_deployment_request(
        store,
        request_data,
        user_id=context.get("user_id"),
        is_author=context.get("is_author", False),
        room_role=context.get("room_role"),
    )
    build = build_deployment_candidate(
        state,
        resolved,
        store,
        gm_user=context.get("gm_user"),
        active_users=context.get("active_users"),
    )
    if expected_unplaced is not None and build.summary.get("placement", {}).get("unplaced", 0) > expected_unplaced:
        raise PresetDeploymentError("placement_changed", "空きが減りました。配置を再確認してください。",
                                    refresh_required=True)
    previous_ids = {char.get("id") for char in state.get("characters", [])}
    state.clear()
    state.update(build.state)
    record_arrivals(room, [char for char in state["characters"] if char.get("id") not in previous_ids],
                    build.buff_encounters)
    return copy.deepcopy(build.summary), list(build.logs)
