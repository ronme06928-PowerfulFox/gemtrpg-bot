"""Measure each Hollow encounter with the production battle lifecycle."""

from copy import deepcopy
import random
from statistics import mean

from manager.catalog.kinds import LOAD_ORDER
from manager.hollow.floors import floor_resources, prepare_battle
from manager.hollow.party import PARTY_SIZE
from manager.hollow.resources import REWARD_KINDS
from manager.hollow.runtime import available, prepare_rewards, simulation_rewards
from manager.sim.battle_runner import run_battle
from manager.sim.preset_loader import (
    build_characters_from_formation, empty_room_state_for_presets, load_cached_masters, load_export_entries,
    preset_app_context, seeded_unit_ids,
)
from manager.sim.reporting import side_summary
from manager.units.characters import skill_catalog
from manager.units.runtime import deployment_store, get_record


TARGET_ROUNDS = {"normal": (2, 3), "elite": (3, 4), "boss": (4, 6)}
KIND_LABELS = {"normal": "通常", "elite": "精鋭", "boss": "ボス"}
NODE_TYPES = {"normal": "battle", "elite": "elite", "boss": "boss"}


def _load_inputs(preset_store):
    from manager.buffs.handlers.registry import buff_registry

    buff_registry.auto_discover()
    if preset_store:
        records = {key: row for key, row in load_export_entries(preset_store).items() if not row["deprecated"]}
        load_cached_masters()
        rewards = {kind: {} for kind in (*REWARD_KINDS, "relic", "hollow_load_stage")}
        for (kind, key), row in records.items():
            if kind in rewards:
                rewards[kind][key] = {**row["payload"], "id": key}
        hollow = {key: row for key, row in records.items() if row["payload"].get("domain") == "hollow"}
        return deployment_store(records, domain="session"), floor_resources(hollow), rewards

    from manager.catalog.repository import load_kind_into_memory
    from manager.units.repository import entries

    with preset_app_context():
        for kind in LOAD_ORDER:
            load_kind_into_memory(kind)
        session = entries(domain="session", include_deprecated=False)
        return deployment_store(session, domain="session"), floor_resources(), prepare_rewards()


def _party_state(store, formation_id, seed):
    with seeded_unit_ids(f"party:{seed}" if seed is not None else None):
        party = build_characters_from_formation(store, formation_id, "ally", 1, skill_catalog())
    if not 1 <= len(party) <= PARTY_SIZE:
        raise ValueError(f"味方編成は1〜{PARTY_SIZE}人にしてください: {formation_id}")
    for char in party:
        char.update(hp=char["maxHp"], mp=char["maxMp"])
        for row in char["status"][:2]:
            row["value"] = row["max"]
        char["initial_status"] = deepcopy(char["status"])
    state = empty_room_state_for_presets()
    state.update(play_mode="hollow", combat_phase="ready", characters=party)
    return state


def _encounters(area):
    for kind in ("normal", "elite"):
        weights = {}
        for row in area["encounters"].get(kind, []):
            key = row["formation_id"]
            weights[key] = weights.get(key, 0) + row["weight"]
        for key, weight in weights.items():
            yield kind, key, weight
    yield "boss", area["boss_formation_id"], 1


def _target_check(kind, average):
    if average is None:
        return None
    low, high = TARGET_ROUNDS[kind]
    return low <= average <= high


def _encounter_summary(kind, formation_id, name, weight, reports, party_ids):
    decisions = [report.rounds for report in reports if not report.stalled]
    count = len(reports)
    average = mean(decisions) if decisions else None
    return {
        "kind": kind, "formation_id": formation_id, "formation_name": name, "weight": weight,
        "ally_win_rate": sum(report.result == "ally_win" for report in reports) / count,
        "wipe_rate": sum(report.result == "enemy_win" for report in reports) / count,
        "avg_decision_rounds": average,
        "min_decision_rounds": min(decisions, default=None),
        "max_decision_rounds": max(decisions, default=None),
        "stall_rate": sum(report.stalled for report in reports) / count,
        "avg_ally_hp_rate": mean(
            side_summary([char for char in report.characters if char.id in party_ids], "ally").hp_rate
            for report in reports
        ),
        "avg_reserve_entries": mean(report.reserve_entries for report in reports),
        "in_target": _target_check(kind, average),
    }


def _weighted_average(rows, field):
    samples = [(row[field], row["weight"]) for row in rows if row[field] is not None]
    weight = sum(weight for _, weight in samples)
    return sum(value * weight for value, weight in samples) / weight if weight else None


