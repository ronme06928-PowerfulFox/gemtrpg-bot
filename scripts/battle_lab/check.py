"""原本と試写室の Canvas を同じ Chrome で比較する。"""
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2] / "_local" / "battle_lab"


def seek(page, frame):
    page.locator("#seek").evaluate("""(el, frame) => {
      el.value = frame
      el.dispatchEvent(new Event('input'))
    }""", frame)
    return page.locator("#field").evaluate("el => el.toDataURL()")


def compare_drift(page):
    assert page.get_attribute("#drift", "aria-pressed", timeout=1500) == "true"
    for key in "BC":
        page.click("#pierce" + key)
        for frame in [118, 126, 136, 145]:
            flowing = seek(page, frame)
            page.click("#drift")
            assert page.input_value("#seek") == str(frame)
            assert (seek(page, frame) != flowing) == (frame in (126, 136))
            page.click("#drift")
            assert seek(page, frame) == flowing
    page.click("#drift")


def compare_cover(page):
    assert page.get_attribute("#cover0", "aria-pressed", timeout=1500) == "true"
    centers = []
    for frame in [118, 125]:
        seek(page, frame)
        spans = page.evaluate("""() => {
          const canvas = document.querySelector('#field')
          const pixels = () => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
          const original = pixels()
          return [1, 2, 3, 0].map(i => {
            document.querySelector('#cover' + i).click()
            const next = pixels()
            let left = canvas.width, right = -1
            for (let j = 0; j < next.length; j += 4) {
              if (original[j + 2] - next[j + 2] < 30) continue
              const x = j / 4 % canvas.width
              left = Math.min(left, x)
              right = Math.max(right, x)
            }
            return [left, right]
          })
        }""")
        widths = [right - left for left, right in spans]
        assert 0 < widths[0] < widths[1] < widths[2] and widths[3] < 0, spans
        centers.append(sum(spans[1]) / 2)
        assert page.input_value("#seek") == str(frame)
    assert centers[1] > centers[0] + 20, centers
    page.click("#cover2")
    page.click("#pierceB")
    assert page.is_hidden("#covers")
    page.click("#pierceC")
    assert page.get_attribute("#cover2", "aria-pressed") == "true"
    page.click("#cover0")
    page.click("#pierceA")


def compare_pierce(page):
    for frame in [99, 114, 118, 126, 136]:
        original = seek(page, frame)
        variants = set()
        for key in "BCA":
            button = page.locator("#pierce" + key)
            button.click(timeout=2000)
            assert button.get_attribute("aria-pressed") == "true"
            assert page.input_value("#seek") == str(frame)
            image = page.locator("#field").evaluate("el => el.toDataURL()")
            variants.add(image)
            seek(page, 0)
            assert seek(page, frame) == image
        assert image == original
        assert len(variants) == (1 if frame in (99, 136) else 3)
    page.click("#pierceC")
    page.select_option("#attack", "strike")
    assert page.is_hidden("#pierceChoices")
    page.select_option("#attack", "pierce")
    assert page.is_visible("#pierceChoices")
    assert page.get_attribute("#pierceC", "aria-pressed") == "true"
    page.click("#pierceA")


