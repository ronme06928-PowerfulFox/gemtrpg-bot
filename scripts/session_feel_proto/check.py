"""試作の自己検査。部分ごとに別のブラウザで並行に回す。

使い方: python scripts/session_feel_proto/check.py [部分の名前 ...]
"""
import json
from pathlib import Path
import random
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

PAGE = (Path(__file__).resolve().parents[2] / "_local/session_feel_proto/index.html").as_uri()
KEEP = """([t, name]) => { lab.at(t); const c = document.getElementById('stage'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, k = new Uint8Array(d.length/20)
  for (let i = 0; i < k.length; i++) k[i] = d[i*20 + i%3]; (window.kept ??= {})[name] = k }"""
# 影と階調の丸めで1〜2の差は出る。見て分かる差だけを数える。
FAR = "([a, b]) => { let n = 0; kept[a].forEach((v, i) => { if (Math.abs(v - kept[b][i]) > 8) n++ }); return n }"
CONTRAST = """() => {
  const lum = c => { const a = c.map(v => { v /= 255; return v <= .03928 ? v/12.92 : ((v + .055)/1.055)**2.4 }); return .2126*a[0] + .7152*a[1] + .0722*a[2] }
  const rgb = s => s.match(/[\\d.]+/g).map(Number), out = []
  for (const e of document.querySelectorAll('header *, aside *, footer *')) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || !e.offsetParent || e.closest(':disabled') || e.tagName === 'OPTION') continue
    let b = e; while (b && (rgb(getComputedStyle(b).backgroundColor)[3] ?? 1) === 0) b = b.parentElement
    const [x, y] = [lum(rgb(getComputedStyle(e).color)), lum(rgb(getComputedStyle(b).backgroundColor))].sort((p, q) => q - p), r = (x + .05)/(y + .05)
    if (r < 4.5) out.push([e.textContent.trim().slice(0, 16), +r.toFixed(2)])
  }
  return out }"""
FIT = """() => { const p = document.getElementById('panel'), a = document.querySelector('aside').getBoundingClientRect(), out = []
  if (p.scrollHeight > p.clientHeight + 1) out.push('操作の欄が' + (p.scrollHeight - p.clientHeight) + 'px 隠れる')
  if (document.documentElement.scrollWidth > innerWidth) out.push('page wider')
  for (const e of document.querySelectorAll('header button, header select, aside button, aside select, aside input, footer button')) { const r = e.getBoundingClientRect(); if (e.offsetParent && (r.right > innerWidth + 1 || r.left < -1 || (e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON'))) out.push(e.textContent.trim().slice(0, 14)) }
  return out }"""


def opened(p, width=1280, height=720, args=(), **more):
    browser = p.chromium.launch(channel="chrome", args=list(args))
    page = browser.new_page(viewport=dict(width=width, height=height), **more)
    page.problems = []
    page.on("pageerror", lambda e: page.problems.append(str(e)))
    page.on("console", lambda m: page.problems.append(m.text) if m.type == "error" else None)
    page.goto(PAGE)
    page.wait_for_function("document.body.dataset.ready", timeout=10000)
    return page


def rewind(p):
    """同じ時刻なら、進めても戻しても同じ絵になる。"""
    # 画素を読むと途中で描画の装置が替わり、縁が変わる。最初から同じ装置に固定する。
    page = opened(p, 960, 600, ["--disable-accelerated-2d-canvas"])
    end = page.evaluate("lab.end()")
    times = [round(end * i / 40 + .013, 3) for i in range(40)]
    for t in times:
        page.evaluate(KEEP, [t, f"a{t}"])
    order = random.Random(3).sample(times, len(times))
    for t in order:
        page.evaluate(KEEP, [t, f"b{t}"])
    wrong = {t: n for t in times if (n := page.evaluate(FAR, [f"a{t}", f"b{t}"]))}
    assert not wrong, wrong
    assert sum(page.evaluate(FAR, [f"a{x}", f"a{y}"]) > 0 for x, y in zip(times, times[1:])) > 33
    return f"{len(times)}時刻が一致（{end:.0f}秒の通し）", page.problems


def calm(p):
    """軽め・動きを減らす設定でも、長さと情報は同じで、待機中は動かない。"""
    page = opened(p, reduced_motion="reduce")
    assert page.evaluate("lab.prefs.fx") == "soft"
    soft = page.evaluate("lab.end()")
    page.evaluate("lab.prefs.fx = 'bold'")
    assert page.evaluate("lab.end()") == soft
    page.evaluate("lab.prefs.fx = 'soft'")
    for t in (4, 4.7, 5.4):
        page.evaluate(KEEP, [t, str(t)])
    assert not page.evaluate(FAR, ["4", "4.7"]) and not page.evaluate(FAR, ["4", "5.4"])
    return "軽めは待機中に静止、長さは派手と同じ", page.problems


