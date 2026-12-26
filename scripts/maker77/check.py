"""工房の動きと、部品の組み合わせを Chrome で確かめる。"""
import hashlib
import json
import re
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from scipy import ndimage

from page import FOLDER, serve


def check_files():
    """版の印が中身と合い、使う素材だけが置いてある。"""
    html = (FOLDER / "index.html").read_text(encoding="utf-8")
    for name in ("maker.css", "maker.js", "scene.js"):
        stamp = re.search(re.escape(name) + r"\?v=([0-9a-f]+)", html)[1]
        assert stamp == hashlib.sha256((FOLDER / name).read_bytes()).hexdigest()[:12], f"{name}: npm run build を実行する"
    size = sum(p.stat().st_size for p in (FOLDER / "parts").iterdir())
    assert size < 5_000_000, size
    # 尾は1つにつながり、体の奥まで届く。腕の細い衣装でも、腰との間が切れない。
    for path in (FOLDER / "parts").glob("tail-*[!e].webp"):
        solid = np.asarray(Image.open(path))[..., 3] > 128
        assert ndimage.label(solid)[1] == 1 and np.where(solid.any(0))[0][0] < 505, path.name
    # 持ち物は1つにつながり、弓の弦も切れていない。
    for path in (FOLDER / "parts").glob("item-*.webp"):
        solid = np.asarray(Image.open(path))[..., 3] > 128
        assert ndimage.label(solid, np.ones((3, 3)))[1] == 1, path.name
        assert path.stem != "item-bow" or solid[380:860, 149].all()
    # 開いた口は、中まで塗られている。
    for name in ("smile", "surprise", "anger"):
        assert np.asarray(Image.open(FOLDER / f"parts/mouth-{name}.webp"))[352:368, 426:438, 3].min() == 255, name
    # 暗い背景に置いても、人物の縁が白く光らない。
    for path in (FOLDER / "parts").glob("outfit-*male.webp"):
        a = np.asarray(Image.open(path)).astype(int)
        rim = (a[..., 3] > 12) & (a[..., 3] < 200)
        rim[:400] = False
        assert (a[..., :3].mean(2)[rim] > 90).mean() < .02, path.name


def check_embedded(page):
    """アプリの枠の中では、保存の代わりに全身の絵を渡し、渡し終えるまで操作を止める。

    失敗の理由は保存ボタンの隣に出し、ボタンはいつも見える所に置く。"""
    result = page.evaluate("""async () => {
      const given = {format: 'maker77', scene: 'ruins', parts: {...initial, body: 1, outfit: 1, scene: 1}, locks: [true, false, true, false, true, false]}
      const frame = document.createElement('iframe')
      const got = []
      let finish, refuse
      frame.build = given
      frame.onPortrait = (blob, name, build) => { got.push([blob, name, build]); return new Promise((r, no) => { finish = r; refuse = no }) }
      frame.style.cssText = 'width:1100px;height:800px'
      frame.src = location.href
      document.body.append(frame)
      const until = async test => {
        for (let n = 0; !test(); n++) {
          if (n > 300) throw new Error('待っても変わらない: ' + test)
          await new Promise(r => setTimeout(r, 30))
        }
      }
      await until(() => frame.contentDocument?.querySelector('#save:enabled'))
      const doc = frame.contentDocument, save = doc.getElementById('save')
      const label = save.textContent, header = doc.querySelector('header').offsetHeight
      save.click()
      await until(() => got.length)
      const busy = doc.querySelector('main').inert
      refuse(new Error('送れません'))
      await until(() => !doc.querySelector('main').inert)
      const failed = doc.getElementById('saveStatus').textContent
      const box = save.getBoundingClientRect(), shown = box.top >= 0 && box.bottom <= frame.contentWindow.innerHeight
      save.click()
      await until(() => got.length === 2)
      finish()
      await until(() => !doc.querySelector('main').inert)
      const image = await createImageBitmap(got[0][0])
      const probe = new OffscreenCanvas(image.width, image.height).getContext('2d')
      probe.drawImage(image, 0, 0)
      const corner = probe.getImageData(0, 0, 1, 1).data[3]
      frame.remove()
      const same = JSON.stringify(got[1][2]) === JSON.stringify(given)
      return {label, header, busy, failed, shown, same, calls: got.length, type: got[0][0].type, name: got[0][1], width: image.width, corner}
    }""")
    assert result == {"label": "この立ち絵を使う", "header": 0, "busy": True, "failed": "登録に失敗しました：送れません",
                      "shown": True, "same": True, "calls": 2, "type": "image/png",
                      "name": "工房_革鎧", "width": 840, "corner": 0}, result

    # 読めない記録でも、理由を出して初期の姿で始める。
    broken = page.evaluate("""async () => {
      const frame = document.createElement('iframe')
      frame.build = {format: 'maker77', parts: {outfit: 99}, locks: []}
      frame.onPortrait = () => {}
      frame.src = location.href
      document.body.append(frame)
      let ready
      for (let n = 0; n < 200 && !ready; n++) {
        await new Promise(r => setTimeout(r, 30))
        ready = frame.contentDocument?.querySelector('#save:enabled')
      }
      const status = frame.contentDocument.getElementById('buildStatus').dataset.result
      frame.remove()
      return [!!ready, status]
    }""")
    assert broken == [True, "error"], broken