def pierce_geometry(page):
    # 描画時の座標系で手元・胴・出口・白い芯を測る。画面のズームには依存しない。
    samples = page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const bar = document.querySelector('#seek')
      const rows = []
      const methods = ['ellipse', 'drawImage', 'moveTo', 'lineTo', 'fill']
      const saved = Object.fromEntries(methods.map(k => [k, ctx[k]]))
      let row, points
      const x = (a,b) => ctx.getTransform().transformPoint({x:a,y:b}).x
      ctx.drawImage = function(img,...args) {
        if (args.length === 4 && args[3] > 200 && args[3] < 400 && this.globalAlpha === 1) {
          row.people.push(x(0,-args[3]*.44))
        }
        saved.drawImage.call(this,img,...args)
      }
      ctx.ellipse = function(a,b,rx,ry,...args) {
        if (ry > 45 && rx < ry*.4 && this.globalCompositeOperation === 'lighter') row.ring=x(a,b)
        saved.ellipse.call(this,a,b,rx,ry,...args)
      }
      ctx.moveTo = function(a,b) {points=[x(a,b)];saved.moveTo.call(this,a,b)}
      ctx.lineTo = function(a,b) {points.push(x(a,b));saved.lineTo.call(this,a,b)}
      ctx.fill = function(...args) {
        if (this.fillStyle === '#fffce5' && points.length===4) row.core=points
        if (this.fillStyle === '#ffe189' && points.length===4) row.shards.push(Math.min(...points))
        saved.fill.apply(this,args)
      }
      try {
        for (const n of [110,111,112,113,114,133,137,141]) {
          row={n,people:[],shards:[]}
          points=[]
          bar.value=n
          bar.dispatchEvent(new Event('input'))
          rows.push(row)
        }
      } finally { Object.assign(ctx,saved) }
      return rows
    }""")
    for row in samples:
        target, actor = row["people"]
        if row["n"] < 114:
            assert row["core"][0] < actor + 30, row
        if row["n"] >= 133:
            assert row["ring"] > target + 60, row
            assert min(row["shards"]) > target + 30, (row["n"], min(row["shards"]), target)
        if row["n"] == 141:
            assert row["core"][0] > 875, row


def check_pierce_sequence(page):
    # 3撃の全コマを順に描く。描画処理の例外、状態の持ち越し、数値や見出しを監視する。
    page.click("#triple")
    seek(page, 0)
    summary = page.evaluate("""() => {
      const bar = document.querySelector('#seek')
      const ctx = document.querySelector('#field').getContext('2d')
      const fill = ctx.fillText
      const failures = []
      const hp = new Set()
      let words
      ctx.fillText = function(value,...args) {
        words.push(String(value))
        fill.call(this,value,...args)
      }
      try {
        for (let n=0; n<=Number(bar.max); n++) {
          words=[]
          bar.value=n
          bar.dispatchEvent(new Event('input'))
          const hit = n<220 ? 0 : n<350 ? 1 : 2
          const local = n-130*hit
          const health = 80 - 18*(hit+(local>=129 ? 1 : 0))
          const text = words.find(word => word.endsWith(' / 80'))
          if (text) hp.add(text)
          if ((text && text!==health+' / 80') || words.includes('通常') || words.includes('強力') ||
              !words.includes('一方攻撃　　'+(hit+1)+' / 3') ||
              (local>=62 && !words.includes('18')) ||
              (local>=129)!==words.includes('ダメージ') ||
              !ctx.getTransform().isIdentity || ctx.globalAlpha!==1 ||
              ctx.globalCompositeOperation!=='source-over') failures.push(n)
        }
      } finally {ctx.fillText=fill}
      return {failures,hp:[...hp]}
    }""")
    assert not summary["failures"], summary["failures"][:10]
    assert summary["hp"] == ["80 / 80", "62 / 80", "44 / 80", "26 / 80"]


def compare_power_pierce(page):
    assert page.input_value("#attack") == "pierce"
    assert page.input_value("#seek") == "133"
    # 見出しと進行の菱形の間を空け、長い段階名でも重ならないようにする。
    gap = page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const bar = document.querySelector('#seek')
      const fill = ctx.fillText, move = ctx.moveTo, line = ctx.lineTo
      let left, right = 0
      ctx.fillText = function(text,x,y,...args) {
        if (text==='突き抜け') left=x-this.measureText(text).width
        fill.call(this,text,x,y,...args)
      }
      ctx.moveTo = function(x,y) {
        if (left && y===24 && x>900) right=Math.max(right,x)
        move.call(this,x,y)
      }
      ctx.lineTo = function(x,y) {
        if (left && y===24 && x>900) right=Math.max(right,x)
        line.call(this,x,y)
      }
      try {bar.dispatchEvent(new Event('input'))}
      finally {ctx.fillText=fill;ctx.moveTo=move;ctx.lineTo=line}
      return left-right
    }""")
    assert 10 <= gap <= 60, gap
    assert page.input_value("#power") == "18"
    assert "一点突貫" in page.inner_text("#power option:checked")
    pierce_geometry(page)
    assert page.is_hidden("#pierceB") and page.is_visible("#drift")
    assert page.get_attribute("#cover2", "aria-pressed") == "true"
    assert "4.00" in page.inner_text("#clock")
    for frame, phase in [(114, "命中"), (128, "命中"), (129, "突き抜け"),
                         (137, "残心"), (161, "復帰"), (219, "結果")]:
        image = seek(page, frame)
        assert phase in page.inner_text("#stageName")
        assert page.inner_text("#frameNumber") == f"{frame} コマ"
        seek(page, 20)
        assert seek(page, frame) == image
    for frame in (133, 139):
        variants = set()
        for key in "0132":
            page.click("#cover" + key)
            variants.add(seek(page, frame))
        assert len(variants) == 4, frame
    for frame in (110, 147, 161):
        flowing = seek(page, frame)
        page.click("#drift")
        assert (flowing != seek(page, frame)) == (frame == 147)
        page.click("#drift")
    check_pierce_sequence(page)
    assert "8.68" in page.inner_text("#clock")
    for n in [219, 220, 244, 349, 350, 374, 479]:
        seek(page, n)
        assert str(1 + (n >= 220) + (n >= 350)) + "撃目" in page.inner_text("#stageName")
    page.select_option("#power", "17")
    assert "7.83" in page.inner_text("#clock")
    assert page.is_visible("#pierceB") and page.is_hidden("#covers")
    page.select_option("#power", "19")
    assert page.inner_text("#tier") == "強力"
    assert page.get_attribute("#cover2", "aria-pressed") == "true"
    page.select_option("#power", "18")
    page.click("#single")
    seek(page, 118)
    page.select_option("#attack", "strike")


