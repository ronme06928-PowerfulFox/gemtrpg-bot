import { drift } from './backdrop.js'
import { remainingHp } from './pieces.mjs'
import { drawSlash } from '../../static/js/battle/duel/attacks.js'
import { regalia, inscription } from './regalia.mjs'
import { duelFilm } from './duel_film.mjs'
import { smooth, sat, mix, damagePosition } from './scene.mjs'

const gold = '#efd092', paper = '#fff5dc'
const teams = ['#8be8ff', '#ff9985']
const sampleNames = ['リュカ', '遺跡の番兵', 'ミレイ', '鋼の斥候']
const sampleHp = [56, 80, 34, 42], sampleMp = [23, 18, 35, 12], speed = [7, 5, 3, 2]
const { sin, cos, PI } = Math

// 画像の透過余白を含めず、足裏の中央を回転軸とする。
const crops = [[127, 40, 574, 682], [123, 16, 598, 729], [126, 40, 519, 680], [195, 49, 432, 675]]

export function renderer(canvas, art, roster, overlay = false, jeweled = false) {
  const names = roster?.map(p => p.name) ?? sampleNames
  const hp = roster?.map(p => p.hp) ?? sampleHp
  const mp = roster?.map(p => p.mp) ?? sampleMp
  const maxHp = id => roster?.[id].max ?? hp[id]
  const c = canvas.getContext('2d', { alpha: overlay })
  const paint = (alpha, fn) => {
    if (alpha <= 0) return
    c.save()
    c.globalAlpha *= sat(alpha)
    fn()
    c.restore()
  }
  function gradient(x, y, X, Y, ...colors) {
    const g = c.createLinearGradient(x, y, X, Y)
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col))
    return g
  }
  function rect(x, y, w, h, fill) {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }
  function shape(fill, stroke, width = 1) {
    if (fill) { c.fillStyle = fill; c.fill() }
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke() }
  }
  function path(points, fill, stroke, width) {
    c.beginPath()
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
    if (fill) c.closePath()
    shape(fill, stroke, width)
  }
  const line = (x, y, X, Y, color, width) => path([[x, y], [X, Y]], null, color, width)
  function ellipse(x, y, w, h, fill, stroke, width) {
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, 2 * PI)
    shape(fill, stroke, width)
  }
  function bloom(x, y, w, h, col) {
    c.save()
    c.translate(x, y)
    c.scale(w, h)
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, col)
    g.addColorStop(1, col.slice(0, 7) + '00')
    rect(-1, -1, 2, 2, g)
    c.restore()
  }
  function diamond(x, y, r, fill, edge, h = r) {
    path([[x, y - h], [x + r, y], [x, y + h], [x - r, y]], fill, edge)
  }
  function star(x, y, r, color = paper) {
    path(Array.from({ length: 8 }, (_, i) => {
      const a = i * PI / 4, d = i % 2 ? .21 : 1
      return [x + cos(a) * d * r, y + sin(a) * d * r * 1.4]
    }), color)
  }
  function type(value, x, y, px, color = paper, align = 'center', serif = false, width = 1200, family = '') {
    c.font = family || (serif ? `bold ${px}px Georgia,"Yu Mincho",serif` : `bold ${px}px "Yu Gothic UI",Meiryo,sans-serif`)
    c.textBaseline = 'middle'
    c.textAlign = align
    c.lineJoin = 'round'
    c.strokeStyle = '#090d19db'
    c.lineWidth = Math.max(2, px / 9)
    c.strokeText(value, x, y, width)
    c.fillStyle = color
    c.fillText(value, x, y, width)
  }
  const craft = regalia({ c, gradient, path, ellipse, line, diamond, star, bloom, type })
  const jewels = jeweled && craft
  function cut(x, y, w, h, r, fill, edge, width) {
    path([[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r],
      [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r], [x + r, y]], fill, edge, width)
  }
  function scenery(s) {
    const z = 1 + s.zoom * .4
    const w = z * 1200, h = w * art[0].height / art[0].width
    c.drawImage(art[0], 600 - w / 2 + (s.pan || 0), 487 - h * .72 + (s.tilt || 0), w, h)
    rect(0, 0, 1200, 675, gradient(0, 0, 0, 675, '#04102078', '#030e1c1a', '#07112022', '#050d1cbd'))
    const edge = c.createRadialGradient(600, 326, 215, 600, 326, 700)
    edge.addColorStop(0, '#060c1900')
    edge.addColorStop(1, '#040818c9')
    rect(0, 0, 1200, 675, edge)
    paint(s.focus * (s.labels ? .21 : .59), () => rect(0, 0, 1200, 675, '#030814'))
    const overview = s.labels && !s.done ? s.boardInfo : (1 - s.focus) * (1 - (s.bridge?.caption || 0))
    paint(overview, () => {
      const rule = gradient(0, 0, 1200, 0, '#c9a56800', gold, '#c9a56800')
      line(40, 61, 1160, 61, rule)
      cut(473, 38, 254, 46, 23, '#0b1423ef', gold)
      for (const d of [-1, 1]) {
        diamond(600 + d * 127, 61, 6, gold)
        diamond(600 + d * 142, 61, 3, gold)
      }
      type('遺跡の見張り台', 600, 62, 23, paper, 'center', true)
    const label = s.newRound ? '再整列' : s.done ? '対決終了' : title + '  ' + (index + 1) + ' / ' + matches.length
    if (jewels) return jewels.guide(label,matches.length,s.done ? -1 : index,
      matches.map(m => s.f >= m.hit ? teams[m.winner] ?? gold : null))
    type(label, 526, 22, 17, paper)
      type('味　方', 79, 44, 18, teams[0])
      type('敵　陣', 1121, 44, 18, teams[1])
    })
  }

  function motes(s) {
    for (let i = 0; i < 62; i++) {
      const x = (i * 347 + sin(i + s.f * .014) * 13 + 30) % 1200
      const y = 620 - ((i * 121 + s.f * (.23 + (i % 7) * .06)) % 560)
      paint(.32 + .26 * sin(i * 4 + s.f * .05), () => {
        const col = i % 3 ? '#96eaff' : gold
        bloom(x, y, 8, 8, col + '6e')
        if (i % 8) rect(x, y, 2, 2, col)
        else star(x, y, 3, col)
      })
    }
  }

  function gate(s) {
    const p = s.window
    if (!p) return
    const w = 546 * p, left = 600 - w
    const g = gradient(0, 54, 0, 621, '#fff6ce', '#c59850', '#ffefbe', '#af7c3a', '#ffe9ad')
    paint(p * 4, () => {
      c.beginPath()
      c.rect(left, 40, 2 * w, 604)
      c.clip()
      cut(54, 54, 1092, 566, 30, gradient(0, 54, 0, 620, '#101c37fa', '#0f213070', '#0c18384a', '#0a1121f8'))
      bloom(385, 320, 334, 244, '#3d94e040')
      bloom(815, 320, 334, 244, '#c24b4b38')
      for (const d of [-1, 1]) {
        const x = 600 + d * 540
        for (const k of [0, 1, 2]) {
          path([[x, 122 + k * 23], [x - d * (200 + k * 49), 480], [x, 480]], '#becfff05')
        }
      }
      rect(55, 497, 1090, 122, gradient(0, 497, 0, 619, '#08111ce0', '#10192a', '#0e1629'))
      line(55, 497, 1145, 497, '#d8b77c9c')
    })
    paint(sat(p * 6), () => {
      for (const d of [-1, 1]) {
        c.save()
        c.translate(600, 0)
        c.scale(d, 1)
        const r = Math.min(w, 32)
        path([[0, 54], [w - r, 54], [w, 54 + r], [w, 620 - r], [w - r, 620], [0, 620]], null, g, 2)
        if (w > 60) {
          path([[0, 61], [w - 37, 61], [w - 7, 91], [w - 7, 583], [w - 37, 613], [0, 613]], null, '#e9c27c83')
          for (const y of [54, 620]) {
            const dy = y === 54 ? 1 : -1
            path([[w - 108, y], [w - 51, y + dy * 6], [w, y + dy * 57], [w, y + dy * 111],
              [w - 9, y + dy * 64], [w - 65, y + dy * 10]], '#d5ae6a')
            diamond(w - 20, y + dy * 20, 12, '#18253b', gold)
            star(w - 20, y + dy * 20, 6, gold)
          }
        }
        bloom(w, 338, 45, 350, '#ffca6230')
        diamond(w, 338, 9, '#0d1421', gold, 24)
        diamond(w, 338, 4, gold, null, 12)
        paint(1 - smooth((p - .67) / .33), () => bloom(w, 338, 42, 420, '#ffe495ad'))
        c.restore()
      }
      diamond(600, 54, 13, '#101d34', gold)
      star(600, 54, 8)
      diamond(600, 620, 8, gold)
    })
  }

  // 歩み寄った二人の中点に光を結び、窓の縁とVSへ引き継ぐ。
  function opening(s) {
    const seed = smooth((s.u - .37) / .23) * (1 - smooth((s.u - .69) / .27))
    const energy = seed * s.step
    paint(energy, () => {
      c.globalCompositeOperation = 'lighter'
      const radius = 24 + s.window * 150
      const y = 355 - 87 * s.zoom
      bloom(600, y, 136, 159, '#ffe5ae4a')
      bloom(600, y, 360, 4, '#ffe4a293')
      bloom(600, y, 7, 264, '#fffdd8aa')
      for (const sign of [-1, 1]) {
        const a = s.actors[sign === -1 ? 0 : 1]
        for (let j = 0; j < 16; j++) {
          const p = sat((s.u - .34) * 3.8 - j * .028)
          const x = mix(a.x, 600, p) + sign * sin(j * 2.5) * 42 * sin(PI * p)
          const py = mix(a.ground, y, p * p)
          star(x, py, 2 + j % 4, teams[a.id])
        }
      }
      c.translate(600, y)
      for (const r of [radius, radius * 1.32]) ellipse(0, 0, r, r, null, '#ffdc8c88')
      star(0, 0, 26 + 14 * sin(s.u * PI))
      c.rotate(.72 * s.u)
      for (let i = 0; i < 16; i++) {
        c.rotate(PI / 8)
        if (i % 4 === 0) diamond(0, radius, 5, gold, paper, 11)
        else line(0, radius * 1.2, 0, radius * 1.32, gold)
      }
    })
    paint(s.zoom * smooth((s.window - .2) * 2), () => {
      c.translate(600, 322)
      c.rotate(.0015 * s.f)
      for (const r of [122, 132, 139]) ellipse(0, 0, r, r, null, '#ebc78138')
      for (let i = 0; i < 48; i++) {
        c.rotate(PI / 24)
        if (i % 6 === 0) diamond(0, 132, 4, '#d8b3694f', '#f4da9f63', 10)
        else line(0, 132, 0, 126, '#e4c48656')
      }
    })
  }

  function ground(a, s) {
    const { x, h, id } = a, y = a.ground || a.y
    const col = teams[roster ? Number(roster[id].side === 'enemy') : id % 2], r = h * .39
    bloom(x, y, r * 1.4, 25, '#000000f8')
    ellipse(x, y, r * .78, 9, '#02071598')
    if (id >= 2) return
    const ring = s.world ? s.focus * (a.key === s.lead ? 1 : s.step) : (s.done ? 1 - smooth(s.v) : 1)
    paint((1 - s.window * (s.labels ? .32 : .8)) * ring, () => {
      bloom(x, y, r * 1.65, 39, col + '96')
      ellipse(x, y, r, 14, null, col, 2)
      ellipse(x, y, r + 6, 17, null, col + '85')
      for (const d of [-1, 1]) diamond(x + d * (r + 6), y, 5, col)
    })
    const lift = a.standing ? 0 : Math.sin(s.step * Math.PI)
    paint(lift, () => {
      for (let i = 0; i < 16; i++) {
        const p = (s.f / 25 + i * .31) % 1
        const px = x - a.dir * (p * 75 + i * 4), py = y - sin(p * PI) * (6 + i * 2)
        bloom(px, py, 16, 9, '#eed5a449')
        star(px, py, 2 * (1 - p), gold)
      }
    })
  }

  function figure(a, s) {
    const [sx, sy, sw, sh] = crops[roster ? roster[a.key].art - 1 : a.key], w = a.h * sw / sh
    c.save()
    c.translate(a.x, a.y)
    c.rotate(a.angle || 0)
    c.scale(-(a.dir || (a.id % 2 ? -1 : 1)), 1)
    if (s.damage && a.id === 1 - s.winner && s.age >= 0 && s.age < 18) {
      c.filter = 'brightness(' + (1 + .95 * (1 - smooth(s.age / 18))) + ')'
    }
    c.drawImage(art[roster ? roster[a.key].art : a.key + 1], sx, sy, sw, sh, -w / 2, -a.h, w, a.h)
    c.restore()
  }

  function remainingSlots(s, id) {
    if (!s.matches) return [speed[id]]
    return s.matches.flatMap(m => {
      const side = m.pair.indexOf(id)
      return side < 0 || m.slots[side] == null || s.f >= m.hit ? [] : [m.slots[side]]
    })
  }

  function slotX(a, count, i) {
    return a.x + (i - (count - 1) / 2) * (a.key % 2 ? 55 : -55)
  }

  function arrow(s) {
    const [a, b] = s.actors
    const left = slotX(a, remainingSlots(s, a.key).length, 0) + 34
    const right = slotX(b, remainingSlots(s, b.key).length, 0) - 34
    for (const i of [0, 1]) {
      const col = teams[i]
      const x = i ? right : left
      const y = i ? b.y - b.h - 48 : a.y - a.h - 48
      const h = i ? 295 : 140
      const end = i ? left : right, ey = i ? a.y - a.h - 48 : b.y - b.h - 48
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(600, h, end, ey)
      shape(null, '#0a1028ab', 6)
      shape(null, col, 2)
      const phase = (s.f / 85 + i / 2) % 1
      bloom(mix(x, end, phase), y * (1 - phase) ** 2 + 2 * h * phase * (1 - phase) + ey * phase ** 2, 12, 12, col)
      c.save()
      c.translate(end, ey)
      c.rotate(Math.atan2(ey - h, end - 600))
      path([[0, 0], [-18, -7], [-13, 0], [-18, 7]], col)
      c.restore()
    }
  }
  function info(a, s) {
    const { x, y, h, key: id } = a
    const col = teams[roster ? Number(roster[id].side === 'enemy') : id % 2], slot = y - h - 48
    const lost = id === 1 - s.winner
    const amount = Math.max(0, hp[id] - (s.damageById?.[id] ?? (lost ? s.damage : 0)))
    const bleed = s.bleedById?.[id] ?? (lost ? s.bleed : 0)
    const w = id < 2 ? 184 : 166, l = x - w / 2
    const slots = remainingSlots(s, id)
    slots.forEach((value, i) => {
      const hot = !s.matches || s.next.slots.includes(value)
      const left = slotX(a, slots.length, i)
      paint(hot ? 1 : .7, () => {
        ellipse(left, slot, 25, 25, '#081527', col, 2)
        ellipse(left, slot, 21, 21, '#162439', '#efd0928e')
        type(value, left, slot, 27, paper, 'center', true)
        if (hot) diamond(left, slot + 25, 4, gold)
      })
    })
    cut(l, y + 23, w, 89, 10, '#081322e8', '#b8c9e640')
    line(l + 14, y + 23, x + w / 2 - 14, y + 23, col, 2)
    type(names[id], x, y + 42, 20, col, 'center', true)
    for (const [label, value, max, tint, cy] of [
      ['HP', amount, maxHp(id), '#68e3b7', y + 71], ['MP', mp[id], roster?.[id].maxMp ?? 40, '#6aafff', y + 95]
    ]) {
      type(label, l + 10, cy, 14, '#d8e5f5', 'left')
      rect(l + 44, cy - 3, w - 96, 7, '#354156')
      rect(l + 44, cy - 3, (w - 96) * value / max, 7, tint)
      type(value, l + w - 12, cy, 18, paper, 'right')
    }
    if (bleed) {
      cut(x - 45, y + 115, 90, 31, 6, '#200e1ce8', '#fe797b')
      c.drawImage(art[5], x - 34, y + 120, 20, 20)
      type('出血 ' + bleed, x + 11, y + 131, 15, '#ffc1bf')
    }
  }

  function roundGuide(s) {
    const { bridge, matches, next, nextIndex } = s
    const index = bridge && bridge.caption > .5 ? nextIndex : s.index
    if (!s.labels) cut(441, 5, 318, 33, 15, '#071325ed', '#c4a16b88')
    const title = next.kind === 'solo' ? '一方攻撃' : 'マッチ'
    type(s.newRound ? '再整列' : s.done ? '対決終了' : title + '  ' + (index + 1) + ' / ' + matches.length, 526, 22, 17, paper)
    const span = overlay ? Math.max(108, (matches.length - 1)*20) : 108
    line(610, 22, 610 + span, 22, '#ab9464')
    matches.forEach((m, i) => {
      const x = 610 + i * span / Math.max(1, matches.length - 1)
      diamond(x, 22, 8, s.f >= m.hit ? teams[m.winner] ?? gold : '#0e1421', gold)
      if (index === i && !s.done) diamond(x, 22, 12, '#fff2c012', paper)
    })
    if (s.cue && !s.labels) paint(s.cue, () => {
      const a = s.actors.find(p => p.key === s.lead)
      const b = s.actors[1 - a.id]
      const col = teams[a.id]
      cut(359, 598, 482, 58, 17, '#081425f5', col)
      type(names[a.key], 473, 627, 23, col, 'center', true)
      type('仕掛ける →', 600, 627, 17, gold)
      type(names[b.key], 727, 627, 23, teams[b.id], 'center', true)
      const y = a.y - a.h - 23
      path([[a.x - 14, y - 8], [a.x, y - 3], [a.x + 14, y - 8], [a.x, y + 8]], col, paper)
    })
    if (!bridge) return
    const same = bridge.keep.length === 2
    const y = same ? 125 : 87
    paint(bridge.caption, () => {
      cut(290, y - 34, 620, 68, 23, '#091326f7', '#dcba7a')
      type(same ? '次のスロット' : '次のマッチ', 600, y - 13, 18, gold)
      type('VS', 600, y + 12, 23, paper, 'center', true)
      next.pair.forEach((key, i) => {
        const d = i ? 1 : -1
        type(names[key], 600 + d * 145, y + 9, 24, teams[i], 'center', true)
        ellipse(600 + d * 259, y, 19, 19, '#142439', teams[i], 2)
        type(next.slots[i], 600 + d * 259, y, 22, paper, 'center', true)
        const a = s.actors.find(p => p.key === key)
        const top = a.y - a.h
        const r = a.h * .43
        bloom(a.x, a.y, r * 1.4, 20, teams[i] + '80')
        if (!same) {
          const cy = top - 22 + 3 * sin(s.f * .24)
          path([[a.x - 13, cy - 6], [a.x, cy], [a.x + 13, cy - 6], [a.x, cy + 9]],
            teams[i], paper)
        }
      })
    })
  }

  function gem(x, y, col, power, scale) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    if (jewels) {
      jewels.crystal(teams.indexOf(col),power)
      c.restore()
      return
    }
    bloom(0, 0, 95, 95, col + '54')
    diamond(0, 0, 56, '#0b142a', gold)
    diamond(0, 0, 51, col, '#fffbd2')
    for (const d of [-1, 1]) {
      path([[0, -50], [d * 50, 0], [d * 28, -9], [0, -35]], d < 0 ? '#ffffffc4' : '#ffffff64')
      path([[0, 50], [d * 50, 0], [d * 27, 8], [0, 31]], d > 0 ? '#0d1429a5' : '#10233879')
    }
    diamond(0, 0, 39, gradient(0, -39, 0, 39, '#13203d99', '#091631f0', '#263c5785'), '#ffffffa3')
    type(power, 0, 2, 39, '#fffcef', 'center', true)
    star(-26, -24, 8)
    c.restore()
  }

  // 隣り合う破片は同じ亀裂で切り分ける。描画時刻から回転と放物線を再現する。
  const seams = [[0,-45],[27,-18],[45,0],[18,27],[0,45],[-25,20],[-45,0],[-16,-29]]
    .map(([x,y],i) => {
      const bend = i % 2 ? .18 : -.13
      return [[0,0],[x*.35+y*bend,y*.35-x*bend],[x*.66-y*bend,y*.66+x*bend],[x,y]]
    })
  function fracture(duel, col, value, dir) {
    const { crack, sinceBreak: age, force } = duel
    if (age < 0) {
      gem(0, 0, col, '', .81)
      seams.forEach((points,i) => paint(smooth(crack*3 - (i*5%8)/4), () => {
        path(points, null, '#391932', 4)
        path(points, null, '#fff9cd', 1.7)
      }))
      type(value, 0, 1.62, 39*.81, '#fffcef', 'center', true, jewels ? 46 : 1200)
      return
    }
    if (age > 33) return
    const p = age / 33
    const travel = (1 - (1 - p) ** 2) * (1 + force * .55)
    paint(1 - smooth(p * 3), () => {
      bloom(0, 0, 134, 95, '#fff3bddd')
      bloom(0, 0, 210, 6, '#fff9d8ee')
      star(0, 0, 39, paper)
    })
    paint(1 - smooth((p - .23) / .77), () => {
      seams.forEach((edge,i) => {
        const next = seams[(i+1) % seams.length]
        const dx = (edge[3][0] + next[3][0]) / 2
        const dy = (edge[3][1] + next[3][1]) / 2
        c.save()
        c.translate((dx*2.1 + dir*39)*travel, dy*travel*1.8 + p*p*158)
        c.rotate((i%2 ? -1 : 1) * (3 + i*.53) * p)
        c.scale(1-p,1-p)
        path([...edge, ...next.slice().reverse()], i%2 ? col : '#314260', paper, 1.6)
        path([edge[2],edge[3],next[3]], i%3 ? '#fffde0ce' : col)
        c.restore()
      })
      for (let i=0; i<22; i++) {
        const angle = i*2.4, radius = travel * (48 + i%7*14)
        star(cos(angle)*radius + dir*travel*40, sin(angle)*radius + p*p*95, 2+i%4, i%3 ? col : gold)
      }
    })
  }

  // 戦場に重ねる見出し。出発時の威力範囲と対決時の確定値を同じ場所で読めるようにする。
  function fieldTitles(s) {
    const result = s.age >= 0
    const roll = s.roll
    const long = s.match.rollFrames > 15
    const reveal = smooth(roll / (long ? 6 : 15))
    const settle = smooth((roll - s.match.rollFrames) / 13)
    for (const [i, label] of s.labels.entries()) {
      const a = s.actors[i], d = a.dir, col = teams[i]
      const { x, min, max, name, alpha } = label
      const y = label.y + (1 - alpha) * 10
      paint(alpha, () => {
        const bounce = s.winner === null ? smooth((s.age + 22) / 14) - smooth((s.age - 15) / 32) : 0
        const layout = jewels && inscription(x,d,bounce)
        if (jewels) jewels.caption(layout,y,col,name,s.match.slots[i],min,max,a.key === s.lead)
        else {
          bloom(x, y, 166, 74, '#040919f2')
          const edge = gradient(x - 116, y, x + 116, y, col + '00', col, col + '00')
          line(x - 116, y + 1, x + 116, y + 1, edge, 2)
          const slotX = x - d * 102
          ellipse(slotX, y, 17, 17, '#071425d9', col, 1.5)
          type(s.match.slots[i], slotX, y, 21, paper, 'center', true)
          type(name, x, y - 20, Math.min(28, 200 / name.length), paper, 'center', true)
          type('威力', x - 44, y + 22, 16, col)
          type(min + ' – ' + max, x + 24, y + 21, 26, gold, 'center', true)
          if (a.key === s.lead) {
            bloom(x, y + 46, 32, 15, col + '66')
            path([[x - 12, y + 39], [x, y + 43], [x + 12, y + 39], [x, y + 51]], col, paper)
          }
        }
        paint(reveal * (!s.duel && result && s.winner !== null && i !== s.winner ? .45 : 1), () => {
          const spin = long ? 1 - smooth(roll / s.match.rollFrames) : 0
          const flash = sin(PI * settle)
          const gx = jewels ? layout.stone : x + d * (139 - 38 * bounce)
          c.translate(gx, y + spin * 4 * sin(roll * .84))
          if (s.duel && s.duel.crack > 0) {
            if (i !== s.winner) return fracture(s.duel, col, label.face, -d)
            const flare = sin(PI * sat((s.duel.sinceBreak + 5) / 24))
            bloom(0, 0, 96, 84, '#ffcf7bcc')
            c.scale(1+.2*flare,1+.2*flare)
          }
          c.rotate(d * spin * .13 * sin(roll * .55))
          if (long) paint(flash, () => bloom(0, 0, 104, 94, '#ffdf9fb9'))
          gem(0, 0, col, label.face, .81 * reveal + .15 * flash)
        })
      })
      paint(s.window, () => {
        const cx = 600 - d * 213, cy = 554
        const hpNow = Math.max(0, hp[a.key] - s.damageById[a.key])
        const previous = result && i !== s.winner ? s.match.damage * (1 - smooth((s.age - 8) / 23)) : 0
        bloom(cx, cy + 10, 193, 89, '#020612e8')
        type(names[a.key], cx, cy - 17, 22, col, 'center', true,260,'22px "Zen Antique","Yu Mincho",serif')
        if (jewels) jewels.gauge(cx,cy+9,hpNow/maxHp(a.key),(hpNow+previous)/maxHp(a.key),col)
        else {
          rect(cx - 96, cy + 5, 192, 7, '#0b1828')
          rect(cx - 96, cy + 5, 192 * (hpNow + previous) / maxHp(a.key), 7, gold)
          rect(cx - 96, cy + 5, 192 * hpNow / maxHp(a.key), 7, '#65e8bb')
        }
        type('HP',cx-95,cy+34,17,paper,'left')
        const lost = i===1-s.winner ? s.match.damage : 0
        remainingHp(c,cx-19,cy+34,hpNow,maxHp(a.key),s.f-s.match.hit,-lost,s.match.powers[s.winner]>=18)
        const bleed = s.bleedById[a.key]
        if (bleed) {
          c.drawImage(art[5], cx + 39, cy + 19, 25, 25)
          type(bleed, cx + 81, cy + 32, 20, '#ffb2ad')
        }
      })
    }
    if (s.match.kind !== 'solo') paint(s.window * (1 - reveal), () => {
      bloom(600, 111, 98, 52, '#eac88354')
      type('VS', 600, 111, 35, gold, 'center', true)
    })
    paint(s.window * smooth((s.age - 8) / 16), () => {
      const x = s.match.kind ? 600 : 600 - s.actors[s.winner].dir * 213
      bloom(x, 627, 110, 28, '#f6bd5466')
      type(s.match.kind ? s.match.label : '勝　利', x, 627, 25, gold, 'center', true)
      for (const sign of [-1, 1]) star(x + sign * (s.match.kind ? 80 : 65), 627, 6, gold)
    })
  }

  function titles(s) {
    const rolling = s.power < 49, result = s.hits > 0 && s.age >= 0
    const heading = 1 - (s.bridge?.caption || 0)
    const alpha = smooth((s.window - .87) / .13) * (1 - s.veil)
    paint(smooth((s.window - .22) / .48) * heading, () => {
      const cy = 126 + 118 * (1 - smooth((s.window - .24) / .62))
      bloom(600, cy, 83, 62, '#ffeead40')
      type('VS', 600, cy, 45, gold, 'center', true)
    })
    paint(alpha * (s.bridge?.keep.length === 2 ? 1 : heading), () => {
      for (const a of s.actors.slice(0, 2)) {
        const d = a.dir, x = 600 - d * 320
        const col = teams[a.id], win = a.id === s.winner
        const base = hp[a.key], value = base - (s.damageById?.[a.key] ?? (win ? 0 : s.damage))
        const bleed = s.bleedById?.[a.key] ?? (win ? 0 : s.bleed)
        const prior = !win && result ? (s.match?.damage ?? 4) * (1 - smooth((s.age - 8) / 24)) : 0
        paint(heading, () => {
          cut(x - 155, 87, 310, 74, 12, gradient(x, 87, x, 161, '#101827fa', '#1119289e'), col + '96')
          type(names[a.key], x, 110, 20, col, 'center', true)
          if (s.match) {
            const cx = x - d * 117
            ellipse(cx, 124, 21, 21, '#0b192c', col, 1.5)
            type(s.match.slots[a.id], cx, 124, 24, paper, 'center', true)
          }
          type(win ? '横振り' : '袈裟斬り', x, 140, 25, paper, 'center', true)
          paint(smooth(s.power / 12) * (win || !result ? 1 : .48), () => {
            const power = rolling ? 5 + (Math.floor(s.power / 3) * 7 + a.id * 3) % 9 :
              s.match?.powers[a.id] ?? (win ? 12 : 8)
            gem(600 - d * 117, 125, col, power, 1 + .17 * sin(PI * sat((s.power - 49) / 14)))
          })
        })
        const foot = 600 - d * 317
        type('HP', foot - 159, 538, 17, col, 'left')
        rect(foot - 116, 533, 164, 10, '#384055')
        rect(foot - 116, 533, 164 * (value + prior) / base, 10, gold)
        rect(foot - 116, 533, 164 * value / base, 10, '#63dfb1')
        type(value + ' / ' + base, foot + 160, 538, 20, paper, 'right')
        if (bleed) {
          c.drawImage(art[5], foot - 46, 559, 26, 26)
          type('出血  ' + bleed, foot + 17, 573, 20, '#ffa09b')
        } else {
          type(win ? '的中時　出血 ＋5' : '的中時　追加ダメージ ＋3', foot, 573, 17, '#cfd9e5')
        }
      }
      for (const d of [-1, 1]) {
        line(600 + d * 95, 516, 600 + d * 95, 598, '#d3a96673')
        diamond(600 + d * 95, 557, 5, gold)
      }
      if (s.bridge?.keep.length === 2) type('再 戦', 600, 557, 24, gold, 'center', true)
      else {
        type(result ? names[s.actors[s.winner].key] : 'マッチ', 600, result ? 539 : 557, 23, gold, 'center', true)
        if (result) type('勝 利', 600, 575, 24, paper, 'center', true)
      }
    })
  }

  function sparks(x, y, age, dir) {
    if (age < 0 || age > 30) return
    const v = age / 30
    paint(1 - smooth(v), () => {
      c.globalCompositeOperation = 'lighter'
      bloom(x, y, 138, 76, '#ffc75691')
      for (let i = 0; i < 32; i++) {
        const angle = i * 2.39996
        const r = (1 - (1 - v) ** 3) * (44 + (i * 19 % 120))
        const dx = cos(angle) * dir, dy = sin(angle)
        const px = x + r * dx, py = y + r * dy + v * v * 66
        line(px, py, px + dx * 18 * (1 - v), py + dy * 18 * (1 - v), i % 2 ? '#ffad50' : '#fff5b0', i % 3 + 1)
      }
      star(x, y, 29 * (1 - v) ** 4)
    })
  }

  function barrier(s) {
    const { sinceContact, sinceBreak } = s.duel
    const open = smooth((sinceContact + 16) / 14)
    const split = s.damage ? sat(sinceBreak / 22) : 0
    const tint = teams[s.guardSide]
    const shade = s.guardSide === 0 ? '#315fba' : '#ba3421'
    const d = s.impact.dir
    const x = 600 + d * 22
    paint(open * (1 - (s.damage ? split : smooth((s.age - 4) / 24))), () => {
      c.translate(x,350)
      c.scale(d * open, open)
      bloom(0,0,113,190,tint + 'ba')
      const rim = [[0,-146],[48,-83],[44,68],[0,146],[-44,68],[-48,-83]]
      for (const [i,p] of rim.entries()) {
        const q = rim[(i+1)%rim.length]
        paint(1, () => {
          c.translate((100 + p[0]*2)*split,(p[1]+q[1])*.56*split + 82*split**2)
          c.rotate((i%2 ? 1 : -1)*split*1.7)
          path([[0,0],p,q],i%2 ? tint + '94' : shade + 'ab',tint,1.6)
          line(...p,...q,paper,3)
        })
      }
      if (!split) {
        diamond(0,0,32,shade + '99',tint,92)
        star(0,0,22)
      }
    })
    sparks(x - 32*d,349,sinceContact,d)
    if (s.damage) sparks(x,349,sinceBreak,d)
  }

  function afterimages(s) {
    const a = s.play ? s.actors[1 - s.winner] : s.actors.find(a => a.id < 2 && a.key !== s.lead)
    const fade = (1 - smooth((s.age - 1) / 11)) * sat(s.slip / 32)
    for (const k of [1,.7,.4]) paint(fade * (.14 + k*.18), () => {
      c.globalCompositeOperation = 'lighter'
      c.filter = 'sepia(1) hue-rotate(140deg) saturate(3)'
      figure({ ...a, x: a.x + a.dir*s.slip*k, y: mix(a.y,a.ground,k), angle: a.angle*(1-k) }, s)
    })
  }

  function combat(s) {
    const { age, winner, impact } = s
    const { dir } = impact
    const kind = s.match?.kind
    if (kind === 'guard') barrier(s)
    if ((!kind || kind === 'draw') && age > -39 && age < -11) {
      paint((1 - smooth((age + 23) / 12)) * smooth((age + 39) / 13), () => {
        c.globalCompositeOperation = 'lighter'
        for (const d of [-1, 1]) {
          const x = 600 + (s.duel?.push || 0) - d * 72 * (1 - s.clash)
          const col = teams[dir === d ? winner ?? 0 : 1 - (winner ?? 0)]
          path([[x - 58 * d, 285], [x + d * 46, 407], [x + d * 58, 416], [x + d * 52, 392]], col)
          line(x - 58 * d, 285, x + d * 58, 416, '#fff8df', 3)
        }
      })
      sparks(600, 349, s.duel?.sinceContact ?? age + 26, dir)
    }
    if (!kind && s.duel && s.duel.sinceContact >= 0 && age < -10) {
      const { sinceContact: n, sinceBreak, push, force } = s.duel
      const x = 600 + push
      paint(1 - smooth(sinceBreak / 12), () => {
        c.globalCompositeOperation = 'lighter'
        bloom(x,349,90,70,'#ffc94c99')
        star(x,349,15 + 6*sin(n*.9),paper)
        paint(1 - smooth(n/19), () => ellipse(x,349,32+n*3,32+n*3,null,'#ffda8566',2))
        for (let j=0;j<24;j++) {
          const p = ((n+j*7)%19)/19, a = j*2.4
          const r = 15 + p*(75 + (j%5)*17)
          paint(1-p, () => line(x+r*cos(a),349+r*sin(a),x+(r+16)*cos(a),349+(r+16)*sin(a),j%2 ? gold : paper,2))
        }
      })
      paint(sin(PI*sat((sinceBreak+2)/14)), () => {
        bloom(x,349,165+force*130,10,'#fff4b6ee')
        star(x,349,30+force*25,paper)
      })
    }
    if (kind === 'draw' || (kind === 'guard' && !s.damage)) return
    drawSlash(c, age, impact)
    if (kind === 'evade' && !s.damage) return
    sparks(impact.x, impact.y, age, dir)
    if (age >= 0) {
      paint(s.window * (1 - smooth((age - 55) / 19)), () => {
        const { x, y } = damagePosition(s.actors[1-s.winner],dir,age)
        bloom(x, y, 103, 77, '#fd51465c')
        type('−' + (s.match?.damage ?? 4), x, y, 70 + 11 * sin(PI * sat(age / 12)), '#ffbbb0', 'center', true)
        if (!kind && !roster) paint(smooth((age - 11) / 8), () => {
          if (!s.labels) cut(x - 64, y + 46, 128, 40, 8, '#38172aee', '#f48680')
          type('出血 ＋5', x, y + 67, 21, '#ffcebf')
        })
      })
    }
  }

  const played = duelFilm({ c, paint, craft, fracture, sparks, barrier, bloom, diamond, ellipse, line, path, star, type,
    teams, gold, paper, names, maxHp })
  const dust = overlay && drift()
  function draw(s) {
    const { combat:clashes, titles:captions } = s.play ? played : { combat, titles:fieldTitles }
    c.setTransform(canvas.width / 1200, 0, 0, canvas.height / 675, 0, 0)
    const shake = s.damage && s.age >= 0 ? 4 * (1 - sat(s.age / 15)) : 0
    const contact = s.play ? (s.play.beat.type === 'clash' ? s.age : -1) : s.duel?.sinceContact ?? -1
    const jolt = sin(s.age * 2.38) * shake + (contact >= 0 ? sin(contact*2.1)*4*(1-sat(contact/9)) : 0)
    if (overlay) {
      c.clearRect(0, 0, 1200, 675)
      dust(c, s.camera, s.f / .06)
      if (!s.newRound) {
        paint(1, () => {
          c.translate(jolt, -.55 * jolt)
          if (s.slip) afterimages(s)
          clashes(s)
        })
        captions(s)
      }
      paint(s.guide ?? 1, () => roundGuide(s))
      return
    }
    scenery(s)
    motes(s)
    // 再整列では陣営や勝敗に関係なく、手前を通る人物を最後に描く。
    if (s.newRound) {
      for (const a of [...s.actors].sort((a, b) => a.ground - b.ground)) {
        ground(a, s)
        figure(a, s)
      }
      roundGuide(s)
      paint(s.boardInfo, () => s.actors.forEach(a => info(a, s)))
      return
    }
    for (const a of s.actors.slice(2)) paint(a.alpha, () => {
      ground(a, s)
      figure(a, s)
    })
    if (!s.labels) {
      gate(s)
      opening(s)
    }
    paint(1, () => {
      c.translate(jolt, -.55 * jolt)
      for (const a of s.actors.slice(0, 2)) paint(a.alpha, () => ground(a, s))
      if (s.slip) afterimages(s)
      const front = s.winner ?? 0
      for (const id of [1 - front, front]) {
        const a = s.actors[id]
        paint(a.alpha, () => figure(a, s))
      }
      clashes(s)
    })
    paint(s.veil, () => {
      bloom(600, 345, 510, 380, '#fff4d3ed')
      star(600, 345, 68)
    })
    if (s.labels) captions(s)
    else titles(s)
    if (s.match) roundGuide(s)
    paint(s.boardInfo ?? (s.bridge ? 0 : 1 - smooth(s.u * 4) + smooth((s.v - .8) * 5)), () => {
      if (!s.hits && !roster) arrow(s)
      for (const a of s.actors) info(a, s)
    })
  }
  draw.effects = {scenery,ground,figure,gem,fracture,sparks,teams,bloom,diamond,line,type,star}
  return draw
}
