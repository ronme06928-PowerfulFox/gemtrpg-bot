"""試聴ページに流す1ラウンドを、本物のアプリで戦わせて記録する。

先に `python app.py --db _local/agent_db/<空のDB>.db` でアプリを起動しておき、リポジトリの一番上で
`python -m scripts.sound_lab.listen.record` を実行する。出目は毎回変わる。
"""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from manager.battle.barrier import BARRIER
from scripts.battle_board_check.formation import team
from scripts.battle_board_check.hand import start
from scripts.battle_board_check.pieces import change, open_room, states
from scripts.ui_room_night_proto.shots import ROOT, emit

OUT = Path(__file__).parent / "rounds"
CATALOG = json.loads((ROOT / "data/cache/skills_cache.json").read_text(encoding="utf-8"))
KEPT = ("デフォルト名称", "分類", "距離", "属性")  # 再生が読む技の項目

# 宣言は［使用者, 何回目の行動, 技, 相手, 相手の何回目の行動］。
ROUNDS = {
    "duels": {
        "title": "4対4　近接・遠隔・防御・回避・連撃・戦闘不能", "size": (4, 4), "actions": 2, "hp": {"enemy2": 12, "enemy1": 60},
        "acts": [("ally0", 0, "Ps-02", "enemy0", 0), ("enemy0", 0, "E-26", "ally0", 0),
                 ("ally1", 0, "Pb-02", "enemy1", 0), ("enemy1", 0, "D-00", "ally1", 0),
                 ("ally2", 0, "Pp-13", "enemy2", 0), ("enemy2", 0, "C-00", "enemy2", 0),
                 ("ally3", 0, "Ms-01", "enemy3", 0), ("enemy3", 0, "Mb-01", "ally3", 0),
                 ("ally0", 1, "Ps-04", "enemy1", 1), ("enemy1", 1, "C-00", "enemy1", 1),
                 ("ally1", 1, "D-01", "enemy0", 1), ("enemy0", 1, "Pp-03", "ally1", 1),
                 ("ally3", 1, "Mp-01", "enemy3", 1), ("enemy3", 1, "C-00", "enemy3", 1),
                 ("ally2", 1, "Pb-03", "enemy1", 1), ("enemy2", 1, "C-00", "enemy2", 1)],
    },
    "wide": {
        "title": "4対10　宝石の加護・広域・支援・召喚", "size": (4, 10), "actions": 1, "hp": {}, "gem": "ally0",
        "acts": [("ally0", 0, "E-30", "mass_individual", 0), ("ally1", 0, "E-11", "mass_summation", 0), ("ally2", 0, "E-25", "ally0", 0),
                 ("ally3", 0, "E-19", "enemy0", 0), ("enemy0", 0, "E-00", "ally3", 0), ("enemy1", 0, "E-00", "ally0", 0),
                 ("enemy2", 0, "Pp-03", "ally1", 0), *[(f"enemy{i}", 0, "C-00", f"enemy{i}", 0) for i in range(3, 10)]],
    },
    "long": {
        "title": "3対3　続く衝突・押し合い・吸収", "size": (3, 3), "actions": 1, "hp": {}, "barrier": {"enemy2": 60},
        "acts": [("ally0", 0, "Ps-04", "enemy0", 0), ("enemy0", 0, "Pb-04", "ally0", 0),
                 ("ally1", 0, "Ms-02", "enemy1", 0), ("enemy1", 0, "Mp-09", "ally1", 0),
                 ("ally2", 0, "Pp-13", "enemy2", 0), ("enemy2", 0, "C-00", "enemy2", 0)],
    },
    # 攻撃の種類を1つずつ。遠隔の魔法、遠隔の物理、近接の強力（ally2 の威力が3つとも18以上になるまで録り直す）、連撃のとどめの順。
    "arts": {
        "title": "4対3　攻撃の種類　遠隔・強力・とどめ", "size": (4, 3), "actions": 3, "hp": {"ally0": 40, "enemy0": 200, "enemy1": 200, "enemy2": 12},
        "params": {"ally0": {"敏捷": 180}, "ally1": {"敏捷": 120}, "ally2": {"敏捷": 60, "物理補正": 20}, "ally3": {"敏捷": 20},
                   **{f"enemy{i}": {"敏捷": 0, "行動回数": 1} for i in range(3)}},
        "acts": [*[("ally0", i, skill, f"enemy{i % 2}", 0) for i, skill in enumerate(("Ms-01", "Mb-01", "Mp-01"))],
                 *[("ally1", i, skill, f"enemy{i % 2}", 0) for i, skill in enumerate(("E-27", "Pb-03", "Pp-14"))],
                 *[("ally2", i, skill, f"enemy{i % 2}", 0) for i, skill in enumerate(("Ps-02", "Pb-02", "Pp-02"))],
                 ("ally3", 0, "Pp-13", "enemy0", 0), ("ally3", 1, "Ps-04", "enemy2", 0), ("ally3", 2, "C-00", "ally3", 2),
                 *[(f"enemy{i}", 0, "C-00", f"enemy{i}", 0) for i in range(3)]],
    },
}
STATE = """() => { const { declare, usableSkillIds, logs, battle_state, ...rest } = structuredClone(BattleStore.state);
  return rest; }"""