def compare_strike(page):
    assert page.input_value("#attack") == "strike"
    assert page.input_value("#power") == "18"
    assert "圧殺" in page.inner_text("#power option:checked")
    assert page.is_hidden("#slashD")
    assert "4.00" in page.inner_text("#clock")
    for frame, expected in [(61, "通常"), (62, "強力"), (128, "強力")]:
        seek(page, frame)
        assert page.inner_text("#tier") == expected
    assert "命中" in page.inner_text("#stageName")
    seek(page, 129)
    assert "振り抜き" in page.inner_text("#stageName")
    for frame in [99, 114, 124, 128, 130, 135, 160, 219]:
        image = seek(page, frame)
        seek(page, 0)
        assert seek(page, frame) == image
    page.click("#triple")
    seek(page, 390)
    assert "8.68" in page.inner_text("#clock")
    page.select_option("#power", "17")
    assert "3撃目" in page.inner_text("#stageName")
    assert page.inner_text("#tier") == "通常"
    assert "7.83" in page.inner_text("#clock")
    page.select_option("#power", "18")
    page.click("#single")
    seek(page, 118)
    page.select_option("#attack", "slash")


def compare_slash(page):
    assert page.input_value("#attack") == "slash"
    assert page.input_value("#power", timeout=1500) == "18"
    assert "4.00" in page.inner_text("#clock")
    for frame, tier in [(61, "通常"), (62, "強力"), (114, "強力")]:
        seek(page, frame)
        assert page.inner_text("#tier") == tier
    assert page.get_attribute("#slashD", "aria-pressed", timeout=1500) == "true"
    # Dの白い外縁の描画点を記録し、露出済みの根元が振り抜きまで変形しないことを確認。
    edges = page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const seek = document.querySelector('#seek')
      const lines = []
      const line = ctx.lineTo, fill = ctx.fill
      let points = []
      ctx.lineTo = function(x,y) { points.push([x,y]); line.call(this,x,y) }
      ctx.fill = function(...args) {
        if (this.fillStyle === '#fffef5' && points.length > 100) lines.push(points.slice(-13, -1))
        points = []
        fill.apply(this,args)
      }
      for (const n of [113,122,132,140]) {
        seek.value = n
        seek.dispatchEvent(new Event('input'))
      }
      ctx.lineTo = line
      ctx.fill = fill
      return lines
    }""")
    assert len(edges) == 4 and all(edge == edges[0] for edge in edges)
    # C は解放後に飛ぶ破片が着地時にも残る。
    for frame, count in [(70, 1), (118, 4), (133, 4), (159, 4), (210, 1)]:
        original = seek(page, frame)
        variants = set()
        for key in "ABCD":
            page.click("#slash" + key)
            assert page.input_value("#seek") == str(frame)
            variants.add(page.locator("#field").evaluate("el => el.toDataURL()"))
        assert len(variants) == count, (frame, len(variants))
        assert seek(page, frame) == original
    for frame, phase in [(128, "命中"), (129, "振り抜き"), (137, "残心"), (161, "復帰")]:
        seek(page, frame)
        assert phase in page.inner_text("#stageName")
    page.click("#triple")
    seek(page, 350)
    assert "3撃目" in page.inner_text("#stageName")
    assert page.inner_text("#tier") == "強力"
    page.select_option("#power", "19")
    assert page.inner_text("#tier") == "強力"
    assert page.get_attribute("#seek", "max") == "479"
    page.select_option("#power", "17")
    assert page.locator("#slashOptions button:disabled").count() == 4
    assert "3撃目" in page.inner_text("#stageName")
    assert page.inner_text("#tier") == "通常"
    assert page.get_attribute("#seek", "max") == "431"
    page.click("#single")
    seek(page, 118)
    page.select_option("#power", "12")
    page.select_option("#attack", "pierce")


def check_magic_motion(page):
    # 実際に描いた槌の柄と、刃の中心の変換を追う。
    for key in ("hammer", "blade"):
        page.select_option("#attack", key)
        rows = page.evaluate("""key => {
          const ctx = document.querySelector('#field').getContext('2d')
          const bar = document.querySelector('#seek')
          const method = key === 'hammer' ? 'moveTo' : 'bezierCurveTo'
          const original = ctx[method]
          const rows = []
          ctx[method] = function(x,y,...args) {
            if (key === 'hammer' ? x === -142 && y === -8 : x === 42 && y === -74) {
              const m = this.getTransform()
              rows.push([Math.atan2(m.b,m.a), m.e, m.f, this.globalAlpha])
            }
            original.call(this,x,y,...args)
          }
          try {
            const frames = key === 'hammer' ? [99,113,123,128,129,131,134,143,150,157] : [99,106,111,113,114,116,119]
            for (const frame of frames) {
              bar.value = frame
              bar.dispatchEvent(new Event('input'))
            }
          } finally { ctx[method] = original }
          return rows
        }""", key)
        assert len(rows) == (9 if key == "hammer" else 7)
        if key == "hammer":
            assert 1 > rows[7][3] > rows[8][3] > 0
            angles = [r[0] for r in rows]
            assert angles[1] < angles[0] - 1
            assert angles[1] < angles[2] < angles[3] < angles[4]
            assert abs(angles[4]) < .01 and rows[4] == rows[5]
            assert rows[4][2] - rows[3][2] > 25
        else:
            assert 0 < rows[5][1] - rows[4][1] < 26
            assert rows[6][1] - rows[5][1] > 75
            assert rows[6][2] < rows[4][2]


def check_hammer_clearance(page):
    # 槌の外周が体力バーの下端（111）に触れないことを実際の変換で測る。
    page.select_option("#attack", "hammer")
    top = page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const bar = document.querySelector('#seek')
      const move = ctx.moveTo, ys = []
      ctx.moveTo = function(x, y) {
        if (x === -142 && y === -8) {
          const m = this.getTransform()
          ys.push((m.f - Math.abs(m.b)*54 - Math.abs(m.d)*64) / 1.2)
        }
        move.call(this,x,y)
      }
      try {
        for (let frame = 113; frame <= 144; frame++) {
          bar.value = frame
          bar.dispatchEvent(new Event('input'))
        }
      } finally { ctx.moveTo = move }
      return Math.min(...ys)
    }""")
    assert 118 < top < 240, top


