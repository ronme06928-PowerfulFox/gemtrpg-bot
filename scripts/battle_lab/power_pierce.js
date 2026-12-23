// 通常の遮蔽比較とは別に、強力版の初期幅を持つ。
let powerCover = .30
const pierceStep = 385

function powerPiercePose(i, t) {
  const p = plainPose(i, Math.min(t, 1.7))
  const d = t - 2.4
  if (i) {
    // 切っ先が背後に出てから、水平に押し出されて踏みとどまる。
    const recoil = extr((d - .055) / .18) * (1 - ease((d - .34) / .54))
    p.x += 126 * recoil
    p.ang = .119 * recoil - .047 * pulse((d - .38) / .24)
    p.up = 11 * pulse((d - .055) / .32)
    p.y += 7 * pulse((d - .375) / .15) - p.up
    return p
  }
  const launch = ease(sat((t - 2.025) / .375) ** 2.75)
  const brace = ease((t - 1.7) / .255) * (1 - launch)
  const back = sat((d * 60 - 8 - hold - delay) / 28)
  const reach = launch * (1 - ease(back))
  p.x += pierceStep * reach - 84 * brace + 27 * pulse(d / .22)
  p.ang = -.14 * brace + (.25 - .074 * ease(d / .29)) * reach
  p.up = 5 * pulse(launch) + 16 * pulse(back)
  p.y += 25 * brace + 12 * reach - p.up
  return p
}

function pierceCamera() {
  const pull = ease(windup) * (1 - ease(rush))
  const push = extr(after / .14) * (1 - ease((after - .14) / .42))
  cam.z += -.08 * pull + .045 * pulse(impactAge / .27)
  cam.pan += 47 * push + 5 * sin(after * 100) * pulse(after / .2)
  cam.lift += 4 * pulse((after - .375) / .12)
}

function drawPowerPierce(age, flash, target) {
  dust(205, 2.17, -1)
  dust(target.x, 2.775, -1)
  const f = age - scene.stop
  if (age < -5 || f >= 32) return
  c.save()
  c.translate(axis.x, axis.y)
  c.rotate(axis.angle)
  c.globalCompositeOperation = 'lighter'
  const pressure = sat(age / scene.stop)
  const advance = sat(f / 6)
  const flow = drift ? sat((f - 6) / 26) : 0
  const slide = 69 * (2 * flow - flow ** 2)
  // 接近中は実際の踏み込みから逆算し、手元から離れた光が先行するのを防ぐ。
  const lead = age < 0 ? (powerPiercePose(0, et).x - (280 + pierceStep)) / cos(axis.angle) : 0
  const head = age < 0 ? lead
    : f < 0 ? 60 * extr(pressure) : 60 + 318 * extr(advance) + slide
  // 数値の表示が始まる頃には芯の後端が対象側へ抜け、先端には余韻を残す。
  const tail = lead + mix(-225, drift ? 197 : 378, ease((f - 4) / 10)) + slide
  const alpha = drift ? (1 - flow) * (1 - ease((flow - .54) / .46)) : 1 - ease((f - 8) / 8)
  fade(ease((age + 5) / 4) * alpha, () => {
    const length = head - tail
    const size = sat(length / 244) * (1 - .72 * ease(flow / .77))
    const ridge = head - Math.min(length * .34, 83)
    const blade = (width, color) => {
      const y = width * size
      path([[tail, 0], [ridge, -y], [head, 0], [ridge, y]], color)
    }
    blade(43, grad(tail, 0, head, 0, '#ffae2400', '#ffb63340', '#ffc54314'))
    if (powerCover && age >= 0) {
      const body = coverBody(target, powerCover)
      c.save()
      c.clip(body)
      blade(17, '#ffbc4826')
      c.restore()
      body.rect(-300, -100, 800, 200)
      c.clip(body, 'evenodd')
    }
    blade(15, grad(tail, 0, head, 0, '#ffb71e00', '#fca121cf', '#ffda74'))
    blade(4.8, '#fffce5')
    for (const sign of [-1, 1]) {
      for (const layer of [0, 1]) {
        const y = sign * size * (26 + layer * 22) * (1 - .53 * pressure + .42 * advance)
        const x = tail + length * (.08 + layer * .21)
        path([[x, y], [ridge, .28 * y], [head, 0], [ridge, .4 * y]],
          grad(x, 0, head, 0, '#ffac2800', '#ffcf59aa', '#fffce9'))
      }
    }
  })
  if (age >= 0 && f < 7) {
    const r = 76 - 56 * ease(pressure)
    fade(1 - ease(f / 7), () => {
      oval(0, 0, r * .31, r, null, '#ffd981c9', 2.7)
      if (flash) {
        bloom(0, 0, 88 - pressure * 43, '#ffbc3bc0')
        star(0, 0, 34 + 24 * pulse(age / 6), 1.34, cream)
      }
    })
  }
  if (f >= 1 && f < 22) {
    const { center, width } = torsoOnAxis(target)
    const exit = center + width * .53
    drawExitCone(f - 1, flash, exit, head - exit)
  }
  c.restore()
}

function drawExitCone(age, flash, exit, length) {
  if (length <= 0) return
  const spread = extr(age / 12)
  const radius = 13 + 91 * spread
  fade(1 - ease((age - 3) / 16), () => {
    c.translate(exit, 0)
    for (const sign of [-1, 1]) {
      const height = sign * radius
      const tip = Math.min(length, 202 * extr(age / 5))
      c.beginPath()
      c.moveTo(tip, 0)
      c.quadraticCurveTo(43, height * .24, -32 * spread, height)
      c.quadraticCurveTo(-8, height * .21, tip, 0)
      c.fillStyle = grad(0, height, 0, 0, '#fffadbce', '#ffcf5985', '#ffac3100')
      c.fill()
    }
    oval(0, 0, radius * .28, radius, null, '#ffdc8e', 3)
    if (flash) fade(1 - ease((age - 2) / 9), () => {
      bloom(0, 0, 82, '#ffb43396')
      star(0, 0, 26, 2.28, '#ffe8a6')
      star(0, 0, Math.min(57, length), .35, '#fffef2')
    })
  })
  // 発生点が胴体の手前へ戻らないよう、出口に合わせて破片の起点を進める。
  c.save()
  c.translate(exit - 145, 0)
  drawPierceShards(age + 1)
  c.restore()
}
