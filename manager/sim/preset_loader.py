from __future__ import annotations

import copy
import json
import os
from contextlib import contextmanager
from pathlib import Path
from random import Random
from typing import Literal
from uuid import UUID

from manager.sim.positions import assign_auto_positions
from manager.units.characters import build_character, skill_catalog
from manager.units.runtime import deployment_store
from manager.units.transfer import package_entries
from manager.sim.reporting import safe_int


PresetSide = Literal["ally", "enemy"]


@contextmanager
def seeded_unit_ids(seed):
    """Keep initiative tie ordering reproducible without consuming combat rolls."""
    from manager.units import characters

    if seed is None:
        yield
        return
    rng = Random(seed)
    original = characters.uuid4
    characters.uuid4 = lambda: UUID(int=rng.getrandbits(128), version=4)
    try:
        yield
    finally:
        characters.uuid4 = original


def empty_room_state_for_presets() -> dict:
    return {
        "round": 0,
        "play_mode": "normal",
        "battle_mode": "pve",
        "characters": [],
        "timeline": [],
        "character_owners": {},
        "map_data": {"width": 20, "height": 15, "gridSize": 64},
        "battle_state": {
            "battle_id": "sim_test",
            "round": 0,
            "phase": "round_end",
            "slots": {},
            "timeline": [],
            "tiebreak": [],
            "intents": {},
            "redirects": [],
            "resolve": {
                "mass_queue": [],
                "single_queue": [],
                "resolved_slots": [],
                "trace": [],
            },
        },
    }


@contextmanager
def preset_app_context():
    from flask import has_app_context

    if has_app_context():
        yield
        return
    os.environ.setdefault("GEMTRPG_DISABLE_DEFAULT_APP", "1")
    os.environ.setdefault("GEMTRPG_SKIP_IMPORT_STARTUP", "1")
    from app import create_app

    app = create_app(run_startup=False, register_sockets=False, register_routes=False)
    with app.app_context():
        yield


def load_cached_masters():
    import extensions
    from manager.cache_paths import load_json_cache
    from manager.catalog.kinds import LOAD_ORDER, get_kind

    for kind in LOAD_ORDER:
        definition = get_kind(kind)
        memory = getattr(extensions, definition["memory_name"])
        if not memory.keys() - {"SYS-STRUGGLE"}:
            memory.update(load_json_cache(definition["cache_file"]) or {})


def load_preset_store_from_path(path: str | None) -> dict:
    if not path:
        with preset_app_context():
            from manager.catalog.kinds import LOAD_ORDER
            from manager.catalog.repository import load_kind_into_memory

            store = deployment_store(include_hollow_rewards=True)
            for kind in LOAD_ORDER:
                load_kind_into_memory(kind)
            return store
    return deployment_store(load_export_entries(path), include_hollow_rewards=True)


def load_export_entries(path):
    with Path(path).open("r", encoding="utf-8") as fh:
        return package_entries(json.load(fh))


def _preset_map(store: dict) -> dict:
    presets = store.get("character_presets") if isinstance(store, dict) else None
    return presets if isinstance(presets, dict) else {}


def _formation_map(store: dict, side: PresetSide) -> dict:
    key = "ally_formations" if side == "ally" else "enemy_formations"
    formations = store.get(key) if isinstance(store, dict) else None
    return formations if isinstance(formations, dict) else {}


def _stage_map(store: dict) -> dict:
    stages = store.get("stage_presets") if isinstance(store, dict) else None
    return stages if isinstance(stages, dict) else {}


def _require_preset(store: dict, preset_id: str, side: PresetSide) -> dict:
    preset_id = str(preset_id or "").strip()
    if not preset_id:
        raise ValueError("preset id must not be empty")
    rec = _preset_map(store).get(preset_id)
    if not isinstance(rec, dict):
        raise ValueError(f"character preset not found: {preset_id}")

    allow_key = "allow_ally" if side == "ally" else "allow_enemy"
    if allow_key in rec and rec.get(allow_key) is False:
        raise ValueError(f"character preset {preset_id} is not allowed for {side}")
    return rec


