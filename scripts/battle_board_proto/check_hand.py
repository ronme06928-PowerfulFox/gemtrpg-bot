"""計画73 第15回の敵の矢印の切り替え・広い状態の一覧と、第14回の大きく寄るキャラ詳細と、第13回の人物へ寄るキャラ詳細・速い視点移動と、第12回の拡大と視点移動・ドラッグ中の敵の技の札と文字送りと、第11回までの技の札・情報・立ち絵の大きさ・手札の置き方・陣形・手札の3つの形をローカルのChromeで操作する。

python scripts/battle_board_proto/check_hand.py [撮影の出力先]
"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

PAGE = Path(__file__).resolve().parents[2] / "_local/battle_board_proto/hand.html"
SIZES = [(1280, 720), (1600, 900), (1920, 1080)]
PARTIES = [(2, 2), (4, 4), (6, 6), (4, 6)]

LAYOUT_OK = """() => {
  const board = document.querySelector('#board').getBoundingClientRect()
  // 奥行きの陣形では立ち絵だけが重なる。速度と情報の枠どうしは離す。
  const units = [...document.querySelectorAll('.unit')].map(e => e.getBoundingClientRect())
  const huds = [...document.querySelectorAll('.unit')].map(u => [u.querySelector('.slots'), u.querySelector('.stats')].map(e => e.getBoundingClientRect()))
  const inside = units.every(r => r.left >= board.left && r.right <= board.right + .5 && r.top >= board.top && r.bottom <= board.bottom + .5)
  const away = (a,b) => a.right + 11.5 <= b.left || b.right + 11.5 <= a.left || a.bottom + 11.5 <= b.top || b.bottom + 11.5 <= a.top
  const apart = huds.every((h,i) => huds.every((k,j) => i === j || h.every(a => k.every(b => away(a,b)))))
  const reachable = [...document.querySelectorAll('#units .slot')].every(b => {
    const r = b.getBoundingClientRect()
    return b.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2))
  })
  // 盤面に重ねる手札のときは、情報の札が手札の見える高さにかからない。
  const tray = document.querySelector('#tray').getBoundingClientRect()
  const over = document.body.dataset.tray === 'over' && document.body.dataset.hand === 'fan'
  const clearOfHand = !over || huds.every(h => h[1].bottom <= tray.top + 20.5)
  return { inside, apart, reachable, clearOfHand, scroll: document.documentElement.scrollWidth <= innerWidth,
    portrait: Math.min(...[...document.querySelectorAll('.portrait')].map(e => e.offsetHeight)) }
}"""


def mode(page, name):
    page.click(f'#modes [data-hand="{name}"]')


def choose(page, name, value):
    """見比べの小窓の切り替えを、小窓を開かずに選ぶ。"""
    page.eval_on_selector(f"#{name}", "(e, v) => { e.value = v; e.dispatchEvent(new Event('change')) }", value)


def party(page, allies, enemies):
    page.select_option("#allyCount", str(allies))
    page.select_option("#enemyCount", str(enemies))


def slot(page, n):
    return page.locator(f'#units [data-slot="{n}"]')


def camera(page):
    """#scene の変形から倍率と位置を読む。"""
    return page.evaluate("""() => {
      const m = new DOMMatrix(getComputedStyle(document.querySelector('#scene')).transform)
      return { s: m.a, x: m.e, y: m.f, level: document.querySelector('#zoomLevel').textContent }
    }""")


EMPTY = """() => {
  // 盤面の中で、何もない点（速度・情報・ボタンの外）を探す。
  const b = document.querySelector('#board').getBoundingClientRect()
  for (let y = b.top + 120; y < b.top + 320; y += 16) for (let x = b.left + 200; x < b.right - 200; x += 16) {
    const e = document.elementFromPoint(x, y)
    if (e && (e.id === 'units' || e.id === 'board' || e.id === 'paths')) return [x, y]
  }
  return null
}"""


def progress(page):
    return page.inner_text("#progress").split(" / ")[0]