def layout(p, *sizes):
    """画面の幅を変えても、操作が切れず、文字の濃さが足りる。"""
    page = opened(p, *sizes[0])
    found = {}
    states = {"探索GM": "", "依頼": "act:ask", "手がかり": "act:clue", "戦闘": "act:ambush", "地図": "act:map", "魔素だまり": "act:down:0"}
    for size in sizes:
        page.set_viewport_size(dict(width=size[0], height=size[1]))
        page.reload()
        page.wait_for_function("document.body.dataset.ready")
        for name, act in states.items():
            if act == "act:map":
                page.reload()
                page.wait_for_function("document.body.dataset.ready")
            if act:
                page.click(f'[data-act="{act[4:]}"]')
                settle(page)
            if name == "依頼":
                bad = page.evaluate(FIT) + page.evaluate(CONTRAST)
                page.click('[data-act="unask"]')
            else:
                bad = page.evaluate(FIT) + page.evaluate(CONTRAST)
            if name == "手がかり":
                page.click('[data-act="close"]')
            if bad:
                found[f"{size[0]} {name}"] = bad
    assert not found, json.dumps(found, ensure_ascii=False, indent=1)
    return f"{len(sizes)}つの幅×6場面で切れ・薄い文字なし", page.problems


def settle(page):
    for _ in range(40):
        if page.evaluate("!lab.clip"):
            return
        page.click("#skip")
    raise AssertionError("演出が終わらない")


def walkthrough(p):
    """GMとプレイヤーの操作を、画面のボタンとキーだけで最後まで進める。"""
    page = opened(p)
    act = lambda name: (page.click(f'[data-act="{name}"]'), settle(page))
    state = lambda expr: page.evaluate("lab.state." + expr)
    page.select_option("#speaker", "ryuka")
    page.fill("#words", "<b>急ごう</b>")
    page.press("#words", "Enter")
    settle(page)
    assert state("speech.text") == "<b>急ごう</b>" and page.locator("#log b b").count() == 0
    for name in ("quake", "dark", "dark", "spot", "scene:road", "askall"):
        act(name)
    assert len(state("ask.ids")) == 3
    act("roll")
    assert len(state("roll.results")) == 3
    # プレイヤーは自分への依頼だけ振れる。
    act("pick:kai")
    act("ask")
    page.select_option("#role", "player")
    assert page.locator('[data-act="roll"]').count() == 0
    page.select_option("#role", "gm")
    act("unask")
    act("pick:mirei")
    act("ask")
    page.select_option("#role", "player")
    page.focus('[data-act="roll"]')
    page.keyboard.press("Enter")
    settle(page)
    assert state("roll.ids[0]") == "mirei"
    page.evaluate("document.activeElement.blur()")
    page.keyboard.press("2")
    assert page.evaluate("lab.reacts.length") == 1
    page.select_option("#role", "gm")
    for name in ("clue", "close", "ambush", "hit:light", "hit:heavy", "victory"):
        act(name)
    assert state("foes.length") == 0 and state("title.name") == "星見の街道"
    for name in ("map", "pin:1", "down:0", "choice:0"):
        act(name)
    assert state("ask.skill") == "対話"
    act("roll")
    if state("roll.results[0].success"):
        act("relic")
        assert state("load") == 17
    act("back")
    for name in ("down:0", "back", "down:0", "ambush", "hit:light", "hit:heavy", "victory", "back", "tier", "end", "reset"):
        act(name)
    assert state("screen") == "stage"
    return "発言から遠征の記録まで通過", page.problems


