"""本物のアプリで、解決の再生を確かめて撮る（計画73 73-7・73-8）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
import json

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.formation import VIEWS, team
from scripts.battle_board_check.hand import FIRST, join, start
from scripts.battle_board_check.pieces import OUT, open_room
from scripts.ui_room_night_proto.shots import ROOT, emit

LIGHT = False
SKILLS = ("Ps-01", "E-00", "Ms-09", "Pp-03")
CATALOG = json.loads((ROOT / "data/cache/skills_cache.json").read_text(encoding="utf-8"))
# 広域-個別・広域-合算・味方への支援・召喚と、宝石の加護・自身への技。
ACTS = {"ally0": ("E-30", "mass_individual"), "ally1": ("E-11", "mass_summation"), "ally2": ("E-25", "ally0"), "ally3": ("E-19", "enemy0"),
        "enemy0": ("E-00", "ally3"), "enemy1": ("E-00", "ally0"), "enemy2": ("Pp-03", "ally1"), "enemy3": ("C-00", "enemy3")}
# 付与・解除・名前のある効果が、使用時・マッチ勝利時・的中時に起きる組み合わせ。
TEXTS = {"ally0": ("Ms-04", "enemy0"), "ally1": ("Pb-05", "enemy1"), "ally2": ("Ps-14", "enemy2"), "ally3": ("Mb-09", "enemy1"),
         "enemy0": ("Ms-10", "ally3"), "enemy1": ("C-00", "enemy1"), "enemy2": ("Pb-02", "ally2"), "enemy3": ("C-00", "enemy3")}
FLOW = """() => { const f = window.ResolveFlow, p = f.playing ? BattleStore.state.resolvePresentation : null;
  return p && f.startedAt !== null ? {step: p.current_step_index, elapsed: f.elapsed, length: f.length,
    film: !!document.getElementById('duel-film'), paused: !!p.paused_at, total: f.steps.length, broken: !f.reel} : null; }"""
# 駒の見た目が、再生の前と同じに戻っている。
TIDY = """() => [...document.querySelectorAll('.piece-portrait')].every(el => !el.getAttribute('style'))
  && !document.querySelector('.duel-layer, .is-dueling, #battle-replay, .fx-root')
  && document.querySelector('.slot-badge-container, .piece-info') !== null"""
SHOWN = "Object.fromEntries([...document.querySelectorAll('.map-token')].map(el => [el.dataset.id, el.querySelector('.piece-hp .piece-number').textContent]))"
FRAMES = """seconds => new Promise(done => { const start = performance.now(); let last = start; const gaps = [];
  requestAnimationFrame(function step(now) { gaps.push(now - last); last = now;
    if (now - start < seconds * 1000 && window.ResolveFlow.playing) return requestAnimationFrame(step);
    gaps.sort((a, b) => a - b); done([Math.round(1000 * gaps.length / (now - start)), Math.round(gaps[Math.floor(gaps.length * .95)])]); }); })"""


def battle(page, base, count, extra=(), **state):
    """count 対 count の戦闘を始める。extra は手札に足す技のチャットパレット。"""
    people = team("ally", count) + team("enemy", count)
    for char in people:
        char.update(mp=12, maxMp=12, commands="\n".join([*FIRST, *extra]))
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp", **state)
    start(page)
    return room


def declare(page, room):
    """全員が向かいの相手を狙って宣言する。"""
    key = page.evaluate("BattleStore.state.battle_id")
    slots = page.evaluate("Object.values(BattleStore.state.slots)")
    for n, slot in enumerate(slots):
        side, number = slot["actor_id"].rstrip("0123456789"), slot["actor_id"].lstrip("alyenm")
        foe = ("enemy" if side == "ally" else "ally") + number
        target = next(s["slot_id"] for s in slots if s["actor_id"] == foe and s["index_in_actor"] == slot["index_in_actor"])
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": key, "slot_id": slot["slot_id"],
                                            "skill_id": SKILLS[n % len(SKILLS)], "target": {"type": "single_slot", "slot_id": target}})
    expect(page.locator("#sr-resolve-confirm-btn")).to_be_enabled(timeout=20000)


def begin(page):
    page.locator("#sr-resolve-confirm-btn").click()
    page.wait_for_function(f"({FLOW})()", timeout=30000)


def wait_step(who, step, elapsed=0):
    who.wait_for_function(f"([step, ms]) => {{ const now = ({FLOW})(); return !now || now.step > step || (now.step === step && now.elapsed >= ms); }}",
                          arg=[step, elapsed], timeout=20000)


def both(browser, base, errors):
    """GMとプレイヤーの2台で、止める・送る・飛ばす・途中参加・大きさの変更。"""
    page = opened(browser, base, errors)
    room = battle(page, base, 3)
    guest = join(browser, base, room, page, "ally0")
    guest.on("pageerror", lambda error: errors.append(error.stack))
    declare(page, room)
    begin(page)
    guest.wait_for_function(f"({FLOW})()", timeout=20000)
    expect(guest.locator("#battle-replay")).to_contain_text("進行：GM")
    expect(guest.locator('#battle-replay button:not([hidden])')).to_have_count(0)
    expect(page.locator("#battle-replay button:not([hidden])")).to_have_count(4)
    logs = "() => [...document.querySelectorAll('#visual-log-area .log-line')].filter(el => /match/.test(el.className)).length"
    assert page.evaluate(logs) == 0, "結果の記録が先に出ている"

    # 止めると、2台とも同じ時刻の絵で止まる。
    wait_step(page, 0, 2600)
    page.keyboard.press(" ")
    guest.wait_for_function(f"({FLOW})()?.paused")
    page.wait_for_timeout(300)
    first, second = page.evaluate(FLOW), guest.evaluate(FLOW)
    assert first["paused"] and abs(first["elapsed"] - second["elapsed"]) < 1, (first, second)
    expect(guest.locator("#battle-replay")).to_contain_text("停止中")
    for who, name in ((page, "gm"), (guest, "player")):
        who.screenshot(path=OUT / f"duel-pause-{name}.png")
    # 止めたまま大きさを変えても、同じ時刻のまま組み直す。
    guest.set_viewport_size({"width": 1024, "height": 670})
    guest.wait_for_timeout(400)
    guest.screenshot(path=OUT / "duel-pause-small.png")
    assert guest.evaluate(FLOW)["elapsed"] == second["elapsed"]

    page.locator("#battle-replay [name=next]").click()
    guest.wait_for_function(f"({FLOW})().step === 1")
    assert page.evaluate(logs) == 1 and guest.evaluate(FLOW)["paused"]
    page.locator("#battle-replay [name=prev]").click()
    guest.wait_for_function(f"({FLOW})().step === 0")
    page.locator("#battle-replay [name=toggle]").click()
    guest.wait_for_function(f"!({FLOW})().paused")

    # 途中で入り直した人は、今の時刻から見る。HPはラウンドの始めの値から始まる。
    guest.reload()
    guest.wait_for_function("window.socket?.connected")
    if not guest.evaluate("window.BattleStore?.state?.battle_id"):
        guest.evaluate("name => joinRoom(name, null, {role: 'Player', gmPin: ''})", room)
    guest.wait_for_function(f"({FLOW})()?.film", timeout=20000)
    guest.wait_for_timeout(300)
    first, second = page.evaluate(FLOW), guest.evaluate(FLOW)
    assert first["step"] == second["step"] and abs(first["elapsed"] - second["elapsed"]) < 700, (first, second)
    opening = "Object.fromEntries(Object.entries(window.ResolveFlow.opening).map(([id, hp]) => [id, String(hp)]))"
    assert page.evaluate(opening) == guest.evaluate(opening) == guest.evaluate(SHOWN)

    page.keyboard.press("Escape")
    for who in (page, guest):
        who.wait_for_function("!window.ResolveFlow.playing", timeout=8000)
        who.wait_for_timeout(900)
        assert who.evaluate(TIDY), "駒が元に戻っていない"
    page.screenshot(path=OUT / "duel-after.png")
    lines = page.evaluate(logs)
    assert lines == 6, lines
    hp = "Object.fromEntries(battleState.characters.filter(c => c.hp > 0).map(c => [c.id, String(c.hp)]))"
    for who in (page, guest):
        assert who.evaluate(hp) == who.evaluate(SHOWN), "盤面のHPが結果と違う"
    print("2台の再生 合格", flush=True)


def scenes(browser, base, errors):
    """4対10で、宝石の加護・広域・支援・自身への技・召喚を1ラウンドに並べる。"""
    page = opened(browser, base, errors)
    people = team("ally", 4) + team("enemy", 10)
    for char in people:
        skill = ACTS.get(char["id"], ("C-00",))[0]
        char.update(hp=200, maxHp=200, mp=12, maxMp=20, commands="\n".join(CATALOG[key]["チャットパレット"] for key in dict.fromkeys((skill, "B-01"))),
                    params=[{"label": "行動回数", "value": 1}, {"label": "敏捷", "value": 5}])
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    start(page)
    key = page.evaluate("BattleStore.state.battle_id")
    slots = {slot["actor_id"]: slot["slot_id"] for slot in page.evaluate("Object.values(BattleStore.state.slots)")}

    def commit(actor, skill, target):
        aim = {"type": target} if target.startswith("mass") else {"type": "single_slot", "slot_id": slots[target]}
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": key, "slot_id": slots[actor], "skill_id": skill, "target": aim})

    page.locator("#dock-immediate-icon").click()
    page.locator('.supply-card[data-supply="ally0/B-01"]').click()
    page.locator(".supply-detail > button").click()
    page.wait_for_function("battleState.characters.find(c => c.id === 'ally0').mp === 7")
    for actor in slots:
        commit(actor, *ACTS.get(actor, ("C-00", actor)))
    expect(page.locator("#sr-resolve-confirm-btn")).to_be_enabled(timeout=20000)
    begin(page)
    page.keyboard.press(" ")
    page.wait_for_function(f"({FLOW})()?.paused")
    rows = page.evaluate("""() => ResolveFlow.steps.map(({ index, row }) => ({ index, kind: row.kind, answered: !!row.exchange?.defender,
      me: row.attacker_actor_id, range: ResolveFlow.reel.ranges.get(index) }))""")
    assert rows[0]["kind"] == "gem_blessing_prelude", rows[0]
    print("段", len(rows), "全体", round(rows[-1]["range"][1] / 60, 1), "秒", flush=True)
    page.evaluate("cancelAnimationFrame(ResolveFlow.frame)")  # 止めた画面で、好きな時刻の絵を描かせる
    shown = {}
    for n, row in enumerate(rows):
        name = f"{row['kind']}-{row['me'] or ''}{'-answered' if row['answered'] else ''}"
        if shown.setdefault(name, n) != n and not (row["kind"] == "mass_individual" and n == shown[name] + 1):
            continue
        first, last = row["range"]
        for part in (.3, .55, .7):
            page.evaluate("f => ResolveFlow.reel.draw(f)", first + (last - first) * part)
            page.screenshot(path=OUT / f"{'light' if LIGHT else 'scene'}-{n:02}-{name}-{int(part * 100)}.jpg", type="jpeg", quality=70)
    assert {row["kind"] for row in rows} >= {"mass_individual", "mass_summation", "one_sided", "clash"}, rows
    page.keyboard.press("Escape")
    page.wait_for_function("!window.ResolveFlow.playing", timeout=8000)
    page.wait_for_timeout(900)
    assert page.evaluate(TIDY), "駒が元に戻っていない"
    alive = page.evaluate("Object.fromEntries(battleState.characters.filter(c => c.hp > 0).map(c => [c.id, String(c.hp)]))")
    assert alive == page.evaluate(SHOWN) and len(set(alive) - set(slots)) == 1, "召喚された人がいない"
    print("広域・支援・召喚・宝石の加護 合格", flush=True)


def texts(browser, base, errors):
    """発動順の帯・数字・足元の状態を、出そろった時刻で撮る。"""
    page = opened(browser, base, errors)
    people = team("ally", 4) + team("enemy", 4)
    for char in people:
        char.update(hp=60, maxHp=60, mp=12, maxMp=20, commands=CATALOG[TEXTS[char["id"]][0]]["チャットパレット"],
                    states=[{"name": "FP", "value": 9}],
                    # 先に破裂を付けてから、破裂爆発を起こす。
                    params=[{"label": "行動回数", "value": 1}, {"label": "敏捷", "value": 40 if char["id"] == "ally3" else 5}])
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    start(page)
    key = page.evaluate("BattleStore.state.battle_id")
    slots = {slot["actor_id"]: slot["slot_id"] for slot in page.evaluate("Object.values(BattleStore.state.slots)")}
    for actor, (skill, target) in TEXTS.items():
        emit(page, "battle_intent_commit", {"room_id": room, "battle_id": key, "slot_id": slots[actor], "skill_id": skill,
                                            "target": {"type": "single_slot", "slot_id": slots[target]}})
    expect(page.locator("#sr-resolve-confirm-btn")).to_be_enabled(timeout=20000)
    begin(page)
    page.keyboard.press(" ")
    page.wait_for_function(f"({FLOW})()?.paused")
    page.evaluate("cancelAnimationFrame(ResolveFlow.frame)")
    rows = page.evaluate("""() => ResolveFlow.steps.map(({ index, row }) => ({ index, skill: row.outcome_payload?.skill_id, range: ResolveFlow.reel.ranges.get(index),
      told: [...row.exchange.opening.events, ...row.exchange.events].filter(e => e.type === 'buff' || e.name).map(e => [e.type, e.name, e.timing ?? '']) }))""")
    for n, row in enumerate(rows):
        print(row["skill"], row["told"], flush=True)
        last = min(row["range"][1], page.evaluate("ResolveFlow.reel.reform") - 46)  # 最後の段は、駒が帰る前
        for before in (60, 34, 12):
            page.evaluate("f => ResolveFlow.reel.draw(f)", last - before)
            page.screenshot(path=OUT / f"text-{n}-{row['skill']}-{before}.jpg", type="jpeg", quality=75)
    told = {(kind, name) for row in rows for kind, name, _ in row["told"]}
    # ほかの効果は、マッチの出目しだいで起きないことがある。
    assert told >= {("buff", "減速"), ("damage", "破裂爆発")}, told
    page.keyboard.press("Escape")
    page.wait_for_function("!window.ResolveFlow.playing", timeout=8000)
    print("文字 合格", flush=True)


def arrivals(browser, base, errors):
    """ラウンドの変わり目に出る人・消える人・絵が替わる人が、動いて見える。"""
    page = opened(browser, base, errors)
    battle(page, base, 2)
    moving = """() => Object.fromEntries([...document.querySelectorAll('#game-map .map-token')].map(el => [el.dataset.id ?? 'left',
      [el, el.querySelector('.piece-portrait')].flatMap(node => node.getAnimations().map(a => a.effect.getTiming().duration))]))"""
    page.evaluate("""() => { const state = structuredClone(BattleStore.state), people = state.characters, at = id => people.find(c => c.id === id);
      people.push({ ...at('ally1'), id: 'helper', name: '援軍', is_summoned: true, post: at('ally1').post });
      Object.assign(at('ally1'), { hp: 0, post: null });
      Object.assign(at('enemy0'), { image: at('ally0').image, imageOriginal: at('ally0').imageOriginal });
      BattleStore.setState(state); }""")
    page.wait_for_function(f"({moving})().helper?.length && ({moving})().left?.length", timeout=3000)
    page.wait_for_timeout(1000)
    now = page.evaluate(moving)
    assert sorted(now) == ["ally0", "enemy0", "enemy1", "helper"] and not any(now.values()), now
    print("出入り 合格", flush=True)


def speed(browser, base, errors, count, tag):
    page = opened(browser, base, errors)
    room = battle(page, base, count)
    declare(page, room)
    begin(page)
    wait_step(page, 0, 300)
    fps, slow = page.evaluate(FRAMES, 14)
    page.screenshot(path=OUT / f"duel-speed-{tag}{count}.png")
    print(f"{count}対{count} {tag} 平均{fps}FPS 遅い方から5% {slow}ms", flush=True)
    return fps


def opened(browser, base, errors):
    width, height = VIEWS[-1 if LIGHT else 0]
    page = browser.new_context(base_url=base, viewport={"width": width, "height": height}, device_scale_factor=1.25).new_page()
    if LIGHT:
        page.add_init_script("localStorage.setItem('motion_fx_level', 'light')")
    page.set_default_timeout(12000)
    page.on("pageerror", lambda error: errors.append(error.stack))
    page.on("console", lambda message: message.type == "error" and errors.append(message.text))
    return page


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--only", choices=("both", "scenes", "texts", "arrivals", "speed"))
    parser.add_argument("--no-gpu", action="store_true")
    parser.add_argument("--count", type=int, default=6)
    parser.add_argument("--light", action="store_true", help="小さい画面と「軽め」で流す")
    args = parser.parse_args()
    global LIGHT
    LIGHT = args.light
    OUT.mkdir(parents=True, exist_ok=True)
    errors, fps = [], 60
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--disable-gpu"] if args.no_gpu else [])
        if args.only in (None, "both"):
            both(browser, args.base, errors)
        if args.only in (None, "scenes"):
            scenes(browser, args.base, errors)
        if args.only in (None, "texts"):
            texts(browser, args.base, errors)
        if args.only in (None, "arrivals"):
            arrivals(browser, args.base, errors)
        if args.only in (None, "speed"):
            fps = speed(browser, args.base, errors, args.count, "GPUなし " if args.no_gpu else "")
        browser.close()
    assert not errors, errors
    assert fps >= 40, fps
    print("合格", OUT)


if __name__ == "__main__":
    main()
