// 命中を0とするコマ数で描画する。逆送りでも粒と軌道の位置を保つ。
const mana = '#a6dbff'
const pearl = '#f5ffff'
const iris = '#947aff'

function spellGate(launchAge) {
  const charge = ease((launchAge + 24) / 9)
  fade(charge * (1 - ease((launchAge - 3) / 22)), () => {
    c.translate(strong ? 449 : 422, 289)
    bloom(0, 0, 126, '#796bfa77')
    c.scale(.66, 1)
    const r = 48 + 49 * charge + 18 * extr(launchAge / 13)
    oval(0, 0, r, r, '#25185765', pearl, 3)
    oval(0, 0, r * .54, r * .54, null, mana, 2)
    c.save()
    c.rotate((15 - launchAge) * .035)
    for (let i = 0; i < 24; i++) {
      c.rotate(PI / 12)
      line(r - 14, 0, r - 9, 0, pearl, 2)
    }
    c.restore()
    oval(0, 0, r - 6, r - 6, null, '#ddd9ffb0', 1)
    c.rotate((launchAge - 15) * .032)
    const points = Array.from({length: 8}, (_, i) => [r * cos(i * PI / 4), r * sin(i * PI / 4)])
    for (const offset of [0, 1]) path(points.filter((_, i) => i % 2 === offset), null, '#e1deffed', 2.2)
    for (let i = 0; i < 8; i++) {
      c.rotate(PI / 4)
      path([[r - 6, 0], [r, -4], [r + 11, 0], [r, 4]], pearl)
    }
  })
}

function crescent(age) {
  c.rotate(-.47)
  c.shadowColor = iris
  c.shadowBlur = 17
  c.beginPath()
  c.moveTo(-74, -125)
  c.bezierCurveTo(42, -74, 42, 74, -74, 125)
  c.bezierCurveTo(-8, 48, -8, -48, -74, -125)
  const edge = 213 - 350 * ease((age - 2) / 10)
  c.fillStyle = grad(0, edge - 340, 0, edge, iris, mana, pearl, '#f5ffff00')
  c.fill()
  c.strokeStyle = grad(0, edge - 80, 0, edge, pearl, '#f5ffff00')
  c.lineWidth = 2
  c.lineJoin = 'round'
  c.stroke()
}

function hammerGem() {
  // 槌頭の上下に張り出した金口と、左へ伸びる柄で向きを示す。
  path([[-142, -8], [-126, -14], [-26, -11], [-26, 11], [-126, 14], [-142, 8]],
    grad(0, -12, 0, 12, pearl, iris, '#403079'), mana, 2)
  path([[-145, 0], [-131, -19], [-117, 0], [-131, 19]], mana, pearl, 2)
  path([[-39, -52], [39, -52], [39, 52], [-39, 52]], '#58469a', pearl, 2)
  path([[-34, -39], [0, -24], [0, 24], [-34, 39]], '#8273db')
  path([[34, -39], [0, -24], [0, 24], [34, 39]], '#9cbcff')
  path([[0, -28], [23, 0], [0, 28], [-23, 0]], '#50429b', pearl, 2)
  path([[0, -19], [14, 0], [0, 19], [-14, 0]], pearl)
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(1, sign)
    path([[-39, 37], [39, 37], [54, 49], [54, 64], [-54, 64], [-54, 49]],
      grad(0, 37, 0, 64, iris, mana, pearl), pearl, 2)
    line(-54, 49, 54, 49, '#51468d', 2)
    c.restore()
  }
}

