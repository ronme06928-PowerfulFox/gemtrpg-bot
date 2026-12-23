// 立ち絵の足元・傾き・高さを基準に、手元と背後の光を同じ姿勢から求める。
function enchantHand(p, age) {
  const reach = ease((age + 8) / 8)
  const lift = kind === 0 ? 78 * pulse((age + 19) / 21) : 0
  return [p.x + 94 + sin(p.ang) * p.h * .46 + 28 * reach, p.y - p.h * .46 - lift]
}

// 接近前に消える床の紋様。座標、半径、角度はすべて固定。
function castingSeal(age) {
  fade(ease((age + 39) / 6) * (1 - ease((age + 22) / 7)), () => {
    c.translate(280, 426)
    // 床の奥の結晶は位置を固定し、発光だけを変える。
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        c.save()
        c.translate(side * (115 + i * 23), -36 + i * 13)
        const h = 82 - i * 21
        const beam = grad(0, -h, 0, 0, '#af9eff00', '#b4b5ff59', '#e0faffc9')
        path([[-7, 0], [-2, -h], [2, -h], [7, 0]], beam)
        c.translate(0, -h * .72)
        prism(8 - i)
        c.restore()
      }
    }
    c.scale(1, .28)
    if (strong) crystalCrown()
    bloom(0, 0, 215, '#8062ffdb')
    oval(0, 0, 166, 166, '#5545ab48', pearl, 4)
    oval(0, 0, 156, 156, null, mana, 2)
    oval(0, 0, 92, 92, null, pearl, 3)
    for (let i = 0; i < 8; i++) {
      c.rotate(PI / 4)
      line(0, -146, 146, 0, '#d4e4ffed', 3)
      path([[0, -182], [9, -159], [0, -134], [-9, -159]], pearl)
      for (let j = 1; j <= 3; j++) {
        const a = PI * j / 16
        line(143 * cos(a), 143 * sin(a), 152 * cos(a), 152 * sin(a), mana, 3)
      }
    }
  })
}

// 光の帯を手前と背後に分け、顔を横切らずに足元から手へ巻き上げる。
function manaSpiral(p, age, front) {
  const [x, y] = enchantHand(p, age)
  if (age <= -39 || age >= -4) return
  const t = (age + 39) / 35
  const at = u => {
    const a = u * PI * 3.7 - .48
    const gather = ease((u - .65) / .35)
    const radius = 149 * (1 - gather)
    // 振りかぶる手に引かれて顔を横切らないよう、胴の外側でだけ帯を持ち上げる。
    const chest = p.y - p.h * .46
    const height = mix(p.y - 10, chest, u) - 35 * sin(PI * u)
      + (y - chest) * ease((u - .81) / .19)
    return [mix(p.x, x, gather) + radius * cos(a),
      height + radius * .17 * sin(a), sin(a) > 0]
  }
  fade(pulse(t), () => {
    const start = Math.max(0, t - .4)
    const end = Math.min(1, t + .24)
    c.shadowBlur = 7
    c.shadowColor = iris
    for (let i = 0; i < 54; i++) {
      const u = i / 54
      const [a, b, foreground] = at(mix(start, end, u))
      if (foreground !== front) continue
      const [d, e] = at(mix(start, end, (i + 1) / 54))
      const w = 6 * sin(PI * u)
      line(a, b, d, e, '#a9afffbb', w + 1)
      line(a, b - 3, d, e - 3, pearl, .6 + w * .35)
      if (i % 12 === 8) {
        c.save()
        c.translate(a, b)
        prism(7)
        c.restore()
      }
    }
  })
}

function enchantAura(p, age) {
  if (age <= -39 || age >= 15) return
  castingSeal(age)
  if (strong) drawManaSurge(p, age)
  manaSpiral(p, age, false)
  const charge = ease((age + 39) / 12)
  fade(charge * (1 - ease(age / 15)), () => {
    bloom(p.x, p.y - 130, 178, '#9274ffc9')
    for (let i = 0; i < 17; i++) {
      const u = (age + 39 + 3 * i) % 32 / 32
      const side = i % 2 ? 1 : -1
      fade(pulse(u), () => {
        c.translate(p.x + side * (94 + 42 * sin(i * 7 + u * 2)), p.y - 288 * u)
        c.rotate(u * PI)
        prism(5 + i % 5)
      })
    }
  })
}

function chargeFacets(x, y, age) {
  fade(ease((age + 24) / 7) * (1 - ease((age + 4) / 5)), () => {
    const u = ease((age + 19) / 18)
    for (let i = 0; i < 6; i++) {
      const a = i * PI / 3 + u * 1.6
      c.save()
      if (kind === 1) {
        c.translate(x + (64 - 49 * u) * cos(a), y + (64 - 49 * u) * sin(a))
        c.rotate(a + PI / 2)
      } else {
        c.translate(x - 22 + 16 * i, y + (i % 2 ? 1 : -1) * (39 - 38 * u))
        c.rotate(PI / 2)
      }
      prism(10 - 4 * u)
      c.restore()
    }
  })
}

// 外周の接線角をパラメータにする。円弧の微分方向は (cos(angle), sin(angle))。
// 既定の対象の左輪郭は高さ275で約838。停止開始時に外周がそこへ届く。
const enchantFlash = {
  haze: '#988aff3f', glow: '#becaff7a', streak: '#a6dbff70',
  center: '#eff7ffcf', outer: '#a99bff5c', rim: '#d4eaffe3', star: pearl
}
const enchantArc = { cx: 657, cy: 387, radius: 213, contact: 1.02 }

