"""動画に流す1ラウンドを、本物のアプリで戦わせて記録する（計画54 N3）。

出目を台本の値に固定し、空のDBでアプリを起動して記録し、終わったら止めてDBも消す。リポジトリの一番上で実行する。
    python typst_manual/動画/scripts/record-round.py
"""
import json
import os
import random
import runpy
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "typst_manual/動画/01_1ラウンドの流れ/round.json"
DB = ROOT / "_local/agent_db/video-round.db"
PORT = 5000
DICE = {(4, 7): 6, (3, 6): 4, (1, 5): 5, (1, 4): 2}  # 速度範囲と威力のダイス。（下限, 上限）→ 台本の出目
SKILL = "Ps-00"
KEPT = ("デフォルト名称", "分類", "距離", "属性")  # 再生が読む技の項目
STATE = "() => { const { declare, usableSkillIds, logs, battle_state, ...rest } = structuredClone(BattleStore.state); return rest; }"


def serve():
    real = random.randint
    random.randint = lambda low, high: DICE.get((low, high)) or real(low, high)
    sys.argv = ["app.py", "--db", str(DB)]
    runpy.run_path(str(ROOT / "app.py"), run_name="__main__")


def alive():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/healthz", timeout=1):
            return True
    except OSError:
        return False


def fight(page, base):
    from playwright.sync_api import expect
    from scripts.battle_board_check.hand import SKILLS, start
    from scripts.battle_board_check.pieces import HERO, WOLF, actor, open_room, states
    from scripts.ui_room_night_proto.shots import emit

    def person(key, side, name, image, hp, mp, agility, power):
        params = {"行動回数": 1, "敏捷": agility, "物理補正": power}
        return actor(key, side, 0, name, image, states=states(FP=0), commands=SKILLS[SKILL]["チャットパレット"],
                     params=[{"label": label, "value": value} for label, value in params.items()]) | {"hp": hp, "maxHp": hp, "mp": mp, "maxMp": mp}

    people = [person("ally0", "ally", "味方", HERO, 100, 10, 13, 3), person("enemy0", "enemy", "敵", WOLF, 30, 6, 7, 2)]
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    start(page)
    key = page.evaluate("BattleStore.state.battle_id")
    slots = {slot["actor_id"]: slot["slot_id"] for slot in page.evaluate("Object.values(BattleStore.state.slots)")}
    for me, foe in (("ally0", "enemy0"), ("enemy0", "ally0")):
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": key, "slot_id": slots[me], "skill_id": SKILL,
                                            "target": {"type": "single_slot", "slot_id": slots[foe]}})
    expect(page.locator("#sr-resolve-confirm-btn")).to_be_enabled(timeout=20000)
    before = page.evaluate(STATE)
    page.locator("#sr-resolve-confirm-btn").click()
    page.wait_for_function("window.ResolveFlow.playing && ResolveFlow.startedAt !== null", timeout=30000)
    page.keyboard.press("Escape")
    page.wait_for_function("!window.ResolveFlow.playing", timeout=8000)
    page.wait_for_function("BattleStore.state.phase === 'round_end'", timeout=8000)
    after = page.evaluate(STATE)
    return {"before": before, "after": after, "skills": {SKILL: {name: SKILLS[SKILL].get(name, "") for name in KEPT}}}


def check(round_):
    """台本の数値どおりでなければ、記録を残さない。"""
    def fp(char):
        return next(state["value"] for state in char["states"] if state["name"] == "FP")
    speeds = {slot["actor_id"]: slot["initiative"] for slot in round_["before"]["slots"].values()}
    ends = {char["id"]: (char["hp"], fp(char)) for char in round_["after"]["characters"]}
    clash = next(event for event in round_["after"]["resolveTrace"][0]["exchange"]["events"] if event["type"] == "clash")
    assert speeds == {"ally0": 6, "enemy0": 4}, speeds
    assert ends == {"ally0": (100, 3), "enemy0": (21, 2)}, ends
    print("速度", speeds, "終わりのHPとFP", ends, "衝突", {key: value for key, value in clash.items() if not isinstance(value, dict)})


def main():
    from playwright.sync_api import sync_playwright
    assert not alive(), f"ポート{PORT}で別のアプリが動いている"
    DB.parent.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen([sys.executable, "-X", "utf8", __file__, "serve"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        until = time.time() + 60
        while not alive():
            assert server.poll() is None and time.time() < until, "アプリが起動しない"
            time.sleep(.5)
        base = f"http://127.0.0.1:{PORT}"
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            page = browser.new_context(base_url=base, viewport={"width": 1280, "height": 720}).new_page()
            page.set_default_timeout(15000)
            round_ = fight(page, base)
            browser.close()
        check(round_)
        OUT.write_text(json.dumps(round_, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
        print(OUT.name, len(OUT.read_bytes()) // 1024, "KB")
    finally:
        server.terminate()
        server.wait()
        for path in DB.parent.glob(f"{DB.name}*"):
            path.unlink()


if __name__ == "__main__":
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    serve() if sys.argv[1:] == ["serve"] else main()