def check(page, shots):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(PAGE.as_uri())
    page.wait_for_selector(".unit")
    page.set_default_timeout(4000)

    for width, height in SIZES:
        page.set_viewport_size(dict(width=width, height=height))
        for style in ["depth", "tier"]:
            choose(page, "formation", style)
            for name in ["fan", "chain", "book"]:
                mode(page, name)
                for allies, enemies in PARTIES:
                    party(page, allies, enemies)
                    result = page.evaluate(LAYOUT_OK)
                    key = (width, height, style, name, allies, enemies)
                    assert all(result[k] for k in ["inside", "apart", "reachable", "clearOfHand", "scroll"]), (key, result)
                    assert result["portrait"] >= 70, (key, result)
                    if shots and allies == enemies == 6 and (style == "depth" or name == "fan"):
                        page.screenshot(path=str(shots / f"{style}_{name}_{width}.png"))
        choose(page, "formation", "depth")
        # 第10回：立ち絵の大きさ・情報の札・手札の置き方の組み合わせ（扇）。
        mode(page, "fan")
        for size in ["tiny", "small", "medium", "large"]:
            choose(page, "size", size)
            for info in ["plain", "card", "band"]:
                choose(page, "info", info)
                for tray in ["over", "band"]:
                    choose(page, "trayStyle", tray)
                    for allies, enemies in [(6, 6), (4, 6), (2, 2)]:
                        party(page, allies, enemies)
                        result = page.evaluate(LAYOUT_OK)
                        key = (width, height, size, info, tray, allies, enemies)
                        assert all(result[k] for k in ["inside", "apart", "reachable", "clearOfHand", "scroll"]), (key, result)
                        assert result["portrait"] >= 70, (key, result)
                        if shots and allies == enemies == 6 and info == "plain":
                            page.screenshot(path=str(shots / f"v10_{size}_{tray}_{width}.png"))
        choose(page, "size", "tiny")
        choose(page, "info", "plain")
        choose(page, "trayStyle", "over")
    assert not errors, errors

    page.set_viewport_size(dict(width=1600, height=900))
    party(page, 6, 6)

    # 扇：選んだ人物の札だけ。触れた札はその場で大きくなって手札の上に浮かぶ。技→対象で確定する。
    mode(page, "fan")
    assert "リュカ" in page.inner_text(".actor")
    page.hover('.fan [data-skill="S-002"]')
    page.wait_for_function("() => { const r = document.querySelector('#zoom'); return !r.hidden && !r.getAnimations().length }")
    assert "月影斬り" in page.inner_text("#zoom") and "再使用" in page.inner_text("#zoom")
    assert page.evaluate("""() => {
      const z = document.querySelector('#zoom').getBoundingClientRect(), c = document.querySelector('.fan [data-skill="S-002"]').getBoundingClientRect()
      return z.width >= 300 && z.bottom <= c.top + 1 && z.top >= 46 && z.left >= 60 && z.right <= innerWidth
    }""")
    if shots:
        page.screenshot(path=str(shots / "fan_hover.png"))
    # 札の上のホイールで効果の行が流れる。手札から離れると閉じる。
    page.mouse.wheel(0, 300)
    assert page.eval_on_selector("#zoom .page-lines", "e => e.scrollTop > 0 || e.scrollHeight <= e.clientHeight")
    page.mouse.move(5, 300)
    assert page.is_hidden("#zoom")
    # 札を押すとその技を選ぶ。
    page.click('.fan [data-skill="S-003"]')
    assert page.is_hidden("#zoom") and "切り返し" in page.inner_text("#hint")
    page.click("#clear")
    page.click('.fan [data-skill="S-001"]')
    assert "対象の速度を押す" in page.inner_text("#hint")
    slot(page, 7).click()
    assert progress(page) == "1"
    page.click('.fan nav [data-fan-cat="魔法"]')
    assert all(c == "魔法" for c in page.eval_on_selector_all(".fan .mini", "e => e.map(c => c.dataset.category)"))
    slot(page, 4).click()
    assert "ミレイ" in page.inner_text(".actor")

    # 速度に触れると、宣言済みの技の札が下の角に出る。マッチの組は左右の両方と「マッチ」。
    slot(page, 7).hover()
    assert page.is_visible("#sideFoe") and "リュカ" in page.inner_text("#sideFoe footer")
    assert page.is_visible("#sideAlly") and "横振り" in page.inner_text("#sideAlly") and page.is_visible("#clash")
    if shots:
        page.screenshot(path=str(shots / "clash_hover.png"))
    slot(page, 8).hover()
    assert page.is_visible("#sideAlly") and page.is_visible("#sideFoe")
    slot(page, 12).hover()
    assert page.is_hidden("#sideAlly") and page.is_hidden("#sideFoe") and page.is_hidden("#clash")
    slot(page, 22).hover()
    assert page.is_visible("#sideFoe") and page.is_hidden("#sideAlly")
    assert page.evaluate("""() => {
      const s = document.querySelector('#sideFoe').getBoundingClientRect(), b = document.querySelector('#units [data-slot="22"]').getBoundingClientRect()
      return s.top >= b.bottom || s.left >= b.right || s.right <= b.left
    }""")
    page.mouse.move(5, 300)
    assert page.is_hidden("#sideFoe")

    # 速度の鎖：味方の速度を速い順に並べ、列の候補から選ぶ。
    mode(page, "chain")
    heads = page.eval_on_selector_all(".link", "e => e.map(c => +c.dataset.link)")
    assert heads == sorted(heads, reverse=True) and len(heads) == 12
    page.hover('[data-link="5"] .chip >> nth=0')
    assert page.is_visible("#zoom")
    if shots:
        page.screenshot(path=str(shots / "chain_hover.png"))
    page.click('[data-link="5"] [data-skill="S-001"]')
    slot(page, 3).click()
    assert progress(page) == "2"
    assert "番兵" in page.inner_text('[data-link="5"]')
    page.click('[data-more="24"]')
    assert page.is_visible("#library") and "ガルド" in page.inner_text("#library header")
    page.click('#library [data-lib-cat="防御"]')
    assert all(c == "防御" for c in page.eval_on_selector_all("#library .mini", "e => e.map(c => c.dataset.category)"))
    page.keyboard.press("Escape")
    assert page.is_hidden("#library")

    # 駒から開く本：速度を押した人物の横に開き、その人物を覆わない。
    mode(page, "book")
    assert page.is_hidden("#tray")
    slot(page, 4).click()
    assert page.is_visible("#book")
    assert page.evaluate("""() => {
      const b = document.querySelector('#book').getBoundingClientRect()
      const r = document.querySelector('#units [data-slot="4"]').closest('.unit').getBoundingClientRect()
      return r.right <= b.left || r.left >= b.right
    }""")
    page.hover('#book [data-skill="S-002"]')
    assert "月影斬り" in page.inner_text("#book .reader")
    if shots:
        page.screenshot(path=str(shots / "book_open.png"))
    page.click('#book [data-skill="S-002"]')
    assert page.is_hidden("#book")
    slot(page, 6).click()
    assert progress(page) == "3"

    # 対象を先に選ぶと、本は対象に合う技を先頭に並べる。
    slot(page, 1).drag_to(slot(page, 11))
    assert page.is_visible("#book")
    first = page.eval_on_selector("#book .row", "e => e.dataset.skill")
    page.click(f'#book [data-skill="{first}"]')
    assert progress(page) == "4"

    # 第15回：敵の矢印は盤面の切り替えで「触れた時」と「全部」。マッチの組はどちらでも黄色の両矢印。
    mode(page, "fan")
    foes = lambda: page.eval_on_selector_all("#paths g.foe", "e => e.length")
    assert page.get_attribute('#foeArrows [data-foes="hover"]', "aria-checked") == "true" and foes() == 0
    slot(page, 11).hover()
    assert foes() == 1
    page.mouse.move(5, 300)
    page.click('#foeArrows [data-foes="all"]')
    assert foes() >= 6
    page.click('#foeArrows [data-foes="hover"]')
    assert foes() == 0

    # 第12回：拡大と視点移動。ホイールはポインターの位置を中心に、1〜2.5倍。速度と情報の大きさは変えない。
    mode(page, "fan")
    assert page.eval_on_selector("#size", "e => e.value") == "tiny"
    assert camera(page)["level"] == "100%" and page.is_disabled("#zoomFit")
    before = page.evaluate("() => [document.querySelector('.portrait').offsetHeight, document.querySelector('.slot').offsetWidth, document.querySelector('.stats').offsetHeight]")
    page.mouse.move(1100, 420)
    for _ in range(3):
        page.mouse.wheel(0, -200)
    page.wait_for_timeout(100)
    cam = camera(page)
    after = page.evaluate("() => [document.querySelector('.portrait').offsetHeight, document.querySelector('.slot').offsetWidth, document.querySelector('.stats').offsetHeight]")
    assert cam["s"] > 1.5 and after[0] > before[0]*1.4 and after[1:] == before[1:], (cam, before, after)
    for _ in range(10):
        page.mouse.wheel(0, -400)
    page.wait_for_timeout(100)
    cam = camera(page)
    assert abs(cam["s"] - 2.5) < .01 and cam["level"] == "250%" and page.is_disabled("#zoomIn")
    if shots:
        page.screenshot(path=str(shots / "zoom.png"))
    # 何もない所のドラッグで視点が動き、盤面の外へは出ない。
    point = page.evaluate(EMPTY)
    assert point, "何もない点が見つからない"
    page.mouse.move(*point)
    page.mouse.down()
    page.mouse.move(point[0] + 5000, point[1] + 5000, steps=8)
    page.mouse.up()
    cam = camera(page)
    assert abs(cam["x"]) < .5 and abs(cam["y"]) < .5, cam
    page.mouse.move(*point)
    page.mouse.down()
    page.mouse.move(point[0] - 5000, point[1] - 5000, steps=8)
    page.mouse.up()
    cam = camera(page)
    w, h = page.evaluate("() => [document.querySelector('#board').clientWidth, document.querySelector('#board').clientHeight - parseFloat(getComputedStyle(document.querySelector('#board')).getPropertyValue('--reserve'))]")
    assert abs(cam["x"] - w*(1 - 2.5)) < 1 and abs(cam["y"] - h*(1 - 2.5)) < 1, (cam, w, h)
    assert page.is_hidden("#detail")
    page.click("#zoomOut")
    assert camera(page)["level"] == "200%"
    page.click("#zoomFit")
    assert camera(page)["level"] == "100%"
    # 拡大中にドラッグで狙うとき、見えている範囲の端へ寄せると、その方向へ視点が動く。
    page.click("#zoomIn")
    page.click("#zoomIn")
    page.click("#zoomIn")
    left = camera(page)
    visible = page.evaluate("""() => [...document.querySelectorAll('#units .unit.ally .slot')].map(b => b.getBoundingClientRect())
      .filter(r => r.left > 140 && r.right < innerWidth - 140 && r.top > 120).map(r => [r.x + r.width/2, r.y + r.height/2])""")
    assert visible, "拡大中に見える味方の速度がない"
    page.mouse.move(*visible[0])
    page.mouse.down()
    page.mouse.move(visible[0][0] + 30, visible[0][1], steps=3)
    page.mouse.move(page.viewport_size["width"] - 8, visible[0][1], steps=6)
    page.wait_for_timeout(500)
    moved = camera(page)
    page.keyboard.press("Escape")
    page.mouse.up()
    assert moved["x"] < left["x"] - 40, (left, moved)
    assert "中止" in page.inner_text("#hint")
    page.click("#zoomFit")

    # ドラッグ中に敵の速度へ来ると、その敵の技の札をポインターと反対側の下の角に出す。長い効果は自動で送る。
    a, b = slot(page, 8).bounding_box(), slot(page, 7).bounding_box()
    page.mouse.move(a["x"] + 16, a["y"] + 16)
    page.mouse.down()
    page.mouse.move(b["x"] + 16, b["y"] + 16, steps=10)
    assert page.is_visible("#sideFoe") and "月影斬り" in page.inner_text("#sideFoe") and page.is_hidden("#sideAlly")
    assert page.is_visible("#clash")
    # 札はポインターと反対側に出し、狙っている速度にかけない。効果の行は縦に十分な高さを取る（第13回）。
    assert page.evaluate("""() => {
      const s = document.querySelector('#sideFoe').getBoundingClientRect(), t = document.querySelector('#units [data-slot="7"]').getBoundingClientRect()
      return s.right < t.left && document.querySelector('#sideFoe .page-lines').clientHeight >= 260
    }""")
    page.wait_for_timeout(2400)
    assert page.eval_on_selector("#sideFoe .page-lines", "e => e.scrollTop > 0")
    if shots:
        page.screenshot(path=str(shots / "drag_foe.png"))
    # ドラッグで盤面の文字が範囲選択されない。
    assert page.evaluate("() => getSelection().toString()") == ""
    page.keyboard.press("Escape")
    page.mouse.up()
    # 放した後は通常の触れ方に戻り、敵の札は右下に出る。離れると消える。
    assert "west" not in page.get_attribute("#sideFoe", "class")
    page.mouse.move(5, 300)
    assert page.is_hidden("#sideFoe")

    # キャラ詳細（第13回）：人物を押すとその人物へ寄り、右側の欄に詳細を出す。左に盤面が見えたまま。
    before = camera(page)
    page.locator("#units .unit.enemy .stats").first.click()
    page.wait_for_timeout(500)
    assert page.is_visible("#detail")
    cam = camera(page)
    focus = page.evaluate("""() => {
      const d = document.querySelector('#detail').getBoundingClientRect(), b = document.querySelector('#board').getBoundingClientRect()
      const u = [...document.querySelectorAll('.unit')].find(e => e.classList.contains('focus')).querySelector('.portrait').getBoundingClientRect()
      const view = b.height - parseFloat(getComputedStyle(document.querySelector('#board')).getPropertyValue('--reserve'))
      return { right: d.left >= innerWidth*.5 && d.top <= b.top + 1 && d.width >= innerWidth*.38, inLeft: u.left >= b.left && u.right <= d.left,
        middle: Math.abs((u.left + u.right)/2 - (b.left + d.left)/2), tall: u.height/view, wide: d.width/innerWidth }
    }""")
    # 第14回：立ち絵が見える範囲の高さの65%以上になるまで寄り、欄は画面の38%以上を占める。
    assert focus["right"] and focus["inLeft"] and focus["middle"] < 60 and focus["tall"] >= .65 and focus["wide"] >= .44, (cam, focus)
    head = page.inner_text("#detail .head")
    for word in ["遺跡の番兵", "敵", "シュラーカー", "HP", "MP", "FP"]:
        assert word in head, word
    # タブ：スキル（初期）・ステータス・パッシブ。全部を1つに出さない。
    assert page.get_attribute('#detail [data-tab="skill"]', "aria-selected") == "true"
    body = page.inner_text("#detail .tab-body")
    assert "月影斬り" in body and "筋力" not in body and "門番の誓い" not in body
    page.click('#detail [data-tab="stats"]')
    body = page.inner_text("#detail .tab-body")
    assert "筋力" in body and "魔法補正" in body and "月影斬り" in body and "門番の誓い" not in body
    page.click('#detail [data-tab="passive"]')
    body = page.inner_text("#detail .tab-body")
    assert "門番の誓い" in body and "筋力" not in body
    # 技は押すと大きな札を左の範囲に出す。外側・Esc で閉じても欄は残る。
    page.click('#detail [data-tab="skill"]')
    page.click('#detail [data-kit-skill="S-002"]')
    assert page.is_visible("#skillPop") and "再使用" in page.inner_text("#skillPop")
    assert page.evaluate("() => document.querySelector('#skillPop .page').getBoundingClientRect().right <= document.querySelector('#detail').getBoundingClientRect().left")
    if shots:
        page.screenshot(path=str(shots / "detail_skill.png"))
    page.keyboard.press("Escape")
    assert page.is_hidden("#skillPop") and page.is_visible("#detail")
    # 状態：寄った人物の足元の情報を押すと、人物の横に状態とバフの一覧を出す。
    page.locator("#units .unit.focus .stats").click()
    assert page.is_visible("#states")
    text = page.inner_text("#states")
    for word in ["出血", "ラウンド終了時", "凝魔・血漿", "石の外殻", "残り 2 ラウンド"]:
        assert word in text, word
    # 第15回：状態の一覧は立ち絵にかかってよく、広く（440px以上）出して左の範囲に収める。
    assert page.evaluate("""() => {
      const s = document.querySelector('#states').getBoundingClientRect(), b = document.querySelector('#board').getBoundingClientRect()
      return s.width >= 440 && s.left >= b.left && s.right <= document.querySelector('#detail').getBoundingClientRect().left
    }""")
    if shots:
        page.screenshot(path=str(shots / "detail_states.png"))
    page.locator("#units .unit.focus .stats").click()
    assert page.is_hidden("#states")
    page.click("#detail [data-states]")
    assert page.is_visible("#states")
    page.keyboard.press("Escape")
    assert page.is_hidden("#states") and page.is_visible("#detail")
    # 詳細を開いている間は、速度に触れても下の角の札を出さない。
    slot(page, 7).hover()
    assert page.is_hidden("#sideFoe")
    # 詳細を開いたまま「全体」で引き、見えている別の人物の足元の情報を押すと、その人物へ寄り直す。
    page.click("#zoomFit")
    assert page.is_visible("#detail")
    other = page.evaluate("""() => {
      const limit = document.querySelector('#detail').getBoundingClientRect().left, b = document.querySelector('#board').getBoundingClientRect()
      const e = [...document.querySelectorAll('.unit:not(.focus) .stats')].find(e => { const r = e.getBoundingClientRect(); return r.left >= b.left + 40 && r.right <= limit && r.top >= b.top + 40 })
      return e && e.querySelector('.name span').textContent
    }""")
    assert other, "寄った人物の他に見える人物がいない"
    page.locator("#units .unit:not(.focus) .stats", has_text=other).first.click()
    page.wait_for_timeout(500)
    assert page.inner_text("#detail h2") == other
    # 閉じると元の視点へ戻る。
    page.click("#detail .close")
    page.wait_for_timeout(500)
    assert page.is_hidden("#detail")
    back = camera(page)
    assert abs(back["s"] - before["s"]) < .01 and abs(back["x"] - before["x"]) < 1, (before, back)
    box = page.locator("#units .unit.ally .portrait canvas").nth(2).bounding_box()
    page.mouse.click(box["x"] + 2, box["y"] + 2)
    assert page.is_hidden("#detail")

    party(page, 2, 2)
    assert "外れた宣言" in page.inner_text("#hint")

    # 背景は層と一枚絵を切り替えられる。層では床を描き、水平線を人物の足元より上に置く。
    party(page, 6, 6)
    assert page.is_visible("#floor") and page.is_visible("#near")
    assert page.evaluate("""() => {
      const h = parseFloat(getComputedStyle(document.querySelector('#board')).getPropertyValue('--horizon'))
      const feet = [...document.querySelectorAll('.portrait')].map(e => e.getBoundingClientRect().bottom - document.querySelector('#board').getBoundingClientRect().top)
      return h > 0 && feet.every(f => f > h)
    }""")
    choose(page, "backdrop", "flat")
    assert page.is_hidden("#floor") and page.is_hidden("#near")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
        if out:
            out.mkdir(parents=True, exist_ok=True)
        check(browser.new_page(), out)
        browser.close()
    print("第15回の敵の矢印の切り替えと広い状態の一覧と、第14回までの形を確認しました。")
