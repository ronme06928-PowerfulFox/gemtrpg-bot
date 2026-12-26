"""本物のアプリで、戦闘とラウンドの始まり・終結・再生の音を確かめて撮る（計画73 73-9）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse
from collections import Counter

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.duel import begin, declare
from scripts.battle_board_check.formation import team
from scripts.battle_board_check.hand import FIRST, join
from scripts.battle_board_check.pieces import OUT, open_room
from scripts.ui_room_night_proto.shots import emit

# 出た題字と、鳴らした音を覚える。
WATCH = """() => { window.titles = []; window.sounds = [];
  new MutationObserver(rows => rows.forEach(row => row.addedNodes.forEach(el => el.classList?.contains('opening-title') && titles.push(el.textContent))))
    .observe(document.getElementById('map-viewport'), {childList: true, subtree: true});
  const play = SoundFx.playNamed;
  SoundFx.playNamed = (name, at, how) => { const stop = play(name, at, how);
    sounds.push([name, ResolveFlow.playing ? ResolveFlow.current.index : null, Math.round(at), !!stop]); return stop; }; }"""
# 動きを止めて、始まってからの時刻を決めて撮る。
SEEK = """ms => { window.held ??= document.getAnimations().filter(a => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation));
  for (const a of held) { a.pause(); a.currentTime = ms; } }"""
PLAY = """() => { for (const a of held) a.currentTime >= a.effect.getComputedTiming().endTime ? a.finish() : a.play(); window.held = null; }"""
PLAIN = """() => !document.querySelector('.battle-opening') && [...document.querySelectorAll('.map-token, .map-token *, #action-dock, #battle-bar, #battle-hand')]
  .every(el => !el.getAnimations().some(a => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)))"""


def titles(page):
    return page.evaluate("titles.splice(0)")


def shoot(page, tag, times):
    page.wait_for_selector(".battle-opening", state="attached")
    for ms in times:
        page.evaluate(SEEK, ms)
        page.screenshot(path=OUT / f"opening-{tag}-{ms}.png")
    page.evaluate(PLAY)


def round_start(page):
    emit(page, "request_new_round", {})


def flow(browser, base, errors, light):
    """突入・ラウンド・つなぎ直し・リセット・飛ばす・決着。"""
    tag = "light" if light else "full"
    page = opened(browser, base, errors, light)
    people = team("ally", 4) + team("enemy", 4)
    for char in people:
        char.update(mp=12, maxMp=12, commands="\n".join(FIRST))
    # 探索の位置も渡しておく。無いと、切り替えた時に置く処理が続いて、次の知らせが遅れる。
    places = {char["id"]: {"x": 80 * i, "y": 0, "scale": 1} for i, char in enumerate(people)}
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp",
                     exploration={"backgroundImage": None, "tachie_locations": places})
    guest = join(browser, base, room, page, "ally0")
    guest.on("pageerror", lambda error: errors.append(error.stack))
    for who in (page, guest):
        who.evaluate(WATCH)

    emit(page, "request_combat_enter", {})
    shoot(page, f"enter-{tag}", (300, 700, 1100, 1800))
    for who in (page, guest):
        who.wait_for_function(PLAIN)
        assert titles(who) == ["戦闘突入"], "突入の題字"
    round_start(page)
    shoot(page, f"round-{tag}", (300, 600, 900))
    for who in (page, guest):
        who.wait_for_function(PLAIN)
        assert titles(who) == ["ROUND 1"], "ラウンドの題字"
    page.screenshot(path=OUT / f"opening-after-{tag}.png")

    # つなぎ直して入り直しても流さない。
    guest.context.add_init_script("""new MutationObserver(rows => rows.forEach(row => row.addedNodes.forEach(el =>
      el.classList?.contains('opening-title') && (window.early ??= []).push(el.textContent)))).observe(document, {childList: true, subtree: true});""")
    with guest.expect_navigation():
        guest.evaluate("() => { socket.disconnect(); socket.connect(); }")   # アプリがページを作り直し、同じ部屋へ戻る
    guest.wait_for_function("window.BattleStore?.state?.battle_id")
    guest.locator(".app-loading").wait_for(state="hidden")
    guest.evaluate(WATCH)
    guest.wait_for_timeout(1000)
    assert guest.evaluate("[...(window.early ?? []), ...titles]") == [] and guest.evaluate(PLAIN), "入り直し"

    # リセットの後は ROUND 1 から。押すと、その場で普段の盤面になる。
    emit(page, "request_reset_battle", {"mode": "status", "options": {}})
    page.wait_for_function("BattleStore.state.round === 0")
    round_start(page)
    guest.wait_for_selector(".battle-opening", state="attached")
    guest.mouse.click(640, 20)
    assert guest.evaluate(PLAIN), "押しても終わらない"
    page.wait_for_function(PLAIN)
    assert (titles(page), titles(guest)) == (["ROUND 1"], ["ROUND 1"]), "リセットの後"

    # 探索の画面にいる間に始まったラウンドは、戻っても流さない。
    declare(page, room)
    # 始める権限のない人が押しても、断られたら宣言の姿へ戻る。
    guest.locator("#sr-resolve-confirm-btn").click()
    guest.wait_for_function("BattleStore.state.battleError && !document.querySelector('.is-resolving')")
    expect(guest.locator("#sr-resolve-confirm-btn")).to_be_enabled()
    assert guest.evaluate(PLAIN) and guest.evaluate("getComputedStyle(document.getElementById('game-map')).scale") == "none", "断られた後"
    begin(page)
    assert guest.evaluate("sounds.filter(([name]) => name === 'resolve').length") == 2, "ほかの人の画面で鳴らない"
    page.keyboard.press("Escape")
    page.wait_for_function("!window.ResolveFlow.playing && BattleStore.state.phase === 'round_end'", timeout=30000)
    expect(guest.locator(".hand-actor")).to_be_hidden()   # 次のラウンドまで宣言へ戻らない
    emit(page, "request_change_mode", {"mode": "exploration"})
    page.wait_for_function("BattleStore.state.mode === 'exploration'")
    round_start(page)
    page.wait_for_timeout(500)
    emit(page, "request_change_mode", {"mode": "battle"})
    page.wait_for_function("BattleStore.state.mode === 'battle'")
    page.wait_for_timeout(1500)
    assert (titles(page), titles(guest)) == ([], []), "探索から戻った時"

    # 終結。押すと閉じ、準備中の盤面へ戻る。
    emit(page, "request_combat_conclude", {"outcome": "VICTORY" if not light else "DEFEAT"})
    card = page.locator(".combat-conclusion-result__card")
    expect(card).to_be_visible()
    page.wait_for_timeout(500)
    page.screenshot(path=OUT / f"opening-result-{tag}.png")
    page.keyboard.press("Enter")
    expect(card).to_have_count(0)
    guest.locator(".combat-conclusion-result").click()
    expect(guest.locator(".combat-conclusion-result")).to_have_count(0)
    assert (titles(page), titles(guest)) == ([], []) and page.evaluate(PLAIN), "決着した後"
    print(f"始まりと終わり（{tag}） 合格", flush=True)


def sound(browser, base, errors):
    """最後まで再生し、音が段の中で1回ずつ、実際に鳴ること。"""
    page = opened(browser, base, errors, False)
    people = team("ally", 2) + team("enemy", 2)
    for char in people:
        char.update(mp=12, maxMp=12, commands="\n".join(FIRST))
    room = open_room(page, base, people, battle_map_data={"background_image": ""}, battle_mode="pvp")
    page.mouse.click(640, 20)   # 音を出す許可
    page.wait_for_timeout(500)
    page.evaluate(WATCH)
    emit(page, "request_combat_enter", {})
    round_start(page)
    page.wait_for_selector(".slot-badge", state="attached")
    declare(page, room)
    begin(page)
    page.wait_for_function("!window.ResolveFlow.playing", timeout=90000)
    heard = page.evaluate("sounds")
    names = Counter(name for name, *_ in heard)
    print("鳴らした音", dict(names))
    ready = page.evaluate("Object.keys(SoundFx.effectSources)")
    silent = {name for name, _, _, played in heard if not played and name in ready}
    assert not silent, silent
    assert names["roll"] and names["cut"] + names["blow"] + names["thrust"], names
    assert len({(name, step, at // 40) for name, step, at, _ in heard if name in ("cut", "blow", "thrust")}) == names["cut"] + names["blow"] + names["thrust"], "同じ打で2回鳴った"
    print("音 合格", flush=True)


def opened(browser, base, errors, light):
    width, height = (1024, 670) if light else (1280, 720)
    page = browser.new_context(base_url=base, viewport={"width": width, "height": height}, device_scale_factor=1.25).new_page()
    if light:
        page.add_init_script("localStorage.setItem('motion_fx_level', 'light')")
    page.set_default_timeout(12000)
    page.on("pageerror", lambda error: errors.append(error.stack))
    page.on("console", lambda message: message.type == "error" and errors.append(message.text))
    return page


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--only", choices=("flow", "light", "sound"))
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        if args.only in (None, "flow"):
            flow(browser, args.base, errors, False)
        if args.only in (None, "light"):
            flow(browser, args.base, errors, True)
        if args.only in (None, "sound"):
            sound(browser, args.base, errors)
        browser.close()
    assert not errors, errors
    print("合格", OUT)


if __name__ == "__main__":
    main()