def _by_kind(encounters):
    summaries = {}
    for kind in TARGET_ROUNDS:
        rows = [row for row in encounters if row["kind"] == kind]
        if not rows:
            continue
        average = _weighted_average(rows, "avg_decision_rounds")
        summaries[kind] = {
            "avg_decision_rounds": average, "wipe_rate": _weighted_average(rows, "wipe_rate"),
            "in_target": _target_check(kind, average),
        }
    return summaries


def simulate_hollow_map(map_id, ally_formation_id, *, preset_store=None, relic_ids=(), mana_load=0,
                        roll_modes=("median",), runs=1, seed=None, **battle_options):
    if runs <= 0:
        raise ValueError("--runs は1以上にしてください")
    if mana_load < 0:
        raise ValueError("--mana-load は0以上にしてください")
    if len(set(relic_ids)) != len(relic_ids):
        raise ValueError("--relic-id に同じ遺物を指定できません")
    store, resources, rewards = _load_inputs(preset_store)
    area = resources.maps.get(map_id)
    if area is None:
        raise ValueError(f"ホロウのマップがありません: {map_id}")
    party_state = _party_state(store, ally_formation_id, seed)
    party_ids = [char["id"] for char in party_state["characters"]]
    party_state["hollow"] = {"run": {
        "status": "in_progress", "map": {"map_id": map_id, "tier": area["tier"]},
        "party_order": party_ids, "active": party_ids[:4], "positions": {},
        "relics": list(relic_ids), "mana_load": mana_load, "temp_buffs": [],
    }}

    outputs = []
    with simulation_rewards(rewards):
        relics = available("relic")
        for relic_id in relic_ids:
            if relic_id not in relics:
                raise ValueError(f"使用できる淵遺物がありません: {relic_id}")
        for mode_index, mode in enumerate(roll_modes):
            encounters = []
            for kind, formation_id, weight in _encounters(area):
                reports = []
                for run_index in range(runs):
                    trial_seed = None if seed is None else seed + mode_index * 100000 + run_index
                    if trial_seed is not None:
                        random.seed(trial_seed)
                    state = deepcopy(party_state)
                    node = {"type": NODE_TYPES[kind]}
                    with seeded_unit_ids(f"trial:{trial_seed}" if trial_seed is not None else None):
                        prepare_battle(state, state["hollow"]["run"], node, resources, "simulator",
                                       formation_id=formation_id)
                        report = run_battle(state, roll_mode=mode, copy_state=False, auto_ally_intents=True,
                                            **battle_options)
                    if report.result == "invalid_state":
                        raise ValueError(f"戦闘を進められません: {formation_id} ({mode}, 試行{run_index + 1})")
                    reports.append(report)
                formation = get_record(resources.store, "enemy_formation", formation_id)
                encounters.append(_encounter_summary(kind, formation_id, formation["name"], weight, reports, party_ids))
            outputs.append({
                "map_id": map_id, "map_name": area["name"], "tier": area["tier"], "roll_mode": mode,
                "runs": runs, "target_rounds": TARGET_ROUNDS, "encounters": encounters, "by_kind": _by_kind(encounters),
            })
    return outputs


def _display(value, spec):
    return "–" if value is None else format(value, spec)


def _mark(value):
    return {True: "○", False: "×", None: "–"}[value]


def format_hollow_report(report):
    targets = " / ".join(f"{KIND_LABELS[kind]}{low}〜{high}" for kind, (low, high) in TARGET_ROUNDS.items())
    lines = [
        f"T{report['tier']} {report['map_name']} [{report['map_id']}] / {report['roll_mode']} / 各{report['runs']}回",
        f"決着ラウンド目安 {targets}",
        "種類 | 編成 | 重み | 味方勝率 | 全滅率 | 平均決着 [最小〜最大] | 膠着率 | 残HP率 | 平均控え出撃 | 目安",
    ]
    for row in report["encounters"]:
        low, high = row["min_decision_rounds"], row["max_decision_rounds"]
        span = "" if low is None else f" [{low}〜{high}]"
        lines.append(
            f"{KIND_LABELS[row['kind']]} | {row['formation_name']} [{row['formation_id']}] | {row['weight']} | "
            f"{row['ally_win_rate']:.1%} | {row['wipe_rate']:.1%} | {_display(row['avg_decision_rounds'], '.2f')}{span} | "
            f"{row['stall_rate']:.1%} | {row['avg_ally_hp_rate']:.1%} | {row['avg_reserve_entries']:.2f} | "
            f"{_mark(row['in_target'])}"
        )
    lines.extend(["", "種類別の重み付き平均", "種類 | 平均決着 | 全滅率 | 目安"])
    for kind, row in report["by_kind"].items():
        lines.append(f"{KIND_LABELS[kind]} | {_display(row['avg_decision_rounds'], '.2f')} | "
                     f"{_display(row['wipe_rate'], '.1%')} | {_mark(row['in_target'])}")
    return "\n".join(lines)