def manners(p):
    """順を外した操作でも、演出と記録が黙って消えない。"""
    page = opened(p)
    state = lambda expr: page.evaluate("lab.state." + expr)
    log = lambda: page.inner_text("#log")

    def say(who, words):
        page.select_option("#speaker", who)
        page.fill("#words", words)
        page.press("#words", "Enter")

    # 話し手の選択と、依頼の欄の入力は残る。
    page.fill("#target", "12")
    say("kai", "ひとつ")
    say("ryuka", "ふたつ")
    say("mirei", "みっつ")
    assert page.evaluate("lab.talks.length") == 2 and page.input_value("#speaker") == "mirei"
    assert page.input_value("#target") == "12"
    settle(page)
    page.wait_for_function("!lab.state.speech", timeout=9000)
    # 依頼中の発言では依頼が残り、場面が替わると取り消しが残る。
    page.check("#hidden")
    page.click('[data-act="ask"]')
    settle(page)
    say("kai", "頼んだ")
    assert state("ask.target") == 12
    page.click('[data-act="scene:ruin"]')
    settle(page)
    assert "判定依頼を取り消し" in log()
    # 非公開の結果は GM だけが読める。
    page.click('[data-act="ask"]')
    settle(page)
    page.click('[data-act="roll"]')
    settle(page)
    assert "非公開・" not in log() and "・非公開" in log()
    page.select_option("#role", "player")
    assert "・非公開" not in log() and "目標 12" not in log()
    page.select_option("#role", "gm")
    # 同じボタンの二度押しと、途中の発言で演出を飛ばさない。
    page.dblclick('[data-act="ambush"]')
    assert page.evaluate("lab.clip.name") == "戦闘突入"
    settle(page)
    assert log().count("戦闘突入") == 1
    page.dblclick('[data-act="hit:light"]')
    say("kai", "いけ")
    assert page.evaluate("lab.clip.name") == "火花" and page.evaluate("lab.talks.length") == 1
    settle(page)
    page.click('[data-act="hit:heavy"]')
    settle(page)
    page.click('[data-act="victory"]')
    settle(page)
    # 遺物を受け取るまでは戻れない。
    page.click('[data-act="map"]')
    settle(page)
    say("", "風が鳴る")
    say("mirei", "下から声がする")
    assert {"", "mirei"} <= set(page.evaluate("lab.talks.map(q => q.id)"))
    page.click('[data-act="down:0"]')
    settle(page)
    assert page.locator('[data-act="back"]').count() == 0
    page.click('[data-act="choice:2"]')
    settle(page)
    assert page.locator('[data-act^="choice"]').count() == 0 and page.locator('[data-act="back"]').count() == 1
    # 通し再生を見ても、操作していた場面へ戻れる。
    page.click("#play")
    page.click('[data-act="resume"]')
    assert state("map.floor") == 4 and "風が鳴る" in log()
    return "発言・二度押し・取り消し・非公開・遺物・再生からの復帰", page.problems


def mash(p):
    """連打しても止まらず、状態が壊れない。"""
    page = opened(p, 1100, 700)
    pick = random.Random(8)
    for i in range(120):
        buttons = page.query_selector_all("#panel button:enabled, #skip, #tour")
        try:
            pick.choice(buttons).click(timeout=1500, no_wait_after=True)
        except Exception as error:  # 押す直前に描き直された場合だけ見送る。
            if "detached" not in str(error) and "not attached" not in str(error):
                raise
    if page.evaluate("!!lab.line"):
        page.click("#tour")
    settle(page)
    return "120回の連打", page.problems


def speed(p):
    """実際のコマの間隔。60コマ/秒（16.7ms）を保てているか。"""
    page = opened(p, 1920, 1080)
    rows = page.evaluate("""async () => { const out = []
      for (const t of [4, 28, 56, 64, 77, 97, 118]) { const name = lab.at(t), gaps = []; document.getElementById('play').click()
        let q; for (let i = 0; i < 45; i++) { const n = await new Promise(requestAnimationFrame); if (i > 8) gaps.push(n - q); q = n }
        document.getElementById('play').click(); gaps.sort((a, b) => a - b); out.push([name, gaps[Math.floor(gaps.length*.9)]]) }
      return out }""")
    slow = max(v for _, v in rows)
    assert slow < 34, rows
    return "90%点 " + "、".join(f"{n} {v:.0f}ms" for n, v in rows), page.problems


PARTS = dict(rewind=rewind, calm=calm, narrow=lambda p: layout(p, (1024, 640), (1280, 720)), wide=lambda p: layout(p, (1440, 900), (1920, 1080)), walkthrough=walkthrough, manners=manners, mash=mash, speed=speed)


def main():
    names = sys.argv[1:]
    if len(names) == 1:
        with sync_playwright() as p:
            message, problems = PARTS[names[0]](p)
            assert not problems, problems
            print(names[0], "OK", message)
        return
    began = time.time()
    # 描画時間は、ほかの検査と重ねずに最後に測る。
    todo = [n for n in names or PARTS if n != "speed"]
    jobs = [subprocess.Popen([sys.executable, "-X", "utf8", __file__, n]) for n in todo]
    failed = [n for n, j in zip(todo, jobs) if j.wait()]
    if not names or "speed" in names:
        failed += ["speed"] * bool(subprocess.call([sys.executable, "-X", "utf8", __file__, "speed"]))
    print("失敗: " + "、".join(failed) if failed else "すべて成功", f"{time.time() - began:.0f}秒")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