def check_flash_taper(page):
    # 刃の白い芯を実際のパスから測る。両端の余韻を残しつつ細くする。
    widths = page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const bar = document.querySelector('#seek')
      const {moveTo, lineTo, fill} = ctx
      let points, width
      ctx.moveTo = function(x,y) { points = [x]; moveTo.call(this,x,y) }
      ctx.lineTo = function(x,y) { points.push(x); lineTo.call(this,x,y) }
      ctx.fill = function(...args) {
        if (this.fillStyle === '#ffffff' && this.shadowBlur > 0 &&
            points?.length === 4 && points[0] === 0 && points[2] === 0)
          width = points[3] - points[1]
        fill.apply(this,args)
      }
      try {
        return [8,15,22,28,36].map(age => {
          width = 0
          bar.value = 114 + age
          bar.dispatchEvent(new Event('input'))
          return width
        })
      } finally { Object.assign(ctx,{moveTo,lineTo,fill}) }
    }""")
    peak, middle, late, tail, end = widths
    assert peak > 18 and peak > middle > late > tail > end == 0, widths
    assert .45 < late / peak < .65, widths


def check_cast_origin(page):
    rings = page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const ellipse = ctx.ellipse, result = []
      ctx.ellipse = function(x,y,rx,ry,...args) {
        if (rx === 166 && ry === 166) {
          const p = this.getTransform().transformPoint({x,y})
          result.push([p.x,p.y])
        }
        ellipse.call(this,x,y,rx,ry,...args)
      }
      try {
        for (const n of [80,88,96,102,111,114]) {
          const bar=document.querySelector('#seek')
          bar.value=n
          bar.dispatchEvent(new Event('input'))
        }
      } finally { ctx.ellipse = ellipse }
      return result
    }""")
    assert len(rings) == 3 and rings[0] == rings[1] == rings[2], rings
    # 実際の外周の命中点と物理斬撃の白い光軸を画面座標で照合する。
    assert page.evaluate("""() => {
      const ctx = document.querySelector('#field').getContext('2d')
      const {moveTo,lineTo} = ctx
      let arc, light, points, radius, rim, core, camera
      const screen = (x,y) => ctx.getTransform().transformPoint({x,y})
      ctx.moveTo = function(x,y) {
        points = [screen(x,y)]
        radius = y === 0 ? -x : null
        if (x === -185 && y === 0) light = [screen(-185,0), screen(185,0)]
        moveTo.call(this,x,y)
      }
      ctx.lineTo = function(x,y) {
        points.push(screen(x,y))
        if (this.shadowBlur === 16 && points.length > 20) {
          arc = points
          camera = this.getTransform()
        }
        lineTo.call(this,x,y)
      }
      const fill = ctx.fill
      ctx.fill = function(...args) {
        if (radius === 188) rim = this.fillStyle
        if (radius === 185) core = this.fillStyle
        fill.apply(this,args)
      }
      const draw = n => {
        light = arc = null
        const bar = document.querySelector('#seek')
        bar.value = n
        bar.dispatchEvent(new Event('input'))
      }
      try {
        draw(113)
        if (light) return false
        draw(114)
        if (!light || !arc || core !== '#ffffff') return false
        // 閃光の縁は薄い寒色、芯は白。退色が始まる前の塗りを検査する。
        const rgb = rim.match(/[0-9.]+/g).map(Number)
        if (!(rgb[2] > rgb[0] && rgb[0] >= 180)) return false
        const mid = arc.length / 2, hit = arc[mid-1], prev = arc[mid-2]
        const [a,b] = light
        const dx = b.x-a.x, dy = b.y-a.y
        const error = Math.abs(dx*(hit.y-prev.y)-dy*(hit.x-prev.x))
        if (error > .025 * Math.hypot(dx,dy)*Math.hypot(hit.x-prev.x,hit.y-prev.y)) return false
        const contact = camera.inverse().transformPoint(hit)
        const centered = () => {
          const tip = camera.transformPoint(contact)
          return light && Math.hypot((light[0].x+light[1].x)/2-tip.x,
            (light[0].y+light[1].y)/2-tip.y) < .1
        }
        if (!centered()) return false
        draw(120)
        return centered() && light[0].x < a.x && light[1].x > b.x
      } finally { Object.assign(ctx,{moveTo,lineTo,fill}) }
    }""")


