"""解決の計算の速さを、実際のスキルで測る（アプリも DB も使わない）。

同じ場面を同じ出目で解き、配信と終わりの状態を1つの指紋にする。軽くする前に `--save`、後に `--compare` を付けると、
結果が1つでも変わった時に失敗する。

    python scripts/benchmark_resolve.py --save _local/resolve.json
    python scripts/benchmark_resolve.py --compare _local/resolve.json
"""
import argparse
import copy
import cProfile
import hashlib
import json
import logging
import os
import pstats
import random
import statistics
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.update(GEMTRPG_DISABLE_DEFAULT_APP="1", GEMTRPG_SKIP_IMPORT_STARTUP="1")

ROOM = "計測"
UNABLE = {"Bu-02", "Bu-03", "Bu-04"}  # 混乱と行動不能。動けない人ばかりになるので付けない
STATUSES = ("出血", "破裂", "亀裂", "戦慄", "荊棘")
SKILLS = {"ally": ("Ps-", "Pp-", "Pb-", "Ms-", "Mp-", "Mb-", "B-", "D-"), "enemy": ("E-",)}


def person(rng, side, index, catalogs):
    skills, buffs, passives = catalogs
    ids = rng.sample([key for key in skills if key.startswith(SKILLS[side])], 8)
    return {
        "id": f"{side}{index}", "name": f"{side}{index}", "type": side, "post": index, "hp": rng.choice((30, 90, 300)), "maxHp": 300,
        "mp": 20, "maxMp": 20, "x": index, "y": 0, "flags": {}, "SPassive": rng.sample(sorted(passives), 2),
        "commands": "\n".join(skills[key]["チャットパレット"] for key in ids),
        "params": [{"label": name, "value": str(rng.randint(1, 5))} for name in (
            "筋力", "生命力", "体格", "精神力", "敏捷", "直感", "経験", "物理補正", "魔法補正")]
        + [{"label": "行動回数", "value": "2"}],
        "states": [{"name": "FP", "value": 10}, *({"name": name, "value": rng.randint(0, 6)} for name in STATUSES)],
        "special_buffs": [{"name": buffs[key]["name"], "buff_id": key, "lasting": 3, "delay": 0, "count": 2, "data": {"value": 1}}
                          for key in rng.sample(sorted(buffs.keys() - UNABLE), 4)],
    }


@contextmanager
def fixed(seed):
    """出目・ID・時刻を固定する。"""
    random.seed(seed)
    numbers = random.Random(seed)
    make = lambda: UUID(int=numbers.getrandbits(128), version=4)
    with patch("uuid.uuid4", make), patch("manager.battle.combat_session.uuid4", make), patch("time.time", lambda: 1e9):
        yield


class _Declared(Exception):
    pass


def scene(count, seed):
    """宣言がそろい、解決を始める直前の状態を作る。"""
    from extensions import all_buff_data, all_passive_data, all_skill_data
    from manager.battle.skill_rules import _infer_mass_type_from_skill_data
    from manager.battle.skill_access import list_regular_usable_skill_ids
    from manager.sim.battle_runner import run_battle
    from manager.sim.preset_loader import empty_room_state_for_presets, load_cached_masters

    load_cached_masters()
    rng = random.Random(seed)
    state = empty_room_state_for_presets()
    state["characters"] = [person(rng, side, index, (all_skill_data, all_buff_data, all_passive_data))
                           for side in SKILLS for index in range(count)]

    def declare(state, battle):
        chars, slots = {char["id"]: char for char in state["characters"]}, battle["slots"]
        teams = {side: [key for key, slot in slots.items() if slot["team"] == side] for side in SKILLS}
        facing = dict(zip(rng.sample(teams["ally"], len(teams["ally"])), teams["enemy"]))
        facing.update({foe: key for key, foe in facing.items()})
        for key, slot in slots.items():
            usable = list_regular_usable_skill_ids(chars[slot["actor_id"]], room_state=state, battle_state=battle, slot_id=key)
            foes = teams["enemy" if slot["team"] == "ally" else "ally"]
            if usable:
                skill = rng.choice(usable)
                mass = _infer_mass_type_from_skill_data(all_skill_data[skill])
                foe = facing[key] if key in facing and rng.random() < .8 else rng.choice(foes)
                battle["intents"][key] = {
                    "slot_id": key, "actor_id": slot["actor_id"], "skill_id": skill, "committed": True,
                    "target": {"type": mass or "single_slot", "slot_id": None if mass else foe},
                    "tags": {"instant": False, "mass_type": mass, "no_redirect": False}}
        raise _Declared

    try:
        with fixed(seed):
            run_battle(state, room=ROOM, max_rounds=1, copy_state=False, intent_provider=declare)
    except _Declared:
        return state


