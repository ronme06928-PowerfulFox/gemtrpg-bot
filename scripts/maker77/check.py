"""工房の動きと、部品の組み合わせを Chrome で確かめる。"""
import hashlib
import json
import re
from concurrent.futures import ProcessPoolExecutor
from time import monotonic

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from scipy import ndimage

from page import FOLDER, serve


def check_files():
    """版の印が中身と合い、使う素材だけが置いてある。"""
    html = (FOLDER / "index.html").read_text(encoding="utf-8")
    for name in ("maker.css", "maker.js", "figure.js", "scene.js"):
        stamp = re.search(re.escape(name) + r"\?v=([0-9a-f]+)", html)[1]
        assert stamp == hashlib.sha256((FOLDER / name).read_bytes()).hexdigest()[:12], f"{name}: npm run build を実行する"
    size = sum(p.stat().st_size for p in (FOLDER / "parts").iterdir())
    assert size < 5_000_000, size
    # 尾は1つにつながり、体の奥まで届く。腕の細い衣装でも、腰との間が切れない。
    for path in (FOLDER / "parts").glob("tail-*[!e].webp"):
        solid = np.asarray(Image.open(path))[..., 3] > 128
        assert ndimage.label(solid)[1] == 1 and np.where(solid.any(0))[0][0] < 505, path.name
    # 背景の薄い消し残しがない。
    for path in (FOLDER / "parts").glob("*.webp"):
        if path.stem != "scene-ruins":
            solid = np.asarray(Image.open(path).convert("RGBA"))[..., 3]
            assert not ((solid > 0) & (solid < 7)).any(), path.name
    # 持ち物は1つにつながり、弓の弦も切れていない。
    for path in (FOLDER / "parts").glob("item-*.webp"):
        solid = np.asarray(Image.open(path))[..., 3] > 128
        assert ndimage.label(solid, np.ones((3, 3)))[1] == 1, path.name
        assert path.stem != "item-bow" or solid[380:860, 149].all()
    # 開いた口は、中まで塗られている。
    for name in ("smile", "surprise", "anger"):
        assert np.asarray(Image.open(FOLDER / f"parts/mouth-{name}.webp"))[352:368, 426:438, 3].min() == 255, name
    # 暗い背景に置いても、人物の縁が白く光らない。
    for path in (p for p in (FOLDER / "parts").glob("outfit-*.webp") if not p.stem.endswith("-dye")):
        a = np.asarray(Image.open(path)).astype(int)
        rim = (a[..., 3] > 12) & (a[..., 3] < 200)
        rim[:400] = False
        assert (a[..., :3].mean(2)[rim] > 90).mean() < .02, path.name


def check_embedded(page):
    """アプリの枠の中では、保存の代わりに記録を渡す。記録からは、工房で見ていたのと同じ絵が描ける。"""
    result = page.evaluate("""async () => {
      const look = {...initial, body: 1, outfit: 1, weapon: 1, scene: 1}, frame = document.createElement('iframe'), got = []
      frame.portrait = PortraitFigure.url(look)
      frame.onPortrait = url => got.push(url)
      frame.style.cssText = 'width:1100px;height:800px'
      frame.src = location.href
      document.body.append(frame)
      for (let n = 0; !frame.contentDocument?.querySelector('body[data-ready]'); n++) {
        if (n > 300) throw new Error('開かない')
        await new Promise(r => setTimeout(r, 30))
      }
      const doc = frame.contentDocument, save = doc.getElementById('next'), box = save.getBoundingClientRect()
      const label = save.textContent, header = doc.querySelector('h1').offsetHeight
      const shown = box.top >= 0 && box.bottom <= frame.contentWindow.innerHeight
      save.click()
      const pixels = async from => {
        const c = new OffscreenCanvas(210, 300).getContext('2d')
        c.drawImage(from, 0, 0, 210, 300)
        return c.getImageData(0, 0, 210, 300).data
      }
      // 記録を絵の URL として置くだけで、描いた絵に替わる。
      const img = new Image()
      img.src = got[0]
      document.body.append(img)
      for (let n = 0; !img.src.startsWith('blob:'); n++) {
        if (n > 300) throw new Error('絵に替わらない')
        await new Promise(r => setTimeout(r, 30))
      }
      await img.decode()
      const [a, b] = [await pixels(img), await pixels(doc.querySelector('canvas'))]
      let differ = 0
      for (let i = 3; i < a.length; i += 4) differ += Math.abs(a[i] - b[i]) > 60 || a[i] > 250 && Math.abs(a[i - 3] - b[i - 3]) > 60
      const corner = a[3], size = img.naturalWidth
      img.remove()
      frame.remove()
      return {label, header, shown, same: got[0] === PortraitFigure.url(look), differ: differ > 300 ? differ : 0, corner, size}
    }""")
    assert result == {"label": "この立ち絵を使う", "header": 0, "shown": True, "same": True, "differ": 0, "corner": 0, "size": 717}, result