def check_infused_release(page):
    # 停止中は接点に留まり、カメラだけが揺れる。解除後に振り抜き・貫通が進む。
    for key in ("enchantSlash", "enchantPierce"):
        page.select_option("#attack", key)
        samples = page.evaluate("""key => {
          const ctx = document.querySelector('#field').getContext('2d')
          const {moveTo,lineTo,fill} = ctx, rows = []
          let points, sample
          ctx.moveTo = function(x,y) {
            points = [[x,y]]
            moveTo.call(this,x,y)
          }
          ctx.lineTo = function(x,y) {
            points.push([x,y])
            const m = this.getTransform()
            if (key === 'enchantPierce' && this.shadowBlur === 12 && x === -67 && y === -5)
              sample = [m.e, Math.hypot(m.c,m.d)/Math.hypot(m.a,m.b), m.f]
            lineTo.call(this,x,y)
          }
          try {
            const bar = document.querySelector('#seek')
            ctx.fill = function(...args) {
              if (key === 'enchantSlash' && this.shadowBlur === 16 && points.length > 20) {
                const n = points.length / 2
                const widths = points.slice(0,n).map(([x,y],i) => {
                  const [a,b] = points[2*n-i-1]
                  return Math.hypot(x-a,y-b)
                })
                sample = [points[n-1][1], Math.max(...widths), this.getTransform().f]
              }
              fill.apply(this,args)
            }
            for (const frame of [114,116,126,129,136,142]) {
              sample = null
              bar.value=frame
              bar.dispatchEvent(new Event('input'))
              rows.push(sample)
            }
          } finally { Object.assign(ctx,{moveTo,lineTo,fill}) }
          return rows
        }""", key)
        if key == "enchantSlash":
            assert samples[0][0] == samples[2][0] == samples[3][0], samples
            assert samples[4][0] - samples[0][0] > 110 and samples[4][1] > 55, samples
        else:
            assert abs(samples[2][0] - samples[0][0]) < 1, samples
            assert samples[4][0] - samples[2][0] > 200, samples
            assert samples[2][1] < 1.3 and samples[4][1] > 1.8, samples
        assert abs(samples[1][2] - samples[0][2]) > 1, samples
    page.select_option("#attack", "enchantSlash")