// 針の前端を追って後端が遅れて流れる。胴を横切る時だけ短く隠す。
function magicNeedle(x, age, target, origin = 396, empoweredThrust = false) {
  const length = 65 + 270 * ease((age + 15) / 15) - 137 * ease((age - 4) / 23)
  const tail = Math.max(origin, x - length)
  const gap = target.x - 19
  c.save()
  c.beginPath()
  c.rect(-600, 0, gap - 15 + 600, 600)
  c.rect(gap + 15, 0, 1200, 600)
  c.clip()
  c.translate(x, 287)
  const burst = empoweredThrust ? ease(age / 5) * (1 - ease((age - 8) / 12)) : 0
  if (strong) c.scale(1, 1.12 + 1.05 * burst)
  c.shadowColor = iris
  c.shadowBlur = 12
  // 射出時は先端だけが門を出て、軌跡が門の手前にはみ出さない。
  c.scale(Math.min(1, (x - tail) / 92), 1)
  const left = Math.min(-92, tail - x)
  if (strong) {
    const trail = Math.max(left, -246)
    for (const side of [-1, 1]) {
      path([[trail, side * 12], [-86, side * 6], [-49, 0], [-92, side * 10]],
        grad(trail, 0, 0, 0, '#d3bcff00', '#fff1ba', pearl))
    }
    flare(-84, 0, 59, 15, '#9872ff96')
  }
  if (burst > 0) {
    const base = Math.max(left, -171)
    for (const side of [-1, 1]) {
      const edge = side * (10 + 10 * burst)
      path([[base, side * 3], [-111, edge], [0, 0], [-67, side * 8]],
        grad(base, 0, 0, 0, '#8063ff00', iris, mana), '#dcfaff', burst)
    }
  }
  path([[left, 0], [-67, -12], [0, 0], [-67, 12]], grad(left, 0, 0, 0, '#9885ff00', iris, mana))
  path([[left, 0], [-67, -5], [0, 0], [-67, 5]], grad(left, 0, 0, 0, '#ffffff00', pearl, pearl))
  c.restore()
}

// 光の中心は接触点に残し、刃だけが向こうへ抜ける。
function cutFlash(age) {
  fade(1 - ease(age / 10), () => {
    flare(0, 0, 112, 93, '#b9afffec')
    flare(0, 0, 64, 56, pearl)
  })
  fade(1 - ease((age - 18) / 12), () => {
    c.rotate(-.47)
    const tip = 29 + 138 * ease(age / 12)
    const gap = tip * ease((age - 12) / 18)
    // 光の長さと明るさは保ち、両端へ分かれる前から幅だけを絞る。
    const taper = strong ? ease((age - 7) / 14) : 0
    const wide = (strong ? 1.32 - .62 * taper : 1) * (4 + 3 * ease(age / 6) - 4 * ease((age - 16) / 14))
    for (const sign of [-1, 1]) {
      c.save()
      c.scale(1, sign)
      const mid = gap + (tip - gap) * .22
      c.shadowColor = '#9c83ff'
      c.shadowBlur = 14 - 6 * taper
      path([[0, gap], [-wide * 2, mid], [0, tip], [wide * 2, mid]], '#a6dbffac')
      path([[0, gap], [-wide, mid], [0, tip], [wide, mid]], '#ffffff')
      c.restore()
    }
    fade(1 - ease(age / 9), () => {
      path([[-93, 0], [0, -7], [93, 0], [0, 7]], pearl)
    })
  })
}

function magicImpact(age, flash, x, y) {
  const u = extr(age / 19)
  c.save()
  c.translate(x, y)
  if (flash && kind === 0) cutFlash(strong ? age * .84 : age)
  else if (flash) fade(1 - ease(age / 11), () => {
    flare(0, 0, 140, 102, '#d0cbffc9')
    flare(0, 0, 26, 93, pearl)
    flare(0, 0, 142, 14, pearl)
  })
  fade(1 - ease(age / 18), () => {
    if (kind === 1 && !attack.infused) {
      for (const k of [1, .71]) oval(0, 10 + 28 * u, k * (22 + 136 * u), 8 + 29 * u, null, mana, 5 * (1 - u) + 1)
    } else if (kind === 2) {
      oval(0, 0, 7 + 16 * u, 16 + 56 * u, null, pearl, 3)
    }
  })
  const broken = kind === 1
  const scatter = broken ? Math.max(0, age - scene.stop) : age
  if (!scatter || (strong && kind === 2)) { c.restore(); return }
  for (let i = 0; i < 18; i++) {
    const t = sat(scatter / (18 + i % 5 * 3))
    const r = (51 + (i * 43) % 113) * extr(t)
    const angle = i * 2.4
    let dx = cos(angle), dy = sin(angle)
    if (kind === 1) dy *= .53
    if (kind === 2) { dx = 1.35; dy *= .32 }
    fade(1 - ease(t), () => {
      c.translate(r * dx, r * dy + (kind === 1 ? 91 : 25) * t * t)
      c.rotate(Math.atan2(dy, dx) + t * (kind === 2 ? 0 : 1.4))
      const size = 5 + i % 4 * 3
      const width = broken ? 4 + i % 6 : 2.6
      path([[-size, 0], [0, -width], [size, 0], [0, width]], i % 3 ? pearl : mana)
      if (broken) path([[-size, 0], [0, width], [size, 0]], iris)
    })
  }
  c.restore()
}