function enchantRim(angle, inset = 0) {
  const r = enchantArc.radius - inset
  return [enchantArc.cx + r * sin(angle), enchantArc.cy - r * cos(angle)]
}

function enchantedCut(age, x) {
  if (strong) return empoweredCut(age)
  const pass = extr(age / 10)
  const lead = age < 0
    ? mix(.21, enchantArc.contact, ease((age + 8) / 8))
    : enchantArc.contact + .72 * pass
  const tail = .19 + .16 * ease((age - 8) / 13)
  const span = lead - tail
  c.save()
  const follow = 1 - ease((age + 6) / 6)
  c.translate((x - 712) * follow, 52 * follow)
  const width = 32 * Math.min(1, span / 1.3) * (1 - .75 * ease((age - 6) / 15))
  const outside = [], inside = []
  for (let i = 0; i <= 48; i++) {
    const u = i / 48
    outside.push(enchantRim(tail + span * u))
    inside.push(enchantRim(lead - span * u, width * sin(PI * u)))
  }
  c.shadowBlur = 16
  c.shadowColor = iris
  c.lineJoin = 'round'
  const blade = outside.concat(inside)
  path(blade, grad(708, 182, 890, 375, iris, mana, pearl), pearl, 2)
  c.restore()
}

function enchantedStrike(x, y, age) {
  const compress = ease((age + 14) / 13)
  fade(1 - ease((age - 4) / 9), () => {
    c.translate(x, y)
    const r = 40 - 15 * compress
    bloom(0, 0, r * 2.6, '#9784ffdc')
    const corners = Array.from({length: 6}, (_, i) => [r * cos(i * PI / 3), r * sin(i * PI / 3)])
    path(corners, iris, pearl, 2)
    for (let i = 0; i < 6; i++) {
      path([[0, 0], corners[i], corners[(i + 1) % 6]], [mana, pearl, '#7062c9'][i % 3])
    }
    flare(0, 0, r, r, pearl)
  })
  if (age < 0) return
  fade(1 - ease((age - 6) / 19), () => {
    c.translate(843, 300)
    const u = extr(age / 23)
    for (const k of [1, .7]) oval(33 * u, 0, k * (13 + 64 * u), k * (25 + 107 * u), null, mana, 5 - 4 * u)
    for (let i = 0; i < 10; i++) {
      const a = i * PI / 5
      const dx = cos(a), dy = sin(a)
      const r = 30 + u * (94 + 24 * (i % 2))
      path([[dx * r, dy * r], [dx * r * .68 - dy * 6, dy * r * .68 + dx * 6],
        [dx * r * .38, dy * r * .38], [dx * r * .68 + dy * 6, dy * r * .68 - dx * 6]], pearl)
    }
  })
}

function drawEnchantment(age, flash, target) {
  if (age < -39 || age >= (strong ? 46 : 32)) return
  const caster = pose(0, et)
  const [x, y] = enchantHand(caster, age)
  manaSpiral(caster, age, true)
  if (kind !== 0) chargeFacets(x, y, age)
  else fade(pulse((age + 20) / 14), () => {
    bloom(x, y, 54, '#987effd9')
    for (let i = 0; i < 4; i++) {
      c.save()
      c.translate(x + 9 * i, y - 12 * i)
      c.rotate(.57)
      prism(8 + i * 2)
      c.restore()
    }
  })
  const release = ease((age + 5) / 5)
  const decay = strong ? age - 10 : age
  if (kind === 0) {
    fade(ease((age + 8) / 4) * (1 - ease((decay - 6) / 16)), () => enchantedCut(age, x))
  } else if (kind === 1) {
    if (strong) crystalBlow(x, y, age, release)
    else fade(ease((age + 24) / 9), () => enchantedStrike(age < 0 ? x + 56 * release : 843, mix(y, 300, release), age))
  } else {
    fade(ease((age + 16) / 7) * (1 - ease((decay - 6) / 25)), () => {
      const thrust = Math.max(0, age - scene.stop)
      const travel = strong
        ? 235 * extr(thrust / 11) + 148 * (1 - (1 - sat(thrust / 26)) ** 1.25)
        : 210 * extr(age / 9) + 64 * extr(age / 28)
      const tip = age < 0 ? x + 35 + 29 * release : 873 + travel
      const tail = x - 17 + (strong ? 206 * ease(thrust / 21) : 0)
      c.translate(0, (y - 287) * (1 - release))
      magicNeedle(tip, strong && age >= 0 ? thrust : age, target, tail, strong)
    })
  }
  if (age < 0) return
  if (strong) releaseEnchantment(age, target)
  if (kind === 0) {
    const duration = strong ? 30 : 22
    if (flash && age < duration) {
      const angle = enchantArc.contact
      const [x, y] = enchantRim(angle)
      edgeLight({ x, y, angle }, duration, true, enchantFlash)
    }
    return
  }
  magicImpact(age, flash, kind === 1 ? 843 : 866, kind === 1 ? 300 : 287)
  if (kind === 2 && !strong) {
    fade(pulse((age - 3) / 24), () => {
      const u = extr((age - 3) / 23)
      for (let i = -2; i <= 2; i++) {
        c.save()
        c.translate(target.x + 42 + 75 * u, 287 + i * 27 * u)
        c.rotate(PI / 2 + i * .26)
        prism(13 - 5 * u)
        c.restore()
      }
    })
  }
}
