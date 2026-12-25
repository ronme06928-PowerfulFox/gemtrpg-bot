"""戦闘の始まりから決着までの流れ（第42〜46回）を、実際の画面で確かめる。"""
import re
from playwright.sync_api import sync_playwright
from board_url import URL

HOOK = "stage.draw(current);"


def watch(page):
    """再生中の1枚を window.cur から読めるようにする。"""
    def html(route):
        res = route.fetch()
        text = res.text()
        assert text.count(HOOK) == 1
        route.fulfill(response=res, body=text.replace(HOOK, "window.cur=current;" + HOOK))
    page.route(re.compile(r"/\?party="), html)


def ready(page, query):
    page.goto(URL + "?party=" + query)
    page.wait_for_selector(".slot")
    page.wait_for_function("!document.body.inert")


def resolve(page):
    page.wait_for_function("!document.body.inert")
    page.evaluate("window.cur = null")
    page.click("#fill")
    page.click("#resolve")
    page.wait_for_function("window.cur")


def skip(page):
    """1回目で駒が帰る所へ、2回目で次のラウンドへ。"""
    page.keyboard.press("Escape")
    page.wait_for_function("cur.f >= cur.matches.at(-1).back || !document.body.classList.contains('resolving')")
    if page.locator("body.resolving").count():
        page.keyboard.press("Escape")


def opening(page):
    ready(page, "3")
    assert page.locator(".opening-title strong").all_inner_texts() == ["戦闘突入", "ROUND 1"]
    # 始まりの途中でも、押した操作がそのまま効く。
    page.locator(".unit.ally .slot").nth(1).click(force=True)
    assert not page.locator(".opening").count()
    assert page.evaluate("document.getAnimations().filter(a => a.effect.target?.matches('.portrait')).length") == 0
    resolve(page)
    skip(page)
    # 集計の窓を挟まず、次のラウンドの題字へ進む。
    page.wait_for_function("document.querySelector('.round').textContent.includes(' 2 ')")
    assert page.locator(".opening-title strong").all_inner_texts() == ["ROUND 2"]
    assert not page.locator("#report[open]").count()
    assert "マッチ" in page.locator("#log").text_content()
    page.wait_for_function("!document.querySelector('.opening')")
    page.emulate_media(reduced_motion="reduce")
    ready(page, "3")
    assert not page.locator(".opening").count()
    page.emulate_media(reduced_motion="no-preference")


def tour(page):
    """前後の対決へ送る。止めたままでも送れる。"""
    ready(page, "3")
    resolve(page)
    page.click("#pauseFilm")
    at = lambda: page.evaluate("({f:cur.f, i:cur.index, tops:[0,...cur.matches.map(m => m.back)]})")
    page.keyboard.press("ArrowRight")
    page.wait_for_function("cur.f >= cur.matches[0].back")
    now = at()
    assert abs(now["f"] - now["tops"][1]) < 1
    page.wait_for_timeout(120)
    assert at()["f"] == now["f"], "止めたまま送ると、その1枚で待つ"
    page.keyboard.press("ArrowRight")
    page.wait_for_function("cur.f >= cur.matches[1].back")
    page.click("#prevDuel")
    page.wait_for_function("cur.f < cur.matches[1].back")
    assert abs(at()["f"] - now["tops"][1]) < 1
    page.keyboard.press("Space")
    page.wait_for_function("cur.f > cur.matches[0].back + 20")
    for _ in range(40):
        if not page.locator("#nextDuel").is_enabled():
            break
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(40)
    page.wait_for_function("document.querySelector('.round').textContent.includes(' 2 ')")


def closing(page):
    """決着まで続け、戦闘終結の演出と、その後の盤面を見る。"""
    ready(page, "2")
    for turn in range(1, 30):
        resolve(page)
        skip(page)
        page.wait_for_function("""n => document.querySelector('.round').textContent.includes(' '+n+' ')
            || document.querySelector('.conclusion')""", arg=turn+1)
        if page.locator("body.settled").count():
            break
    assert page.evaluate("""() => [...document.querySelectorAll('.unit')].every(u =>
        u.classList.contains('fallen') === (u.querySelector('.hp span').dataset.n === '0'))""")
    won = page.locator(".conclusion.victory").count()
    assert page.locator(".conclusion strong").inner_text() == ("VICTORY" if won else "DEFEAT")
    assert page.locator(".conclusion small").inner_text() == ("戦闘勝利" if won else "戦闘敗北")
    assert page.locator(".conclusion .spark").count() == (26 if won else 0)
    page.wait_for_timeout(3000)
    assert page.locator(".conclusion").count(), "4.2秒は読める"
    page.wait_for_function("!document.querySelector('.conclusion')")
    assert page.locator("body.settled").count() and not page.locator("#report[open]").count()
    page.click("#restart")
    page.wait_for_function("document.querySelector('.round').textContent.includes(' 1 ')")
    assert not page.locator("body.settled").count()


