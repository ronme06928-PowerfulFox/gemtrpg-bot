"""Run PR35-22 against the live HTTP and Socket.IO app on a fresh seeded DB."""

from contextlib import closing, contextmanager
from itertools import combinations
from json import loads
from pathlib import Path
from tempfile import TemporaryDirectory, TemporaryFile
from time import monotonic, sleep
from uuid import uuid4
import os
import socket
import sqlite3
import subprocess
import sys

from engineio.payload import Payload
import requests
from socketio import Client

from scripts.hollow_seed import PREFIX, ROOT

BASE = "http://127.0.0.1:5000"


def wait_for(read, predicate, timeout=20):
    deadline = monotonic() + timeout
    while True:
        result = read()
        if predicate(result):
            return result
        if monotonic() >= deadline:
            raise AssertionError("確認用アプリの状態が切り替わりません")
        sleep(.08)


def api(session, method, path, **kwargs):
    response = session.request(method, BASE + path, timeout=10, **kwargs)
    assert response.ok, (path, response.status_code, response.text)
    return response.json()


def call(socket, event, **data):
    reply = socket.call(event, data, timeout=10)
    assert not isinstance(reply, dict) or reply.get("ok", True), (event, reply)
    return reply


def disk_map(db_path, room):
    with closing(sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True)) as conn:
        record = conn.execute("SELECT data FROM rooms WHERE name = ?", (room,)).fetchone()
    return loads(record[0]).get("hollow", {}).get("run", {}).get("map") if record else None


def routes(layout):
    nodes = {node["id"]: node for row in layout["rows"] for node in row}

    def descend(node_id, path):
        node = nodes[node_id]
        if node["floor"] == 9:
            yield [*path, node]
        else:
            for key in node["next"]:
                yield from descend(key, [*path, node])

    for key in nodes[layout["current"]]["next"]:
        yield from descend(key, [])


def choose_route(layout):
    for path in routes(layout):
        kinds = [node["type"] for node in path]
        elite = [node["floor"] for node in path if node["type"] == "elite"]
        miasma = [node["floor"] for node in path if node["type"] == "miasma"]
        merchants = [node["floor"] for node in path if node["type"] == "merchant"]
        if "battle" not in kinds or len(elite) < 3 or len(miasma) < 2:
            continue
        for take in combinations(elite, 2):
            for pay in miasma:
                for merchant in merchants:
                    gains = {"battle": 15, "elite": 60, "miasma": 25}
                    special = dict.fromkeys(take, 30) | {pay: -10, merchant: -69}
                    balance = 0
                    for node in path:
                        balance += special.get(node["floor"], gains.get(node["type"], 0))
                        if balance < 0:
                            break
                    else:
                        # Budget for a rank II purchase, rest and the paid wish.
                        if balance >= 115:
                            return path, take, pay, merchant
    return None


def choose_map(session, socket, room, name, tier):
    state = api(session, "GET", "/load_room", params={"name": room})
    candidates = state["hollow"]["run"]["map_candidates"]
    assert candidates["tier"] == tier
    selection = next(card for card in candidates["maps"] if card["name"] == f"{PREFIX} {name}")
    call(socket, "hollow_choose_map", map_id=selection["map_id"], tier=tier)


def battle(socket, state, room, floor):
    def victory(row):
        run = row["hollow"]["run"]
        return next((event for event in reversed(run["log"]) if event["floor"] == floor and "outcome" in event), None)

    for _ in range(7):
        ready = wait_for(state, lambda row: row["battle_state"]["phase"] == "select")
        battle = ready["battle_state"]
        slots = [slot for slot in battle["slots"].values() if slot.get("status") == "ready"
                 and not slot.get("disabled") and not slot.get("target_only")]
        allies, enemies = ([slot["slot_id"] for slot in slots if slot["team"] == team]
                           for team in ("ally", "enemy"))
        assert allies and enemies
        for source, target, skill in ([(key, enemies[i % len(enemies)], "Ps-01") for i, key in enumerate(allies)]
                                      + [(key, allies[i % len(allies)], "E-00") for i, key in enumerate(enemies)]):
            call(socket, "battle_intent_commit", room_id=room, battle_id=battle["battle_id"], slot_id=source,
                 skill_id=skill, target={"type": "single_slot", "slot_id": target})
        socket.emit("battle_resolve_start", {"room_id": room})
        last_revision = None

        def pending(row):
            if row["combat_phase"] == "ready":
                return victory(row) is not None
            if row["round"] != ready["round"]:
                return True
            presentation = row["battle_state"]["resolve"].get("presentation", {})
            return presentation.get("status") == "playing" and presentation.get("revision") != last_revision

        while True:
            current = wait_for(state, pending)
            if current["combat_phase"] == "ready":
                assert victory(current)["outcome"] == "VICTORY"
                return current["hollow"]["run"]
            if current["round"] != ready["round"]:
                break
            presentation = current["battle_state"]["resolve"]["presentation"]
            last_revision = presentation["revision"]
            socket.emit("battle_resolve_flow_control", {
                "action": "next", "room_id": room, "battle_id": battle["battle_id"], "round": ready["round"],
                "expected_step_index": presentation["current_step_index"], "expected_revision": last_revision,
            })
    raise AssertionError("戦闘が7ラウンド以内に終わりません")