def check_parts(page):
    """選択肢の素材が全部あり、余りもない。"""
    wanted = page.evaluate("""() => {
      const names = key => fields[key].options.map(o => o[1]).filter(Boolean), out = ['head', 'head-animal', 'scene-ruins']
      for (const o of names('outfit')) for (const b of names('body')) out.push(`outfit-${o}-${b}`, `outfit-${o}-${b}-dye`)
      for (const o of fields.outfit.options) for (const end of ['', '-back']) { const n = 'hand-' + (o[3] ?? 'bare') + end; if (!out.includes(n)) out.push(n) }
      for (const key of ['weapon', 'offhand']) for (const n of names(key)) out.push('item-' + n)
      for (const key of ['ears', 'tail']) for (const n of names(key)) out.push(`${key}-${n}`, `${key}-${n}-dye`)
      for (const [, e, closed] of fields.eyes.options) out.push('eyes-' + e, ...closed ? [] : ['iris-' + e])
      for (const h of names('hair')) out.push(`hair-${h}-animal`)
      for (const o of fields.hair.options) if (o[2]) out.push(`hair-${o[1]}-back`)
      for (const key of ['hair', 'brow', 'mouth']) for (const n of names(key)) out.push(key + '-' + n)
      return out
    }""")
    assert sorted(wanted) == sorted(p.stem for p in (FOLDER / "parts").iterdir())


def check_combinations(page, body, first):
    """どの組み合わせでも、首がつながり、顔が見え、色替えの後に元の色が残らない。"""
    bad = page.evaluate("""async ([body, first]) => {
      const bad = [], [ox, oy] = [420 - 431.5, 1200 - 38 - 1128], kept = state
      const n = key => [...fields[key].options.keys()]
      // 目・獣耳は衣装と重ならないので、全種は最初の衣装で見て、ほかの衣装では交互に替える。
      for (const outfit of n('outfit').filter(o => !o === first)) for (const hair of n('hair')) for (const ears of outfit ? [0, 1 + (outfit + hair) % (n('ears').length - 1)] : n('ears')) for (const eyes of outfit || ears > 1 ? [(outfit + hair) % n('eyes').length] : n('eyes')) {
        const tail = (body + outfit + hair + ears) % n('tail').length, dye = '#ffe040', cloth = '#c9bb9d', iris = '#00c0c0'
        state = {...initial, body, outfit, hair, ears, tail, eyes, brow: eyes, mouth: eyes, scene: 2, dye, cloth, iris}
        await draw()
        const all = ctx.getImageData(0, 0, 840, 1200).data, at = (x, y) => { const i = (Math.round(y + oy) * 840 + Math.round(x + ox)) * 4; return [...all.slice(i, i + 4)] }
        const say = text => bad.push([text, body, outfit, hair, ears, tail, eyes].join(' '))
        for (let y = 130; y < 720; y++) if (at(431, y)[3] < 250) { say('体の中央に穴 y=' + y); break }
        if (at(431, 340)[0] < 230) say('顔が隠れている')
        for (const left of [350, 450]) {
          let seen = 0, lash = 0
          for (let y = 275; y < 325; y++) for (let x = left; x < left + 64; x++) { const [r, g, b] = at(x, y); if (g > r + 50 && b > r + 50) seen++; if (r < 80 && g < 80) lash++ }
          if (fields.eyes.options[eyes][2] ? seen > 0 || lash < 100 : seen < 180) say(`瞳がおかしい ${seen} ${lash}`)
        }
        // 髪・獣耳・衣装（口の中は除く）に、替える前の栗色・狐色と、紫・深緑・青・紺・深紅の布が残っていないか。
        let hairOld = 0, clothOld = 0
        for (let y = 40; y < 1140; y++) for (let x = 200; x < 660; x++) {
          const [r, g, b, a] = at(x, y)
          if (a < 200) continue
          if (y < 380 && !(y > 330 && Math.abs(x - 420) < 34) && r > 120 && r > b * 1.9 && g < r * .62) hairOld++
          if (y > 420 && ((b > g + 25 && r > g + 14 && r < b + 20) || (g > r + 15 && g > b + 10)
            || (b > g + 28 && b > r + 38) || (r > g + 40 && b > g))) clothOld++
        }
        if (hairOld > 60) say('髪に元の色 ' + hairOld)
        if (clothOld > 120) say('衣装に元の色 ' + clothOld)
        if (at(0, 0)[3] || at(700, 200)[3]) say('背景が透けていない')
      }
      state = kept
      await draw()
      return bad
    }""", [body, first])
    assert not bad, "\n".join(bad)