def record(page, base, plan):
    allies, enemies = plan["size"]
    people = team("ally", allies) + team("enemy", enemies)
    for char in people:
        skills = dict.fromkeys([skill for who, _, skill, *_ in plan["acts"] if who == char["id"]] + ["B-01"])
        hp = plan["hp"].get(char["id"], 40 if plan["actions"] > 1 else 200)
        char.update(hp=hp, maxHp=max(hp, 40), mp=20, maxMp=20, states=states(FP=9),
                    commands="\n".join(CATALOG[key]["チャットパレット"] for key in skills),
                    params=[{"label": label, "value": value} for label, value in
                            {"行動回数": plan["actions"], "敏捷": 5, **plan.get("params", {}).get(char["id"], {})}.items()])
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    start(page)
    key = page.evaluate("BattleStore.state.battle_id")
    slots = {(slot["actor_id"], slot["index_in_actor"]): slot["slot_id"] for slot in page.evaluate("Object.values(BattleStore.state.slots)")}
    if plan.get("gem"):
        page.locator("#dock-immediate-icon").click()
        page.locator(f'.supply-card[data-supply="{plan["gem"]}/B-01"]').click()
        page.locator(".supply-detail > button").click()
        page.wait_for_function("battleState.characters.find(c => c.id === 'ally0').mp === 15")
    for who, amount in plan.get("barrier", {}).items():
        change(page, who, BARRIER, amount)
    for actor, index, skill, target, foe in plan["acts"]:
        aim = {"type": target} if target.startswith("mass") else {"type": "single_slot", "slot_id": slots[target, foe]}
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": key, "slot_id": slots[actor, index], "skill_id": skill, "target": aim})
    expect(page.locator("#sr-resolve-confirm-btn")).to_be_enabled(timeout=20000)
    before = page.evaluate(STATE)
    page.locator("#sr-resolve-confirm-btn").click()
    page.wait_for_function("window.ResolveFlow.playing && ResolveFlow.startedAt !== null", timeout=30000)
    page.keyboard.press("Escape")
    page.wait_for_function("!window.ResolveFlow.playing", timeout=8000)
    after = page.evaluate(STATE)
    used = {skill for _, _, skill, *_ in plan["acts"]} | {"B-01"}
    return {"title": plan["title"], "before": before, "after": after,
            "skills": {key: {name: CATALOG[key].get(name, "") for name in KEPT} for key in sorted(used)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--only", choices=ROUNDS)
    args = parser.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        for name in [args.only] if args.only else ROUNDS:
            page = browser.new_context(base_url=args.base, viewport={"width": 1536, "height": 730}).new_page()
            page.set_default_timeout(12000)
            round_ = record(page, args.base, ROUNDS[name])
            path = OUT / f"{name}.json"
            path.write_text(json.dumps(round_, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
            trace = round_["after"]["resolveTrace"]
            print(name, len(path.read_bytes()) // 1024, "KB", [(row["kind"], row.get("attacker_actor_id")) for row in trace], flush=True)
        browser.close()


if __name__ == "__main__":
    main()