def offers(store):
    return "・".join(f"{line['card']['name'].removeprefix(PREFIX + ' ')}（{line['price']}）"
                    for line in store["stock"])


def cheapest(store, owned):
    return min((line for line in store["stock"] if line["relic_id"] not in owned),
               key=lambda line: line["price"])


def exercise(session, socket, db_path, owned):
    for _ in range(40):
        room = "核片確認 " + uuid4().hex[:8]
        api(session, "POST", "/api/hollow/rooms", json={"room_name": room})
        call(socket, "join_room", room=room)
        call(socket, "hollow_party_add_owned", owned_ids=owned)
        call(socket, "hollow_run_start")
        choose_map(session, socket, room, "鉄の坑道", 1)
        layout = wait_for(lambda: disk_map(db_path, room), bool)
        if route := choose_route(layout):
            break
        call(socket, "hollow_retreat")
    else:
        raise AssertionError("確認項目を1回の遠征で通れる地図が見つかりません")

    def state():
        return api(session, "GET", "/load_room", params={"name": room})

    def run():
        return state()["hollow"]["run"]

    def shop(action, floor, **data):
        return call(socket, "hollow_shop", action=action, floor=floor, **data)

    def open_store():
        return run()["current_event"]["shop"]

    path, take, pay, merchant = route
    rows = []
    boss = layout["rows"][10][0]
    for node in [*path, boss]:
        floor, kind = node["floor"], node["type"]
        before = run()
        call(socket, "hollow_select_node", node_id=node["id"], tier=1)
        if kind in ("battle", "elite", "boss"):
            result = battle(socket, state, room, floor)
            reward = result.get("reward")
            if kind == "battle":
                assert not reward and result["shards"] == before["shards"] + 15
                detail = "+15 通常勝利"
            else:
                assert reward
                wanted = floor in take or kind == "boss"
                key = next((key for key in reward["relic_ids"] if key not in result["relics"]), None) if wanted else None
                assert bool(key) == wanted
                reply = call(socket, "hollow_choose_reward", floor=floor, relic_id=key)
                amount = (60 if kind == "boss" else 30) * (1 if wanted else 2)
                assert reply["shards_gained"] == amount
                detail = f"+{amount} 遺物" if wanted else f"+{amount} 見送り"
        elif kind == "miasma":
            event = run()["current_event"]
            choice = next(index for index, row in enumerate(event["choices"])
                          if (row.get("cost_shards") if floor == pay else row["label"] == "水底の核片を拾う"))
            result = call(socket, "hollow_resolve_miasma", floor=floor, choice_index=choice)["event_result"]
            if floor == pay:
                assert result["cost_shards"] == 10
                detail = "−10 魔素だまりで支払い"
            else:
                assert result["gain"]["kind"] == "shards" and result["gain"]["value"] == 25
                detail = "+25 魔素だまりで取得"
        elif kind == "chest":
            call(socket, "hollow_resolve_chest", floor=floor, take=False)
            detail = "±0 宝箱を見送り"
        else:
            assert kind == "merchant"
            detail = "±0 店を退出"
            if floor == merchant:
                stock = open_store()
                item = cheapest(stock, before["relics"])
                shop("buy", floor, relic_id=item["relic_id"], rerolls=0)
                bought = run()
                rank = item["card"]["rank"]
                assert bought["shards"] == before["shards"] - item["price"]
                assert bought["mana_load"] == before["mana_load"] + 1 + rank
                shop("sell", floor, relic_id=item["relic_id"])
                sold = run()
                proceeds = item["price"] // 3
                assert sold["shards"] == bought["shards"] + proceeds and sold["mana_load"] == bought["mana_load"]
                shop("rest", floor)
                shop("reroll", floor, rerolls=0)
                new = open_store()
                assert new["rest_bought"] and new["rerolls"] == 1 and run()["shards"] == sold["shards"] - 35
                detail = (f"−{item['price']} 購入、+{proceeds} 売却、−25 休息、−10 リロール。"
                          f"品 {offers(stock)} → {offers(new)}。売却時の負荷 {bought['mana_load']}→{sold['mana_load']}")
            shop("leave", floor)
        after = run()
        rows.append((f"{floor}F", kind, detail, after["shards"], after["mana_load"]))
        if floor == 9:
            stock = open_store()
            item = cheapest(stock, after["relics"])
            shop("buy", 9, relic_id=item["relic_id"], rerolls=0)
            bought = run()
            assert bought["shards"] == after["shards"] - item["price"]
            assert bought["mana_load"] == after["mana_load"] + item["card"]["rank"]
            goal = "斬撃"

            def wish(first, second):
                materials = [{"relic_id": key} for key in (first, second)]
                return call(socket, "hollow_fuse_relics", floor=9, materials=materials, wish=goal)["result"]["relic_id"]

            assert run()["fusion"]["wish_cost"] == 0
            partner = next(key for key in after["relics"] if not call(
                socket, "hollow_preview_fusion", floor=9,
                materials=[{"relic_id": item["relic_id"]}, {"relic_id": key}],
            )["special"])
            crafted = wish(item["relic_id"], partner)
            assert run()["shards"] == bought["shards"] and run()["fusion"]["wish_cost"] == 40
            wish(crafted, next(key for key in after["relics"] if key != partner))
            assert run()["shards"] == bought["shards"] - 40
            shop("rest", 9)
            shop("leave", 9)
            closed = run()
            assert "fusion" not in closed and closed["current_event"]["resolved"] and closed["shards"] == bought["shards"] - 65
            rows.append(("9F 後", "ボス前の店",
                         f"−{item['price']} 購入し合成、祈念 0・−40、−25 休息。品 {offers(stock)}",
                         closed["shards"], closed["mana_load"]))

    town = run()["current_event"]
    assert town["type"] == "town" and town["resolved"] and "shop" not in town
    assert all(row["hp_after"] >= row["hp_before"] and row["mp_after"] >= row["mp_before"]
               for row in town["recovery"])
    choose_map(session, socket, room, "古い晶脈", 2)
    after = run()
    assert after["map"]["tier"] == 2
    rows.append(("10F 後", "町 → T2", "±0 全回復から次の地図へ", after["shards"], after["mana_load"]))
    call(socket, "hollow_retreat")
    assert "shards" not in run()
    return rows