def check_power_infused(page):
    assert page.input_value("#power") == "18" and page.is_enabled("#power")
    check_cast_origin(page)
    check_infused_release(page)
    for key in ("enchantSlash", "enchantStrike", "enchantPierce"):
        page.select_option("#attack", key)
        page.select_option("#power", "17")
        seek(page, 114)
        assert page.inner_text("#tier") == "通常" and page.input_value("#hold") == "15"
        page.select_option("#power", "18")
        assert page.inner_text("#tier") == "強力" and page.input_value("#hold") == "24"
        assert page.input_value("#seek") == "114" and "4.00" in page.inner_text("#clock")
        page.click("#triple")
        assert "9.23" in page.inner_text("#clock")
        for hit in range(3):
            offset = 145 * hit
            gate = seek(page, offset + 89)
            impact = seek(page, offset + 119)
            page.click("#flash")
            assert seek(page, offset + 119) != impact
            page.click("#baseline")
            seek(page, offset + 148)
            assert seek(page, offset + 119) == impact
            assert seek(page, offset + 89) == gate
            page.click("#m5")
            assert page.input_value("#seek") == str(offset + 129)
        page.click("#single")
        seek(page, 116)
        page.select_option("#power", "19")
        assert page.inner_text("#tier") == "強力"
    page.select_option("#attack", "blade")
    assert page.input_value("#power") == "18"
    page.select_option("#attack", "enchantSlash")
    assert page.input_value("#power") == "19"
    page.select_option("#power", "12")
    seek(page, 116)


def check_infused(page):
    assert page.input_value("#attack") == "enchantSlash"
    assert page.input_value("#seek") == "116"
    check_cast_origin(page)
    for key, name in zip(("enchantSlash", "enchantStrike", "enchantPierce"),
                         ("纏わせ、断つ", "憔悴せよ", "芯まで割れろ")):
        page.select_option("#attack", key)
        assert page.is_enabled("#power") and page.input_value("#power") == "12"
        if key == "enchantPierce":
            # 針の後端が、傾いた術者の顔の中心より前にあること。
            assert page.evaluate("""() => {
              const ctx = document.querySelector('#field').getContext('2d')
              const {drawImage, moveTo} = ctx
              let face, margin = Infinity
              ctx.drawImage = function(img,...args) {
                if (args.length === 4 && args[3] > 260 && args[3] < 340)
                  face = this.getTransform().transformPoint({x:0,y:-args[3]*.61}).x
                drawImage.call(this,img,...args)
              }
              ctx.moveTo = function(x,y) {
                if (x <= -92 && y === 0 && this.shadowBlur === 12)
                  margin = Math.min(margin, this.getTransform().transformPoint({x,y}).x - face)
                moveTo.call(this,x,y)
              }
              try {
                for (let n=101; n<=120; n++) {
                  const bar=document.querySelector('#seek')
                  bar.value=n
                  bar.dispatchEvent(new Event('input'))
                }
              } finally { Object.assign(ctx,{drawImage,moveTo}) }
              return Number.isFinite(margin) && margin > 48
            }""")
        assert name in page.inner_text("#power option:checked")
        assert page.inner_text("#m2") == "付与" and page.inner_text("#m3") == "接近"
        assert "3.72" in page.inner_text("#clock")
        page.click("#triple")
        assert "8.38" in page.inner_text("#clock")
        for hit in range(3):
            start = 129 * hit
            gate = seek(page, start + 88)
            impact = seek(page, start + 118)
            page.click("#flash")
            assert seek(page, start + 118) != impact
            page.click("#baseline")
            seek(page, start + 146)
            assert seek(page, start + 118) == impact
            assert seek(page, start + 88) == gate
            page.click("#m4")
            assert page.input_value("#seek") == str(start + 114)
        page.click("#single")
        seek(page, 116)
    page.select_option("#attack", "blade")
    assert page.input_value("#power") == "18"
    page.reload()
    page.wait_for_selector("#m8")
    page.select_option("#attack", "blade")