def _build_character_from_preset(store: dict, preset_id: str, side: PresetSide, serial_no: int, *, masters, pattern_id=None) -> dict:
    rec = _require_preset(store, preset_id, side)
    return build_character(rec, side, serial_no, masters=masters, pattern_id=pattern_id)


def _build_characters_from_preset_ids(
    store: dict,
    preset_ids: list[str] | None,
    side: PresetSide,
    start_serial: int,
    masters: dict,
) -> list[dict]:
    chars = []
    serial_no = int(start_serial)
    for preset_id in preset_ids or []:
        chars.append(_build_character_from_preset(store, preset_id, side, serial_no, masters=masters))
        serial_no += 1
    return chars


def build_characters_from_formation(store: dict, formation_id: str | None, side: PresetSide, start_serial: int, masters: dict) -> list[dict]:
    formation_id = str(formation_id or "").strip()
    if not formation_id:
        return []
    formation = _formation_map(store, side).get(formation_id)
    if not isinstance(formation, dict):
        raise ValueError(f"{side} formation not found: {formation_id}")

    chars = []
    serial_no = int(start_serial)
    for member in formation.get("members") or []:
        if not isinstance(member, dict):
            continue
        preset_id = str(member.get("unit_id") or "").strip()
        if not preset_id:
            continue
        count = safe_int(member.get("count"), 1)
        if count <= 0:
            count = 1
        for _ in range(count):
            chars.append(_build_character_from_preset(
                store, preset_id, side, serial_no, masters=masters, pattern_id=member.get("pattern_id")))
            serial_no += 1
    return chars


def build_room_state_from_presets(
    *,
    store: dict | None = None,
    ally_preset_ids: list[str] | None = None,
    enemy_preset_ids: list[str] | None = None,
    ally_formation_id: str | None = None,
    enemy_formation_id: str | None = None,
    stage_id: str | None = None,
    anchor: dict | None = None,
    masters: dict | None = None,
) -> dict:
    store = copy.deepcopy(store) if isinstance(store, dict) else deployment_store(include_hollow_rewards=True)
    state = empty_room_state_for_presets()
    if "hollow_rewards" in store:
        state["hollow_rewards"] = store["hollow_rewards"]

    if stage_id:
        stage = _stage_map(store).get(str(stage_id).strip())
        if not isinstance(stage, dict):
            raise ValueError(f"stage preset not found: {stage_id}")
        ally_formation_id = ally_formation_id or stage.get("ally_formation_id")
        enemy_formation_id = enemy_formation_id or stage.get("enemy_formation_id")
        if isinstance(stage.get("field_effect_profile"), dict):
            state["stage_field_effect_profile"] = copy.deepcopy(stage.get("field_effect_profile"))

    masters = skill_catalog() if masters is None else masters
    allies = []
    enemies = []
    allies.extend(build_characters_from_formation(store, ally_formation_id, "ally", 1, masters))
    allies.extend(_build_characters_from_preset_ids(store, ally_preset_ids, "ally", len(allies) + 1, masters))
    enemies.extend(build_characters_from_formation(store, enemy_formation_id, "enemy", len(allies) + 1, masters))
    enemies.extend(_build_characters_from_preset_ids(store, enemy_preset_ids, "enemy", len(allies) + len(enemies) + 1, masters))

    if not allies:
        raise ValueError("at least one ally preset or ally formation is required")
    if not enemies:
        raise ValueError("at least one enemy preset or enemy formation is required")

    state["characters"] = allies + enemies
    state["character_owners"] = {str(char.get("id")): "simulator" for char in state["characters"] if char.get("id")}
    assign_auto_positions(allies, enemies, state, anchor=anchor)
    return state