def check(db_path):
    # Polling can batch more than 16 notifications when a real round resolves.
    Payload.max_decode_packets = 512
    with requests.Session() as session, requests.Session() as transport:
        api(session, "POST", "/api/register", json={"login_name": "ShardsCheck", "password": uuid4().hex})
        data = api(session, "GET", "/api/get_skill_data")["Ps-01"]["チャットパレット"]
        owned = []
        for index in range(3):
            char = {"name": f"冒険者{index + 1}", "commands": data,
                    "status": [{"label": key, "value": value, "max": value}
                               for key, value in (("HP", 500), ("MP", 100), ("FP", 100))],
                    "params": [{"label": "物理補正", "value": 500}, {"label": "出身", "value": 1}]}
            owned.append(api(session, "POST", "/api/owned_characters", json={"data": char})["character"]["id"])
        transport.cookies.update(session.cookies)
        socket = Client(http_session=transport, reconnection=False)
        socket.connect(BASE, transports=["polling"], wait_timeout=5)
        try:
            return exercise(session, socket, db_path, owned)
        finally:
            socket.disconnect()


@contextmanager
def disposable_db(db_dir):
    temp = TemporaryDirectory(prefix="pr35_22_", dir=db_dir)
    try:
        yield Path(temp.name) / "gemtrpg.db"
    finally:
        for attempt in range(20):
            try:
                temp.cleanup()
                break
            except PermissionError:
                if attempt == 19:
                    raise
                sleep(.25)


def main():
    # The CLI uses port 5000. Never operate on another running app.
    with socket.socket() as probe:
        if os.name == "nt":
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        probe.bind(("127.0.0.1", 5000))
    db_dir = ROOT / "_local/agent_db"
    db_dir.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, AI_AGENT="1", PYTHONUTF8="1")
    env.pop("GEMTRPG_DB", None)
    with disposable_db(db_dir) as db_path, TemporaryFile() as log:
        subprocess.run([sys.executable, "-m", "scripts.hollow_seed", "--db", str(db_path)],
                       env=env, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, check=True)
        process = subprocess.Popen([sys.executable, "app.py", "--db", str(db_path)], env=env, cwd=ROOT,
                                   stdout=log, stderr=subprocess.STDOUT,
                                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            def healthy():
                assert process.poll() is None, "確認用アプリが終了しました"
                try:
                    return requests.get(BASE + "/healthz", timeout=1).ok
                except requests.ConnectionError:
                    return False

            wait_for(healthy, bool, timeout=45)
            rows = check(db_path)
        except Exception:
            log.seek(0)
            print("\n".join(log.read().decode("utf-8", errors="replace").splitlines()[-30:]), file=sys.stderr)
            raise
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)
    print("| 階 | マス・場面 | 核片の増減 | 所持 | 魔力負荷 |")
    print("|---|---|---|---:|---:|")
    for row in rows:
        print("| " + " | ".join(map(str, row)) + " |")


if __name__ == "__main__":
    main()