def check_power_magic(page):
    assert page.is_enabled("#power") and page.input_value("#power") == "18"
    check_flash_taper(page)
    check_hammer_clearance(page)
    for key in ("blade", "hammer", "needle"):
        page.select_option("#attack", key)
        contact = 129 if key == "hammer" else 114
        page.select_option("#power", "17")
        seek(page, contact)
        assert page.inner_text("#tier") == "通常"
        assert page.input_value("#hold") == "15"
        page.select_option("#power", "18")
        assert page.inner_text("#tier") == "強力"
        assert page.input_value("#seek") == str(contact)
        assert page.input_value("#hold") == "24"
        page.click("#triple")
        for hit in range(3):
            start = (contact + 31) * hit
            at = start + contact
            gate = seek(page, start + 89)
            impact = seek(page, at + 5)
            page.click("#flash")
            assert seek(page, at + 5) != impact
            page.click("#baseline")
            seek(page, at + 27)
            assert seek(page, at + 5) == impact
            assert seek(page, start + 89) == gate
            page.click("#m5")
            assert page.input_value("#seek") == str(at + 15)
        page.click("#single")
        seek(page, contact)
        page.select_option("#power", "19")
        assert page.inner_text("#tier") == "強力"
        page.select_option("#power", "18")
    page.select_option("#attack", "blade")
    page.select_option("#power", "12")


def check_magic(page):
    assert page.input_value("#attack") == "blade"
    assert "遠隔" in page.inner_text("header span")
    frames = set()
    for key, name in zip(["blade", "hammer", "needle"], "刃槌針"):
        assert page.locator(f"#attack option[value={key}]").count() == 1, key
        page.select_option("#attack", key)
        assert page.is_enabled("#power") and page.input_value("#power") == "12"
        assert name in page.inner_text("#power option:checked")
        assert page.inner_text("#m3") == "飛翔"
        page.click("#triple")
        extra = 15 if key == "hammer" else 0
        assert ("9.13" if extra else "8.38") in page.inner_text("#clock")
        for hit in range(3):
            offset = (129 + extra) * hit
            seek(page, offset + 82)
            page.click("#m2")
            assert page.input_value("#seek") == str(offset + 75)
            if hit:
                page.select_option("#attack", "slash")
                assert page.inner_text("#stageName").startswith(str(hit + 1))
                page.select_option("#attack", key)
            gate = seek(page, offset + 85)
            seek(page, offset + 99)
            assert gate == seek(page, offset + 85)
            flight = seek(page, offset + 108)
            assert flight not in frames
            frames.add(flight)
            impact_frame = offset + 114 + extra + (24 if key == "blade" else 4)
            impact = seek(page, impact_frame)
            page.click("#flash")
            assert impact != seek(page, impact_frame)
            page.click("#baseline")
            seek(page, offset + 142)
            assert impact == seek(page, impact_frame)
            assert flight == seek(page, offset + 108)
        page.click("#single")
        page.click("#m4")
        assert page.input_value("#seek") == str(114 + extra)
        assert page.inner_text("#tier") == "通常"
        page.click("#m5")
        assert page.input_value("#seek") == str(122 + extra)
        assert page.evaluate("""() => {
          const ctx = document.querySelector('#field').getContext('2d')
          const draw = ctx.drawImage, people = []
          ctx.drawImage = function(img,...args) {
            if (args.length === 4 && args[3] > 260 && args[3] < 340)
              people.push(this.getTransform().e)
            draw.call(this,img,...args)
          }
          try { document.querySelector('#m4').click() } finally { ctx.drawImage = draw }
          return people.length === 2 && Math.min(...people) < 480 && Math.max(...people) > 960
        }""")
    page.select_option("#attack", "pierce")
    assert "近接" in page.inner_text("header span")
    assert page.input_value("#power") == "18" and page.is_enabled("#power")
    assert page.inner_text("#m3") == "接近"