def check_women(page):
    check_combinations(page, 0, True)


def check_women_outfits(page):
    check_combinations(page, 0, False)


def check_men(page):
    check_combinations(page, 1, True)


def check_men_outfits(page):
    check_combinations(page, 1, False)


def check_items(page):
    """どの衣装でも、握った指が持ち物の手前に出て、柄は手の上下に続く。盾は手を隠し、魔導書は腰帯に下がる。顔は隠さず、枠からもはみ出さない。"""
    bad = page.evaluate("""async () => {
      const bad = [], kept = state
      for (const body of [0, 1]) for (const outfit of fields.outfit.options.keys()) {
        const shot = async (key, i) => { state = {...initial, body, outfit, hair: 3, ears: 0, tail: 0, scene: 2, [key]: i}; await draw(); return ctx.getImageData(0, 0, 840, 1200).data }
        const empty = await shot('weapon', 0)
        for (const key of ['weapon', 'offhand']) for (const i of fields[key].options.keys()) if (i) {
          const now = await shot(key, i), name = fields[key].options[i][1], say = text => bad.push([text, name, body, outfit].join(' '))
          const [x, y] = HANDS[part('outfit')][body].slice(key === 'weapon' ? 0 : 2), side = key === 'weapon' ? 1 : -1, [hx, hy] = [x - 12, y + 34]
          const count = (x0, x1, y0, y1, test) => { let n = 0; for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) n += test((b * 840 + a) * 4, a, b); return n }
          const differ = (p, q, k, j = k) => Math.abs(p[k] - q[j]) + Math.abs(p[k + 1] - q[j + 1]) + Math.abs(p[k + 2] - q[j + 2]) + Math.abs(p[k + 3] - q[j + 3]) > 40
          const moved = k => differ(now, empty, k)
          if (count(0, 840, 0, 1200, moved) < 4000) say('持ち物が見えない')
          // 杖と槍の先は、一番広がる髪でも隠れない。
          if ((name === 'staff' || name === 'spear') && count(120, 330, 200, 460, moved) < 6000) say('先が隠れる')
          if (name === 'shield') { if (count(hx - 34, hx + 34, hy - 30, hy + 45, k => empty[k + 3] > 200 && !moved(k)) > 200) say('盾が手を隠していない') }
          else if (name === 'book') {
            // 魔導書は腰帯から下がり、腕と手には重ならない。
            if (count(hx - 20, 840, 0, 1200, moved)) say('本が手に重なる')
            const belt = BELT[part('outfit')] + 34
            if (count(440, 520, belt - 14, belt - 6, moved) || count(440, 520, belt + 4, belt + 24, moved) < 200) say('腰帯に掛かっていない')
          }
          else {
            // 握った指が一番手前にあり、開いていた手の指先は残らない。
            const c = new OffscreenCanvas(120, 120).getContext('2d'), [left, top] = [hx - side * 4 - 60, hy - 10 - 60]
            c.drawImage(await image(grip(key).hand), side / 2, 0)
            const fist = c.getImageData(0, 0, 120, 120).data
            const covered = count(left, left + 120, top, top + 120, (k, a, b) => { const j = ((b - top) * 120 + (side > 0 ? a - left : 119 - a + left)) * 4; return fist[j + 3] === 255 && differ(now, fist, k, j) })
            if (covered > 150) say('指が隠れている ' + covered)
            const tips = count(hx - 34, hx + 34, hy + 28, hy + 56, (k, a) => side * (a - hx) < 0 && empty[k + 3] > 200 && !moved(k))
            if (tips > 60) say('開いた手が残っている ' + tips)
            // 柄は、手の上でも下でも切れずに続く。革鎧の袖は柄と同じ茶色で、見分けられない。
            if (name === 'staff' || name === 'spear') for (const b of [...part('outfit') === 'leather' ? [] : [hy - 70, hy - 56, hy - 44], hy + 28, hy + 42, hy + 60]) if (count(hx - 26, hx + 20, b, b + 1, moved) < 12) say('柄が切れている ' + (b - hy))
          }
          if (count(330, 510, 200, 420, moved) > 60) say('顔に重なる')
          if (count(0, 3, 0, 1200, moved) + count(837, 840, 0, 1200, moved) + count(0, 840, 1195, 1200, moved)) say('枠からはみ出す')
        }
      }
      state = kept
      await draw()
      return bad
    }""")
    assert not bad, "\n".join(bad)