def quiet(page):
    """対決の間、背後の駒は動かず、二人に重なる駒は見えない。"""
    ready(page, "6")
    page.select_option("#filmRate", "3", force=True) if page.locator("#filmRate").is_visible() else None
    resolve(page)
    page.evaluate("document.querySelector('#filmRate').value = '3'")
    bad = page.evaluate("""() => new Promise(ok => {
        const bad = [], homes = cur.world.map(p => [...p])
        const look = () => {
            const s = cur, run = s.f > s.match.contact && s.f < s.match.back
            if (run) for (const a of s.actors.slice(2)) {
                for (const b of s.actors.slice(0,2)) {
                    const h = (a.h+b.h)/2, near = Math.abs(a.x-b.x)/h < .24 && Math.abs(a.ground-b.ground)/h < .3
                    const seen = +getComputedStyle(document.querySelectorAll('.portrait')[a.key]).opacity
                    if (near && seen > .12) bad.push([Math.round(s.f),a.key,b.key,seen])
                }
                const m = s.match
                if (Math.hypot(s.world[a.key][0]-m.before[a.key][0],s.world[a.key][1]-m.before[a.key][1]) > .01) bad.push(['動いた',a.key])
            }
            s.f > s.matches.at(-1).back || bad.length > 4 ? ok(bad) : requestAnimationFrame(look)
        }
        look()
    })""")
    assert not bad, bad


def homeward(page):
    """駒が帰る間に画面も戻り、着いたら止まらずに次のラウンドへ移る。"""
    ready(page, "3")
    resolve(page)
    page.keyboard.press("Escape")
    page.wait_for_selector("body.returning")
    page.evaluate("""() => {
        window.log = []
        const top = s => document.querySelector(s).getBoundingClientRect().top
        const look = () => {
            const round = document.querySelector('.round').textContent.includes(' 2 '), t = performance.now()
            const figures = [...document.querySelectorAll('.portrait img')].map(c => { const r = c.getBoundingClientRect(); return [r.x+r.width/2,r.bottom] })
            log.push({ t,round,figures,header:top('body > header'),tray:top('#tray'),stats:+getComputedStyle(document.querySelector('.stats')).opacity,
                hidden:getComputedStyle(document.querySelector('.stats')).visibility })
            round && t-log.find(x => x.round).t > 1500 ? window.over = 1 : requestAnimationFrame(look)
        }
        look()
    }""")
    page.wait_for_function("window.over")
    log = page.evaluate("log")
    i = next(k for k, x in enumerate(log) if x["round"])
    before, after = log[i-1], log[i]
    # 切り替わりの前後で、上の帯も駒も同じ所にいる。
    assert abs(before["header"]) < 1 and abs(after["header"]) < 1, (before["header"], after["header"])
    shift = max(abs(a-b) for p, q in zip(before["figures"], after["figures"]) for a, b in zip(p, q))
    assert shift < 2, shift
    # 駒が止まってから次のラウンドまで待たせない。
    still = next(x["t"] for x in log if max(abs(a-b) for p, q in zip(x["figures"], before["figures"]) for a, b in zip(p, q)) < 1.5)
    assert after["t"]-still < 330, after["t"]-still
    # 足元の情報は途中の濃さを通り、手札は後から上がる。
    assert after["stats"] < .3 and any(.3 < x["stats"] < .8 for x in log[i:]), [round(x["stats"], 2) for x in log[i:i+20]]
    assert after["tray"] > log[-1]["tray"]+60, (after["tray"], log[-1]["tray"])
    assert not page.locator("body.returning, .afterglow").count()
    # 決着したラウンドでは、道具を戻さない。
    ready(page, "2")
    page.evaluate("new MutationObserver(() => { if (document.body.classList.contains('returning')) window.back = 1 }).observe(document.body,{attributes:true})")
    for turn in range(1, 30):
        page.evaluate("window.back = 0")
        resolve(page)
        skip(page)
        page.wait_for_function("""n => document.querySelector('.round').textContent.includes(' '+n+' ')
            || document.querySelector('.conclusion')""", arg=turn+1)
        if page.locator("body.settled").count():
            break
        assert page.evaluate("window.back")
    assert not page.evaluate("window.back")


if __name__ == "__main__":
    import sys
    parts = dict(opening=opening, tour=tour, closing=closing, quiet=quiet, homeward=homeward)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for name in sys.argv[1:] or parts:
            page = browser.new_page(viewport=dict(width=1280, height=720))
            page.set_default_timeout(9000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            watch(page)
            parts[name](page)
            assert not errors, errors
            print(name, "OK", flush=True)
            page.close()
        browser.close()