def check_parts(page):
    """選択肢の素材が全部あり、余りもない。"""
    wanted = page.evaluate("""() => {
      const names = key => fields[key].options.map(o => o[1]).filter(Boolean), out = ['head', 'head-animal', 'scene-ruins']
      for (const o of names('outfit')) for (const b of [...names('body'), 'full']) out.push(`outfit-${o}-${b}`, `outfit-${o}-${b}-dye`)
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


def check_items(page, size=1, shape=1):
    """どの衣装でも、握った指が持ち物の手前に出て、柄は手の上下に続く。盾は手を隠し、魔導書は腰帯に下がる。顔は隠さず、枠からもはみ出さない。"""
    bad = page.evaluate("""async ([size, shape]) => {
      const bad = [], kept = state
      for (const body of [0, 1]) for (const outfit of fields.outfit.options.keys()) {
        const shot = async (key, i) => { state = {...initial, size, shape, body, outfit, hair: 3, ears: 0, tail: 0, scene: 2, [key]: i}; await draw(); return ctx.getImageData(0, 0, 840, 1200).data }
        const empty = await shot('weapon', 0), {up, x: toX, y: toY} = PortraitFigure.stature(state)
        for (const key of ['weapon', 'offhand']) for (const i of fields[key].options.keys()) if (i) {
          const now = await shot(key, i), name = fields[key].options[i][1], say = text => bad.push([text, name, body, outfit].join(' '))
          const [x, y] = HANDS[part('outfit')][body].slice(key === 'weapon' ? 0 : 2), side = key === 'weapon' ? 1 : -1, [hx, hy] = [Math.round(toX(x, y)) - 12, Math.round(toY(y)) + 34]
          const count = (x0, x1, y0, y1, test) => { let n = 0; for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) n += test((b * 840 + a) * 4, a, b); return n }
          const differ = (p, q, k, j = k) => Math.abs(p[k] - q[j]) + Math.abs(p[k + 1] - q[j + 1]) + Math.abs(p[k + 2] - q[j + 2]) + Math.abs(p[k + 3] - q[j + 3]) > 40
          const moved = k => differ(now, empty, k)
          if (count(0, 840, 0, 1200, moved) < 4000) say('持ち物が見えない')
          // 杖と槍の先は、一番広がる髪でも隠れない。
          if ((name === 'staff' || name === 'spear') && count(120, 330, 200, 460, moved) < 6000) say('先が隠れる')
          // 剣は順手で持つ。刃は親指のある上へ伸びる。
          if (name === 'sword' && count(0, 840, 0, hy - 60, moved) < 4000) say('刃が上を向いていない')
          if (name === 'shield') { if (count(hx - 34, hx + 34, hy - 30, hy + 45, k => empty[k + 3] > 200 && !moved(k)) > 200) say('盾が手を隠していない') }
          else if (name === 'book') {
            // 魔導書は腰帯から下がり、腕と手には重ならない。
            if (count(hx - 20, 840, 0, 1200, moved)) say('本が手に重なる')
            const belt = Math.round(toY(BELT[part('outfit')])) + 34
            if (count(440, 520, belt - 14, belt - 6, moved) || count(440, 520, belt + 4, belt + 24, moved) < 200) say('腰帯に掛かっていない')
          }
          else {
            // 握った指が一番手前にあり、開いていた手の指先は残らない。
            const c = new OffscreenCanvas(120, 120).getContext('2d'), [left, top] = [hx - side * 4 - 60, hy - 10 - 60]
            c.drawImage(await image(grip(key).hand), side / 2, 0)
            const fist = c.getImageData(0, 0, 120, 120).data
            const covered = count(left, left + 120, top, top + 120, (k, a, b) => { const j = ((b - top) * 120 + (side > 0 ? a - left : 119 - a + left)) * 4; return fist[j + 3] === 255 && differ(now, fist, k, j) })
            if (covered > 150) say('指が隠れている ' + covered)
            const tips = count(hx - 34, hx + 34, Math.round(toY(y + 28)) + 34, Math.round(toY(y + 56)) + 34, (k, a) => side * (a - hx) < 0 && empty[k + 3] > 200 && !moved(k))
            if (tips > 60) say('開いた手が残っている ' + tips)
            // 柄は、手の上でも下でも切れずに続く。革鎧の袖と、軽装・旅装の手袋は柄と同じ茶色で、見分けられない。
            if (name === 'staff' || name === 'spear') for (const b of [...part('outfit') === 'leather' ? [] : ['scout', 'travel'].includes(part('outfit')) ? [hy - 70] : [hy - 70, hy - 56, hy - 44], hy + 28, hy + 42, hy + 60]) if (count(hx - 26, hx + 20, b, b + 1, moved) < 12) say('柄が切れている ' + (b - hy))
          }
          if (count(330, 510, 200 + up, 420 + up, moved) > 60) say('顔に重なる')
          if (count(0, 3, 0, 1200, moved) + count(837, 840, 0, 1200, moved) + count(0, 840, 1195, 1200, moved)) say('枠からはみ出す')
        }
      }
      state = kept
      await draw()
      return bad
    }""", [size, shape])
    assert not bad, "\n".join(bad)


def check_items_small(page):
    check_items(page, 0, 2)


def check_items_large(page):
    check_items(page, 2, 0)


def check_items_full(page):
    check_items(page, 2, 2)


def check_shapes(page):
    """体つきを替えても、顔・足元・手の位置は同じ。男性は肩が広く、女性は胸の幅が増え、大きめは腰がくびれる。どの体格でも尾は離れない。"""
    bad = page.evaluate("""async () => {
      const bad = [], kept = state
      const shot = async look => { state = {...initial, scene: 2, ears: 0, tail: 0, ...look}; await draw(); return ctx.getImageData(0, 0, 840, 1200).data }
      const solid = (d, x, y) => d[(y * 840 + x) * 4 + 3] > 128
      // 中央から左へ、途切れるまで。
      const waist = (d, y) => { let x = 420; while (solid(d, x, y)) x--; return 420 - x }
      const wide = (d, y) => { let x = 0; while (!solid(d, x, y)) x++; return 420 - x }
      for (const size of [0, 1, 2]) for (const body of [0, 1]) for (const outfit of fields.outfit.options.keys()) {
        const shots = []
        for (const shape of [0, 1, 2]) shots.push(await shot({size, body, outfit, shape}))
        const {y: to, up} = PortraitFigure.stature(state), at = y => Math.round(to(y)) + 34, [slim, , full] = shots, say = text => bad.push([text, size, body, outfit].join(' '))
        for (const d of shots.slice(1)) {
          let face = 0, feet = 0
          for (let y = 250 + up; y < 415 + up; y++) for (let x = 340; x < 500; x++) face += Math.abs(d[(y * 840 + x) * 4 + 1] - slim[(y * 840 + x) * 4 + 1]) > 8
          for (let y = 1120; y < 1170; y++) for (let x = 200; x < 640; x++) feet += solid(d, x, y) !== solid(slim, x, y)
          if (face) say('顔が変わる ' + face)
          // 50行に輪郭が4本。描き直した絵の、平均1.5px までの揺れは許す。
          if (feet > 300) say('足元が変わる ' + feet)
        }
        const order = (name, f, sign) => { const v = shots.map(f); if (!(sign * (v[1] - v[0]) > 2 && sign * (v[2] - v[1]) > 2)) say(name + ' ' + v) }
        if (body) order('肩の幅', d => wide(d, at(480)), 1)
        else if (waist(shots[1], at(600)) - waist(full, at(600)) < 3) say('くびれない')
        // 軽装と旅装の紺の上着の、いちばん広い所。
        if (!body && ['scout', 'travel'].includes(fields.outfit.options[outfit][1])) order('胸の幅', d => {
          let most = 0
          for (let y = at(500); y < at(540); y++) {
            const xs = [...Array(840).keys()].filter(x => { const i = (y * 840 + x) * 4; return d[i + 3] > 200 && d[i + 2] > d[i] + 18 && d[i + 2] > d[i + 1] + 8 })
            most = Math.max(most, xs.at(-1) - xs[0])
          }
          return most
        }, 1)
      }
      for (const size of [0, 1, 2]) for (const body of [0, 1]) for (const tail of [1, 2, 3]) for (const outfit of fields.outfit.options.keys()) {
        const d = await shot({size, body, outfit, shape: 2, ears: tail, tail, hair: 4}), seen = new Uint8Array(840 * 1200), on = i => d[i * 4 + 3] > 128
        let parts = 0
        for (let s = 0; s < seen.length; s++) if (on(s) && !seen[s]) {
          const stack = [s]; let n = 0; seen[s] = 1
          while (stack.length) { const i = stack.pop(); n++; for (const j of [i - 1, i + 1, i - 840, i + 840]) if (j >= 0 && j < seen.length && !seen[j] && on(j)) { seen[j] = 1; stack.push(j) } }
          if (n > 30) parts++
        }
        if (parts !== 1) bad.push(['体と尾が離れる', parts, size, body, tail, outfit].join(' '))
      }
      state = kept
      await draw()
      return bad
    }""")
    assert not bad, "\n".join(bad)


def check_sizes(page):
    """体格を替えても、顔は同じ絵のまま上下にずれ、足元はそろい、枠に収まる。繋ぎ目と尾の付け根に隙間がない。"""
    result = page.evaluate("""async () => {
      const bad = [], kept = state, tall = {}
      const shot = async look => { state = {...initial, scene: 2, ...look}; await draw(); return ctx.getImageData(0, 0, 840, 1200).data }
      const row = (d, y) => { let n = 0; for (let x = 0; x < 840; x++) n += d[(y * 840 + x) * 4 + 3] > 200; return n }
      const top = d => { let y = 0; while (!row(d, y)) y++; return y }
      const bottom = d => { let y = 1199; while (!row(d, y)) y--; return y }
      for (const body of [0, 1]) for (const outfit of fields.outfit.options.keys()) {
        const plain = await shot({body, outfit, ears: 0, tail: 0})
        for (const size of [0, 2]) {
          const say = text => bad.push([text, size, body, outfit].join(' '))
          const now = await shot({body, outfit, size, ears: 0, tail: 0}), {up, y: toY} = PortraitFigure.stature(state)
          tall[size] = (bottom(now) - top(now)) / (bottom(plain) - top(plain))
          if (Math.abs(bottom(now) - bottom(plain)) > 1) say('足元がずれる')
          let differ = 0
          for (let y = 250; y < 415; y++) for (let x = 340; x < 500; x++) for (let k = 0; k < 4; k++) differ += now[((y + up) * 840 + x) * 4 + k] !== plain[(y * 840 + x) * 4 + k]
          if (differ) say('顔が変わる ' + differ)
          // 首から腰まで、中心がつながっている。
          for (let y = 415 + up; y < toY(690) + 34; y++) if (now[(y * 840 + 420) * 4 + 3] < 250) { say('首から腰に隙間がある ' + y); break }
        }
      }
      for (const [ears, tail] of [[1, 1], [2, 2], [3, 3], [4, 0]]) for (const size of [0, 2]) for (const outfit of fields.outfit.options.keys()) {
        const now = await shot({ears, tail, size, outfit, hair: 4}), say = text => bad.push([text, size, ears, outfit].join(' '))
        if (row(now, 0) > 2) say('耳が枠で切れる')
        // 尾は体から離れない：不透明な所が1つにつながる。
        const seen = new Uint8Array(840 * 1200), solid = i => now[i * 4 + 3] > 128
        let parts = 0
        for (let s = 0; s < seen.length; s++) if (solid(s) && !seen[s]) {
          const stack = [s]; let n = 0; seen[s] = 1
          while (stack.length) { const i = stack.pop(); n++; for (const j of [i - 1, i + 1, i - 840, i + 840]) if (j >= 0 && j < seen.length && !seen[j] && solid(j)) { seen[j] = 1; stack.push(j) } }
          if (n > 30) parts++
        }
        if (parts !== 1) say('体と尾が離れる ' + parts)
      }
      state = kept
      await draw()
      return {bad, small: tall[0], large: tall[2]}
    }""")
    assert not result["bad"], "\n".join(result["bad"])
    assert .84 < result["small"] < .88 and 1.04 < result["large"] < 1.08, result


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


def at(page):
    """今の段階の名前。"""
    page.wait_for_selector("body[data-ready]")
    return page.locator("#tabs [aria-current]").inner_text().lstrip("0123456789").strip()


def cell(page, title, label):
    """見出しが title の欄の、label の見本。"""
    return page.locator("section", has=page.get_by_role("heading", name=title, exact=True)).get_by_role("button", name=label, exact=True)


def look(page):
    return page.evaluate("({...state})")


def check_flow(page):
    """始まりから7つの段階を通って仕上げへ進む。札・直す・絵を押しても移れ、どの変更も元に戻せる。"""
    steps = ["体", "髪", "顔", "獣性", "衣装", "持ち物", "背景", "仕上げ"]
    page.evaluate("go('始まり')")
    assert at(page) == "始まり" and page.locator("#looks .cell").count() == 8
    # 雛形に書いた素材と色は、すべて今の工房にある。
    assert page.evaluate("LOOKS.filter(([, text]) => !text.split('&').every(pair => PortraitFigure.url(PortraitFigure.read(record(text))).split(/[#&]/).includes(pair))).map(l => l[0])") == []
    page.locator("#looks").get_by_role("button", name="革鎧の剣士").click()
    for name, after in zip(steps, steps[1:]):
        assert at(page) == name
        label = page.locator("#next").inner_text()
        assert label == ("仕上げへ" if after == "仕上げ" else "次へ：" + after), label
        assert page.locator(".zoom").count() == (name in ("髪", "顔")), name
        page.locator("#next").click()
    assert at(page) == "仕上げ" and page.locator("#sum dd").all_inner_texts()[:5] == ["男性・普通・標準", "無造作", "きりり", "なし", "革鎧"]
    # 「直す」で飛んだ後は、「次へ」でも「戻る」でも仕上げに帰る。
    for button in ("#next", "#back"):
        page.locator("#sum button").nth(4).click()
        assert at(page) == "衣装" and page.locator("#next").inner_text() == "仕上げへ"
        cell(page, "衣装", "神官" if button == "#next" else "重鎧").click()
        page.locator(button).click()
        assert at(page) == "仕上げ"
    assert page.locator("#sum dd").nth(4).inner_text() == "重鎧"
    page.locator("#undo").click()
    assert page.locator("#sum dd").nth(4).inner_text() == "神官"
    page.locator("#redo").click()
    page.locator("#back").click()
    assert at(page) == "背景" and page.locator("#sum").count() == 0
    # 札と「仕上げへ」は、順番を飛ばす。
    page.locator("#tabs").get_by_role("button", name="髪").click()
    assert at(page) == "髪" and page.locator("#next").inner_text() == "次へ：顔"
    page.locator("#skip").click()
    assert at(page) == "仕上げ"
    # 絵の押した所の段階が開く。
    box = page.locator("#stage canvas").bounding_box()
    for x, y, name in ((.5, .3, "顔"), (.5, .55, "衣装"), (.5, .16, "髪")):
        page.evaluate("go('仕上げ')")
        page.mouse.click(box["x"] + box["width"] * x, box["y"] + box["height"] * y)
        assert at(page) == name
    # 始まりへ戻っても今の姿は消えず、選び直しも元に戻せる。
    before = look(page)
    page.locator("#tabs").get_by_role("button", name="始まり").click()
    page.locator("#resume").click()
    assert at(page) == "髪" and look(page) == before
    page.evaluate("go('始まり')")
    page.locator("#blank").click()
    assert at(page) == "体" and look(page)["ears"] == 0
    page.locator("#undo").click()
    assert look(page) == before


def check_random(page):
    """おまかせは、全体でも1つの段階でも引ける。段階のおまかせは、ほかの段階を変えない。"""
    seen = set()
    for _ in range(12):
        page.evaluate("go('始まり')")
        page.locator("#roll").click()
        now = look(page)
        assert now["eyes"] == now["brow"] == now["mouth"] and now["scene"] != 2
        assert page.evaluate("part('tail') === (part('ears') === 'rabbit' ? '' : part('ears'))")
        seen.add(json.dumps(now))
    assert len(seen) > 8
    own = {"体": ["body", "size", "shape"], "髪": ["hair", "dye"], "顔": ["eyes", "brow", "mouth", "iris"], "獣性": ["ears", "tail", "fur"],
           "衣装": ["outfit", "cloth"], "持ち物": ["weapon", "offhand"], "背景": ["scene", "tone"]}
    for name, keys in own.items():
        page.evaluate("name => go(name)", name)
        before = look(page)
        drawn = page.evaluate("[...Array(8)].map(() => { $('again').click(); return state })")
        changed = {key for now in drawn for key, value in now.items() if value != before[key]}
        assert changed and changed <= set(keys), (name, changed)
        page.evaluate("for (let i = 0; i < 8; i++) $('undo').click()")
        assert look(page) == before


def check_keeps(page):
    """控えはブラウザに残り、始まりから選べて、消せる。"""
    page.evaluate("localStorage.clear(); go('仕上げ')")
    before = look(page)
    for _ in range(2):
        page.locator("#keep").click()
    page.reload()
    assert at(page) == "始まり" and page.locator("#keeps .cell").count() == 1   # 同じ姿は1つ
    page.locator("#keeps .cell").click()
    assert at(page) == "体" and look(page) == before
    page.evaluate("go('始まり')")
    page.once("dialog", lambda d: d.dismiss())
    page.locator(".drop").click()
    assert page.locator("#keeps .cell").count() == 1
    page.once("dialog", lambda d: d.accept())
    page.locator(".drop").click()
    assert page.locator("#keeps .cell").count() == 0 and page.evaluate("keeps()") == []


def check_screen(page):
    """押した見本に印が付き、関係のない色は隠れる。背景は絵に入れず後ろに重ねる。どの段階も、狭い画面からはみ出さない。"""
    on = "[...document.querySelectorAll('#panel .cell[aria-pressed=true]')].map(b => b.textContent)"
    page.evaluate("begin(initial, '獣性')")
    assert at(page) == "獣性" and page.locator("#fur").is_visible()
    # 獣の種類は耳と尾をまとめて替える。片方だけ替えると印が消える。
    cell(page, "獣の種類", "兎").click()
    assert page.evaluate(on) == ["兎", "兎", "なし"]
    page.locator("summary").click()
    cell(page, "尾", "猫").click()
    assert page.evaluate(on) == ["兎", "猫"]
    cell(page, "獣の種類", "なし").click()
    assert page.evaluate(on) == ["なし"] * 3 and not page.locator("#fur").is_visible()
    # 表情は目・眉・口をまとめて替える。目を閉じると、瞳の色が隠れる。
    page.evaluate("go('顔')")
    cell(page, "表情", "不敵").click()
    assert page.evaluate(on) == ["不敵"] * 4
    page.locator("summary").click()
    cell(page, "口", "笑顔").click()
    assert page.evaluate(on) == ["不敵", "不敵", "笑顔"]
    for label, shown in (("笑顔", False), ("怒り", True)):
        cell(page, "目", label).click()
        assert page.locator("#iris").is_visible() == shown
    # 色は、見本の色と自由な色から選ぶ。自由な色は、選んでいる間の途中の色を履歴に残さない。
    page.evaluate("go('髪')")
    count = page.evaluate("past.length")
    page.evaluate("""() => {
      const input = document.querySelector('#dye input')
      for (const color of ['#ff0000', '#00ff00', '#123456']) { input.value = color; input.dispatchEvent(new Event('input')) }
      input.dispatchEvent(new Event('change'))
    }""")
    assert look(page)["dye"] == "#123456" and page.evaluate("past.length") == count + 1
    page.get_by_role("button", name="銀", exact=True).click()
    assert page.locator("#dye [aria-pressed=true]").get_attribute("aria-label") == "銀"
    # 見本には、今の姿に着せた絵が全部出る。
    for name in ("体", "髪", "顔", "獣性", "衣装", "持ち物", "背景"):
        page.evaluate("name => go(name)", name)
        assert at(page) == name
        empty = page.evaluate("""() => [...document.querySelectorAll('#panel > section .cell')].filter(b => {
          const c = b.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
          let n = 0
          for (let i = 3; i < d.length; i += 4) n += d[i] > 200
          return n < d.length / 4 * .1
        }).map(b => b.innerText)""")
        assert empty == [], (name, empty)
    assert page.evaluate("[...document.querySelectorAll('#panel .cell canvas')].map(c => c.style.backgroundImage.slice(0, 4))") == ["url(", "url(", ""]
    # 背景は絵に入れず、後ろに重ねて見せる。
    shown = "[ctx.getImageData(5, 5, 1, 1).data[3], canvas.style.background.includes('scene-ruins')]"
    cell(page, "背景", "遺跡").click()
    at(page)
    assert page.evaluate(shown) == [0, True] and not page.locator("#tone").is_visible()
    # 紋章は選んだ色で描かれ、頭の後ろが足元より明るい。
    cell(page, "背景", "紋章").click()
    red, blue = (page.evaluate("""async tone => {
      state = {...state, tone}
      await draw()
      const im = new Image()
      im.src = canvas.style.background.match(/data:[^")]+/)[0]
      await im.decode()
      const c = new OffscreenCanvas(840, 1200).getContext('2d')
      c.drawImage(im, 0, 0, 840, 1200)
      return [[250, 330], [100, 1100]].map(([x, y]) => [...c.getImageData(x, y, 1, 1).data])
    }""", tone) for tone in ("#c02020", "#2020c0"))
    assert red[0][0] > red[0][2] + 30 and blue[0][2] > blue[0][0] + 30, (red, blue)
    assert sum(red[0][:3]) > sum(red[1][:3]) + 100
    # 仕上げで、背景なしと背景つきを保存できる。背景がなければ、背景つきは押せない。
    page.evaluate("go('仕上げ')")
    at(page)
    corner = {}
    for key in ("savePlain", "saveScene"):
        with page.expect_download() as download:
            page.locator(f"#{key}").click()
        image = Image.open(download.value.path())
        corner[key] = (download.value.suggested_filename, image.size, image.convert("RGBA").getpixel((2, 2))[3])
    assert corner == {"savePlain": ("ジェムリア_魔術師.png", (840, 1200), 0), "saveScene": ("ジェムリア_魔術師_背景つき.png", (840, 1200), 255)}, corner
    page.evaluate("pick({scene: 2})")
    at(page)
    assert page.locator("#saveScene").is_disabled() and page.locator("#savePlain").is_enabled() and page.evaluate(shown) == [0, False]
    # 続けて選んでも、最後に選んだ姿になる。
    assert page.evaluate("""async () => {
      // 薄い影の値は描くたびに揺れるので、不透明な所だけを比べる。
      const shot = () => ctx.getImageData(0, 0, 840, 1200).data
      state = {...initial, body: 1}; await draw(); const want = shot()
      for (const part of [{body: 0}, {outfit: 1}, {outfit: 0}, {body: 1}]) pick(part)
      while (!('ready' in document.body.dataset)) await new Promise(r => setTimeout(r, 30))
      return shot().every((v, i, all) => all[i | 3] < 250 || Math.abs(v - want[i]) < 3)
    }""")
    # 横にはみ出さず、下のボタンはいつも画面の中にある。
    for width, height in ((375, 700), (768, 760), (1366, 760)):
        page.set_viewport_size({"width": width, "height": height})
        for name in page.evaluate("ORDER"):
            page.evaluate("name => go(name)", name)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight"), (width, name)
            assert page.evaluate("[...document.querySelectorAll('footer button:not([hidden]), #tabs button')].every(b => b.getBoundingClientRect().bottom <= innerHeight && b.offsetHeight < 50 && b.scrollWidth <= b.clientWidth + 1)"), (width, name)


def run(steps):
    with serve() as url, sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1366, "height": 860})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda r: errors.append(r.url))
        page.goto(url)
        page.wait_for_selector("body[data-ready]")
        # 見本と写しのない画面にして、絵の検査を速くする。
        page.evaluate("for (const key of ['image', 'HANDS', 'BELT']) window[key] = PortraitFigure[key]; window.grip = key => PortraitFigure.grip(state, key); go('仕上げ'); $('panel').replaceChildren()")
        for step in steps:
            began = monotonic()
            try:
                step(page)
            except Exception:
                print(step.__name__, "不合格", errors, flush=True)
                raise
            print(step.__name__, "合格", f"{monotonic() - began:.0f}秒", flush=True)
        assert not errors, errors
        browser.close()


def check():
    """時間のかかる組み合わせの検査は、男女と衣装で分けてほかの検査と並行で走らせる。"""
    check_files()
    groups = [[check_women], [check_women_outfits], [check_men], [check_men_outfits], [check_items_small], [check_items_large], [check_items_full], [check_sizes], [check_shapes], [check_parts, check_items, check_long_hair, check_embedded], [check_flow, check_keeps], [check_random, check_screen]]
    with ProcessPoolExecutor(len(groups)) as pool:
        list(pool.map(run, groups))


if __name__ == "__main__":
    check()