def check_long_hair(page):
    """背中側の髪は衣装の奥、胸の前の毛束は手前に出る。"""
    bad = page.evaluate("""async () => {
      const bad = [], kept = state, long = fields.hair.options.findIndex(o => o[1] === 'long')
      for (const body of [0, 1]) for (const outfit of fields.outfit.options.keys()) {
        const shot = async (hair, dye) => { state = {...initial, body, outfit, hair, dye, ears: 0, tail: 0, scene: 2}; await draw(); return ctx.getImageData(0, 0, 840, 1200).data }
        const [red, blue] = [await shot(long, '#ff0000'), await shot(long, '#0000ff')]
        // 髪の色で変わる画素が、髪。
        const hair = (x, y) => { const i = ((y + 34) * 840 + x - 12) * 4; return Math.abs(red[i] - blue[i]) > 60 }
        const count = (x0, x1, y0, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += hair(x, y); return n }
        if (count(355, 380, 450, 500) < 400 || count(485, 512, 450, 500) < 400) bad.push(`胸の前の毛束がない ${body} ${outfit}`)
        if (count(220, 290, 480, 600) < 400) bad.push(`背中の髪が見えない ${body} ${outfit}`)
        if (count(400, 465, 440, 700) > 20) bad.push(`髪が衣装の前に出ている ${body} ${outfit}`)
      }
      state = kept
      await draw()
      return bad
    }""")
    assert not bad, "\n".join(bad)


def check_editor(page):
    """固定・再抽選・取消・編集データの保存と復元。"""
    page.get_by_label("髪", exact=True).check()
    page.evaluate("choose('dye', '#123456')")
    page.wait_for_selector("#save:enabled")
    before = page.evaluate("({...state})")
    seen = set()
    for _ in range(12):
        page.locator("#reroll").click()
        now = page.evaluate("({...state})")
        assert now["eyes"] == now["brow"] == now["mouth"]
        assert page.evaluate("part('tail') === (part('ears') === 'rabbit' ? '' : part('ears'))")
        assert (now["hair"], now["dye"]) == (before["hair"], "#123456") and now["scene"] != 2
        seen.add(json.dumps(now))
    assert len(seen) > 8
    page.evaluate("previousRoll = null; $('undoRoll').disabled = true")
    before = page.evaluate("({...state})")
    page.locator("#reroll").click()
    page.locator("#undoRoll").click()
    assert page.evaluate("({...state})") == before and page.locator("#undoRoll").is_disabled()
    page.wait_for_selector("#save:enabled")
    with page.expect_download() as download:
        page.locator("#exportBuild").click()
    data = json.loads(download.value.path().read_text(encoding="utf-8"))
    assert data["parts"] == before and data["locks"] == [False, True, False, False, False, False]
    page.locator("#reset").click()
    assert page.evaluate("JSON.stringify(state) === JSON.stringify(initial)") and page.locator("#locks :checked").count() == 0

    def give(value):
        page.locator("#buildStatus").evaluate("el => el.dataset.result = ''")
        page.locator("#buildFile").set_input_files({"name": "a.json", "mimeType": "application/json", "buffer": json.dumps(value).encode()})
        page.wait_for_function("$('buildStatus').dataset.result")
        return page.locator("#buildStatus").get_attribute("data-result")

    assert give(data) == "ok" and page.evaluate("({...state})") == before
    parts = data["parts"]
    for wrong in ({**parts, "outfit": 9}, {**parts, "dye": ""}, {**parts, "iris": "red"}, {**parts, "extra": 1}, {}):
        assert give({**data, "parts": wrong}) == "error", wrong
    assert give({**data, "format": "x"}) == give({**data, "locks": [1]}) == give([]) == "error"
    assert page.evaluate("({...state})") == before
    page.locator("#reset").click()