function swingHammer(flight, charge, age) {
  // 柄の根元を支点に、前半で振りかぶり、最後まで角速度を上げる。
  const lift = ease(flight / .52)
  const swing = sat((flight - .52) / .48)
  const angle = mix(-.38, -1.91, lift) + 1.91 * swing ** 3.1
  const size = charge * (.46 + (strong ? .67 : .54) * ease(flight / .48))
  const pivotX = mix(strong ? 435 : 410, strong ? 821 : 828, ease(flight))
  const pivotY = mix(296, 223, ease(flight)) + 21 * pulse(flight / .88)
    - 55 * swing ** 4 * (1 - swing)
  // 強力版は槌頭の高さを先に決め、振りかぶっても体力表示の下に収める。
  const centerY = strong
    ? 288 - 43 * ease(flight) - 19 * pulse(flight) - 12 * pulse(swing ** 7)
    : pivotY + 52 * size * sin(angle)
  c.translate(pivotX + 52 * size * cos(angle), centerY)
  c.rotate(angle)
  c.scale(size, size)
  fade(1 - ease((age - scene.stop) / 20), () => {
    bloom(0, 0, 108, '#8881fb99')
    hammerGem()
    if (strong) hammerInlay()
  })
}

function drawMagic(age, flash, target) {
  const travelFrames = scene.contact - 99
  const launchAge = age + travelFrames
  if (launchAge < -24 || age >= (kind === 1 ? scene.stop + 30 : strong ? 36 : 30)) return
  const charge = ease((launchAge + 9) / 9)
  const flight = sat(launchAge / travelFrames)
  const travel = .65 * flight + .35 * flight ** 2
  const x = mix(strong ? 459 : 432, kind === 2 ? 855 : 880, travel)
  if (strong) gatherMagic(launchAge)
  spellGate(launchAge)
  if (strong && age >= 0) magicRelease(age, target)
  if (kind === 1) {
    fade(charge, () => swingHammer(flight, charge, age))
    if (age >= 0) magicImpact(age, flash, 880, strong ? 317 : 287)
    return
  }
  const drift = extr(age / (strong ? 32 : 25))
  const opacity = charge * (1 - ease((age - 4) / (strong ? 32 : 23)))
  fade(opacity, () => {
    if (kind === 2) {
      magicNeedle(x + (strong ? 197 : 238) * extr(age / 9) + 61 * drift, age, target)
      return
    }
    // 命中の2コマだけ抵抗を残し、切り抜けてから空中で消える。
    const sweep = ease((age - 2) / 8)
    const slide = 12 * sat(age / 2) + 239 * sweep
    c.translate(x + slide, 300 - 13 * flight - (strong ? 35 : 77) * slide / 251)
    const size = (.18 + .82 * charge) * (.8 + (strong ? .35 : .2) * flight)
    c.scale(size, size)
    fade(1 - ease((age - 3) / 10), () => {
      bloom(0, 0, 108, '#8881fb99')
      crescent(age)
    })
  })
  if (age >= 0) magicImpact(age, flash, kind === 2 ? 855 : 880, 287)
}