def check(browser):
    pages = [browser.new_page() for _ in range(2)]
    errors = []
    for page, name in zip(pages, ["gemria-battle-tempo.html", "index.html"]):
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto((ROOT / name).as_uri())
        page.wait_for_selector("#m8", timeout=5000)
    original, lab = pages
    check_power_infused(lab)
    check_infused(lab)
    check_power_magic(lab)
    check_magic(lab)
    check_magic_motion(lab)
    # 閃光を切った調整案を近接比較へ持ち越さない。
    lab.reload()
    lab.wait_for_selector("#m8")
    lab.select_option("#attack", "pierce")
    seek(lab, 133)
    compare_power_pierce(lab)
    compare_strike(lab)
    compare_slash(lab)
    assert lab.input_value("#attack", timeout=1000) == "pierce"
    assert "貫通" in lab.get_attribute("#field", "aria-label")
    assert lab.input_value("#seek") == "118"
    compare_drift(lab)
    compare_cover(lab)
    compare_pierce(lab)
    impact = seek(lab, 118)
    lab.click("#variant")
    lab.click("#flash")
    assert seek(lab, 118) != impact
    lab.click("#flash")
    lab.click("#baseline")
    assert seek(lab, 118) == impact
    lab.select_option("#attack", "strike")
    assert seek(lab, 118) != impact
    lab.select_option("#attack", "slash")
    # 中央の VS と、取り除いた上部の分類ラベルだけを原本に反映する。
    original.evaluate("""() => {
      const proto = CanvasRenderingContext2D.prototype
      const draw = proto.fillText
      proto.fillText = function(text, ...args) {
        if (text === '通常') {
          this.save()
          this.fillStyle = '#080d16'
          this.fillRect(616, 4, 118, 40)
          this.restore()
          return
        }
        return draw.call(this, text === '対' ? 'VS' : text, ...args)
      }
    }""")
    for count, last, duration in [(1, 203, "3.72"), (3, 431, "7.83")]:
        for page in pages:
            page.click("#single" if count == 1 else "#triple")
            page.wait_for_function("document.querySelector('#seek').value > 1")
            assert page.locator("#seek").get_attribute("max") == str(last)
            assert duration in page.inner_text("#clock")
        frames = [0, 24, 62, 90, 99, 113, 114, 121, 122, 130, 144, 145, 155, 173, 203]
        if count == 3:
            frames.extend([204, 228, 317, 318, 342, 431])
        for frame in frames:
            assert seek(original, frame) == seek(lab, frame), (count, frame)
        print(count, len(frames), duration)
    for frame in [98, 109, 114, 121, 130, 145, 228, 342, 431]:
        slash = seek(lab, frame)
        lab.select_option("#attack", "strike")
        strike = seek(lab, frame)
        assert strike != slash
        seek(lab, 0)
        assert seek(lab, frame) == strike
        lab.select_option("#attack", "pierce")
        assert lab.input_value("#seek") == str(frame)
        pierce = seek(lab, frame)
        assert pierce not in (strike, slash)
        seek(lab, 0)
        assert seek(lab, frame) == pierce
        lab.select_option("#attack", "slash")
        assert seek(lab, frame) == slash
    lab.click("#forward")
    assert lab.input_value("#seek") == "431"
    lab.click("#backward")
    assert lab.input_value("#seek") == "430"
    lab.click("#single")
    baseline = seek(lab, 118)
    lab.click("#variant")
    lab.click("#lab summary")
    lab.locator("#speed4").select_option("0.5")
    assert "3.85" in lab.inner_text("#clock")
    lab.click("#flash")
    assert seek(lab, 118) != baseline
    lab.click("#baseline")
    assert seek(lab, 118) == baseline
    assert "3.72" in lab.inner_text("#clock")
    lab.locator("#hold").press("ArrowRight")
    assert lab.inner_text("#duration") == "16 コマ"
    lab.select_option("#return", "11")
    assert lab.get_attribute("#seek", "max") == "215"
    lab.click("#baseline")
    assert lab.get_attribute("#seek", "max") == "203"
    sample = lab.locator("#field").screenshot()
    for image in lab.locator("#images input").all():
        image.set_input_files({"name": "test.png", "mimeType": "image/png", "buffer": sample})
        lab.wait_for_function("data => document.querySelector('#field').toDataURL() !== data",
                              arg=baseline, timeout=3000)
        lab.click("#restore")
        assert seek(lab, 118) == baseline
    lab.locator("#images input").first.set_input_files(
        {"name": "bad.png", "mimeType": "image/png", "buffer": b"bad"})
    lab.wait_for_selector("#notice")
    assert seek(lab, 118) == baseline
    lab.click("#sound")
    lab.click("#start")
    lab.wait_for_function("document.querySelector('#seek').value > 10")
    lab.click("#play")
    assert lab.inner_text("#play") == "▶ 再生"
    # 120Hzでは末尾の1コマに複数回描画が入る。
    lab.evaluate("""() => {
      window.requestAnimationFrame = cb => { window.drawNext = cb; return 1 }
      performance.now = () => 0
      document.querySelector('#sound').click()
      document.querySelector('#loop').click()
      const start = performance.now()
      for (const ms of [3705, 3713, 3721, 3729]) window.drawNext(start + ms)
    }""")
    assert int(lab.input_value("#seek")) < 10
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as runtime:
        chrome = runtime.chromium.launch(channel="chrome")
        try:
            check(chrome)
        finally:
            chrome.close()