def resolve(before):
    """1つの場面を、本物の配信を組み立てながら解く。(秒, 送った中身と終わりの状態) を返す。"""
    from extensions import socketio
    from manager import room_manager
    from manager.battle import core

    state, sent = copy.deepcopy(before), []
    battle = state["battle_state"]
    battle["phase"] = "resolve_mass"
    with fixed(1), patch.dict(room_manager.active_room_states, {ROOM: state}, clear=True), \
            patch.object(room_manager, "_schedule_flush", lambda: None), patch.object(room_manager, "_dirty_rooms", set()), \
            patch.object(socketio, "emit", lambda event, data=None, **_k: sent.append(
                [event, json.dumps(data, ensure_ascii=False, sort_keys=True, default=str)])):
        start = time.perf_counter()
        core.run_select_resolve_auto(ROOM, battle["battle_id"])
        room_manager.emit_select_resolve_events(ROOM)
        seconds = time.perf_counter() - start
    return seconds, SimpleNamespace(sent=sent, state=json.dumps(state, ensure_ascii=False, sort_keys=True, default=str),
                                    steps=len(battle["resolve"]["trace"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--save", type=Path)
    parser.add_argument("--compare", type=Path)
    parser.add_argument("--seeds", type=int, default=5)
    parser.add_argument("--repeat", type=int, default=1)
    parser.add_argument("--profile", action="store_true", help="重い関数の一覧も出す")
    args = parser.parse_args()
    logging.disable(logging.INFO)
    rows = {}
    for count in (2, 4, 6):
        for seed in range(args.seeds):
            before = scene(count, seed)
            runs = [resolve(before) for _ in range(args.repeat)]
            result = runs[0][1]
            rows[f"{count}対{count}-{seed}"] = {
                "ms": min(seconds for seconds, _ in runs) * 1000, "steps": result.steps,
                "kb": sum(len(text.encode()) for _, text in result.sent) / 1024,
                "digests": sorted({hashlib.sha256(json.dumps([row.sent, row.state]).encode()).hexdigest() for _, row in runs})}
        size = [row for key, row in rows.items() if key.startswith(f"{count}対")]
        print(f"{count}対{count}：{len(size)}場面、解決 {statistics.median(r['ms'] for r in size):.0f}ms"
              f"（最大 {max(r['ms'] for r in size):.0f}ms）、段 {statistics.median(r['steps'] for r in size):.0f}、"
              f"配信 {statistics.median(r['kb'] for r in size):.0f}KB", flush=True)
    if args.profile:
        before, profile = scene(6, 0), cProfile.Profile()
        profile.runcall(resolve, before)
        for order in ("tottime", "cumtime"):
            pstats.Stats(profile).sort_stats(order).print_stats(40)
    if args.save:
        args.save.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    if args.compare:
        before = json.loads(args.compare.read_text(encoding="utf-8"))
        changed = [key for key, row in rows.items() if row["digests"] != before[key]["digests"]]
        print("結果は全て同じ" if not changed else f"結果が変わった場面：{changed}")
        print(f"かかった時間は前の {sum(r['ms'] for r in rows.values()) / sum(before[k]['ms'] for k in rows):.0%}")
        return bool(changed)
    return 0


if __name__ == "__main__":
    if os.environ.get("PYTHONHASHSEED") != "0":  # 集合の並び順も、実行ごとに同じにする
        sys.exit(subprocess.call([sys.executable, *sys.argv], env={**os.environ, "PYTHONHASHSEED": "0", "PYTHONUTF8": "1"}))
    sys.exit(main())
