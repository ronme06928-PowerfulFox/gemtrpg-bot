// 60コマ/秒。順送り・巻き戻しで同じ状態を返す。
export const sat = v => Math.min(1, Math.max(0, v))
export const smooth = v => sat(v) ** 2 * (3 - 2 * sat(v))
export const mix = (a, b, v) => a + (b - a) * v

export function timeline({ mode = 'C', enemy = false, swap = false, count = 1, short = false } = {}) {
  const start = 48
  const entry = mode === 'C' && !short ? 108 : 30
  const power = start + entry
  const hits = Array.from({ length: count }, (_, i) => power + 114 + i * 108)
  const last = hits.at(-1)
  const back = last + 76
  const end = last + 132 + 24
  const marks = [['全景', 0], ['始動', start]]
  if (mode === 'C') marks.push(['接近', start + entry * .38], ['寄り', start + entry * .61])
  marks.push(['窓の展開', start + entry * (mode === 'C' ? .83 : mode === 'A' ? .24 : .62)],
    ['威力', power + 55], ['マッチ進行', hits[0] - 26])
  hits.forEach((f, i) => marks.push([count === 1 ? '命中' : '命中 ' + (i + 1), f]))
  marks.push(['決着', last + 40], ['復帰', back + 30], ['終了', end])
  return { mode, enemy, swap: swap && enemy, start, entry, power, hits, last, back, end,
    marks: marks.map(([label, f]) => [label, Math.round(f)]) }
}

export const homes = [[324, 487, 215], [876, 487, 233], [132, 369, 156], [1068, 369, 149]]

export function sceneAt(t, f) {
  const u = (f - t.start) / t.entry
  const v = (f - t.back) / 56
  const wide = t.mode === 'C'
  const cut = t.mode === 'A'
  const progress = (a, b) => smooth((u - a) / (b - a))
  const zoom = wide ? progress(.44, .86) * (1 - smooth(v / .64)) : 0
  const window = progress(cut ? 0 : wide ? .65 : .25, cut ? .4 : 1) * (1 - smooth(v / .48))
  const focus = progress(0, .34) * (1 - smooth((v - .5) / .5))
  const step = wide ? progress(.09, .54) - smooth((v - .37) / .63) : 0
  const move = cut ? Number(u >= .08 && v < .45) : progress(0, .95) * (1 - smooth(v))
  const crossed = t.swap && u >= .79 && v < .31
  const veil = t.swap ? Math.max(1 - smooth(Math.abs(u - .79) / .12), 1 - smooth(Math.abs(v - .31) / .15)) : 0
  const winner = Number(t.enemy)
  const n = t.hits.findLastIndex(hit => f >= hit - 48)
  const age = f - t.hits[Math.max(n, 0)]
  const held = age < 0 ? age : Math.max(0, age - 8)
  const hits = t.hits.filter(hit => hit <= f).length
  const meet = smooth((age + 39) / 13)
  const clash = meet - smooth((age + 22) / 10)
  const finish = smooth((age + 12) / 12)
  const retreat = smooth((held - 22) / 28)
  const strike = finish - retreat
  const recoil = (1 - (1 - sat(held / 10)) ** 3) - smooth((held - 18) / 30)
  const brace = smooth((age + 48) / 9) - smooth((age + 39) / 8)
  const actors = homes.map(([x, y, h], id) => {
    const side = id % 2 ? -1 : 1
    if (id >= 2) return { id, key: id, x: x - side * zoom * 130, y: y - zoom * 35, h: h * (1 + .21 * zoom), alpha: 1 - .89 * focus }
    const win = id === winner
    const dir = crossed ? -side : side
    const stride = Math.sin(Math.PI * step * 3) ** 2
    const gap = wide ? (276 - 151 * step) * (1 + .55 * zoom) : mix(276, 193.75, move)
    const scale = wide ? zoom : move
    const size = mix(h, id ? 312 : 294, scale)
    const attack = (win ? 71 * (meet - retreat) + 89 * strike : 71 * clash - 66 * recoil) - (t.drive ? 0 : 14 * brace)
    return {
      id, key: id, x: 600 - dir * (gap - attack),
      y: 487 + 3 * scale + 8 * brace - 10 * clash - (win ? 12 * strike : 17 * recoil) - 10 * stride,
      ground: 487 + 3 * scale, h: size, alpha: 1 - veil, dir,
      angle: dir * (.055 * Math.sin(step * Math.PI) * (v > 0 ? -1 : 1) + .09 * clash - .06 * brace +
        (win ? .13 * strike : .19 * recoil))
    }
  })
  const dir = actors[winner].dir
  const impact = { x: 600 + dir * 165, y: 366, dir, rotation: -.55 }
  return { f, u, v, window, focus, zoom, step, veil, winner, actors, hits, age, held, clash, impact,
    damage: hits * 4, bleed: hits * 5, power: f - t.power }
}

// 盤面の移動・のけぞりを反映した後の座標を使う。
export function damagePosition(target, dir, age) {
  // 小さく映る時も、数字を体に重ねない。
  const x = target.x + dir * Math.max(118, target.h * .53)
  const rise = 1 - (1 - sat(age / 16)) ** 3
  // 画面の端で横に出せない分は、頭の上へ逃がす。
  const edge = Math.max(92, Math.min(1108, x))
  return { x: edge, y: target.y - target.h * (.53 + .09 * rise) - .6 * target.h * smooth(Math.abs(x - edge) / 24) }
}

// 対決中に読ませる物の矩形（中心・半分の幅と高さ）と、出ている度合い。座標は fieldTitles・combat の描画と揃える。
export function readings(s) {
  if (!s.match) return []
  const list = []
  if (s.marks) for (const {side,age,alpha} of s.marks) {
    list.push({ ...damagePosition(s.actors[side],side ? 1 : -1,age),w:84,h:44,show:alpha })
  }
  else if (s.damage > 0 && s.impact && s.age >= -10 && s.age < 74) {
    const at = damagePosition(s.actors[1-s.winner],s.impact.dir,s.age)
    list.push({ ...at,w:84,h:44,show:smooth((s.age+10)/10) * (1-smooth((s.age-55)/19)) })
  }
  for (const [i,label] of (s.labels ?? []).entries()) {
    list.push({ x:label.x,y:label.y + (s.play ? 12 : 0),w:190,h:s.play ? 68 : 56,show:label.alpha })
    list.push({ x:600 - s.actors[i].dir*213,y:566,w:112,h:40,show:s.window })
  }
  return list.filter(item => item.show > 0)
}

// 控えの体が読ませる物に近づくほど薄くする。境界での明滅を避ける。
export function reserveVisibility(actor, list) {
  return list.reduce((left,{x,y,w,h,show}) => {
    const dx = Math.abs(actor.x - x) - actor.h*.42 - w
    const dy = Math.abs(actor.y - actor.h/2 - y) - actor.h/2 - h
    return Math.min(left,1 - show*(1 - smooth(Math.max(dx,dy)/52)))
  },1)
}