def check_screen(page):
    """押したボタンに印が付き、関係のない色は隠れる。背景なしは透け、狭い画面でもはみ出さない。"""
    page.wait_for_selector("#save:enabled")
    for key, label in (("body", "男性"), ("outfit", "革鎧"), ("hair", "ショート"), ("ears", "なし"), ("tail", "なし"), ("scene", "なし")):
        page.locator(f"#{key}").get_by_text(label, exact=True).click()
        assert page.locator(f"#{key} .on").inner_text() == label
    assert not page.locator("#fur").is_visible() and not page.locator("#tone").is_visible()
    # 表情は目・眉・口をまとめて替える。1つでも変えると印が消え、そろえ直すと付く。
    page.locator("#face").get_by_text("不敵", exact=True).click()
    assert [page.locator(f"#{key} .on").inner_text() for key in ("face", "eyes", "brow", "mouth")] == ["不敵"] * 4
    page.locator("#mouth").get_by_text("笑顔", exact=True).click()
    assert page.locator("#face .on").count() == 0 and page.locator("#eyes .on").inner_text() == "不敵"
    page.locator("#mouth").get_by_text("不敵", exact=True).click()
    assert page.locator("#face .on").inner_text() == "不敵"
    for label, shown in (("笑顔", False), ("怒り", True)):
        page.locator("#eyes").get_by_text(label, exact=True).click()
        assert page.locator("#iris").is_visible() == shown
    page.wait_for_selector("#save:enabled")
    # 背景は絵に入れず、後ろに重ねて見せる。
    look = "[ctx.getImageData(5, 5, 1, 1).data[3], canvas.style.background.includes('scene-ruins')]"
    assert page.evaluate(look) == [0, False]
    page.locator("#scene").get_by_text("遺跡").click()
    page.wait_for_selector("#save:enabled")
    assert page.evaluate(look) == [0, True]
    # 紋章は選んだ色で描かれ、頭の後ろが足元より明るい。
    page.locator("#scene").get_by_text("紋章").click()
    red, blue = (page.evaluate("""async tone => {
      await choose('tone', tone)
      const im = new Image()
      im.src = canvas.style.background.match(/data:[^")]+/)[0]
      await im.decode()
      const c = new OffscreenCanvas(840, 1200).getContext('2d')
      c.drawImage(im, 0, 0, 840, 1200)
      return [[250, 330], [100, 1100]].map(([x, y]) => [...c.getImageData(x, y, 1, 1).data])
    }""", tone) for tone in ("#c02020", "#2020c0"))
    assert red[0][0] > red[0][2] + 30 and blue[0][2] > blue[0][0] + 30, (red, blue)
    assert sum(red[0][:3]) > sum(red[1][:3]) + 100
    page.locator("#scene").get_by_text("遺跡").click()
    page.wait_for_selector("#save:enabled")
    page.locator("#zoom").click()
    assert page.locator(".zoom").count() == 1
    with page.expect_download() as download:
        page.locator("#save").click()
    assert download.value.suggested_filename == "ジェムリア_革鎧.png" and download.value.path().stat().st_size > 100_000
    page.locator("#reset").click()
    # 続けて選んでも、最後に選んだ姿になる。
    assert page.evaluate("""async () => {
      const shot = () => canvas.toDataURL()
      await choose('body', 1); const want = shot()
      choose('body', 0); choose('outfit', 1); choose('outfit', 0); await choose('body', 1)
      await new Promise(r => setTimeout(r, 300))
      return shot() === want
    }""")
    for width in (375, 768, 1366):
        page.set_viewport_size({"width": width, "height": 760})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width


def run(steps):
    with serve() as url, sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1366, "height": 860})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda r: errors.append(r.url))
        page.goto(url)
        page.wait_for_selector("#save:enabled")
        for step in steps:
            step(page)
            print(step.__name__, "合格", flush=True)
        assert not errors, errors
        browser.close()


def check():
    """時間のかかる組み合わせの検査は、男女と衣装で分けてほかの検査と並行で走らせる。"""
    check_files()
    groups = [[check_women], [check_women_outfits], [check_men], [check_men_outfits], [check_parts, check_items, check_long_hair, check_editor, check_embedded, check_screen]]
    with ProcessPoolExecutor(len(groups)) as pool:
        list(pool.map(run, groups))


if __name__ == "__main__":
    check()
