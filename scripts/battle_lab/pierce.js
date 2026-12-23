// 人物は停止時間を除いた時計で動かす。光は接触からの実コマで進める。
function piercePose(i, t) {
  const p = plainPose(i, Math.min(1.7, t))
  const d = t - 2.4
  if (i) {
    const recoil = extr((d - .035) / .105) * (1 - ease((d - .15) / .36))
    p.x += 67 * recoil
    p.ang = .086 * recoil
    p.y -= 4 * recoil
    return p
  }
  const runUp = sat((t - 2.025) / .375)
  const lunge = ease(runUp ** 2.25)
  const withdraw = ease((d - (8 + hold + delay) / 60) / .47)
  const crouch = ease((t - 1.7) / .35) * (1 - lunge)
  const reach = lunge * (1 - withdraw)
  p.x += 377 * reach - 58 * crouch + 11 * pulse(d / .13)
  p.ang = -.085 * crouch + (.225 - .055 * ease(d / .25)) * reach
  p.up = 13 * pulse(withdraw)
  p.y += 20 * crouch + 10 * reach - p.up
  return p
}

let pierceVersion = 'B'
let drift = true
let coverRatio = 0
const axis = { x: 841, y: 309, angle: -.113 }

function drawPierce(age, flash, target) {
  if (age < -4 || age >= 31) return
  c.save()
  c.translate(axis.x, axis.y)
  c.rotate(axis.angle)
  c.globalCompositeOperation = 'lighter'
  if (pierceVersion === 'A') drawOriginalTrail(age)
  else drawLayeredTrail(age, pierceVersion === 'C', target)
  if (pierceVersion === 'C' && age < 19) drawBreakthrough(age, flash)
  if (flash && age >= 0) fade(1 - ease((age - 1) / 7), () => {
    bloom(0, 0, 76, '#ffc75cbd')
    star(0, 0, 29, 2.6, '#fff3bb')
    star(0, 0, 64, .42, '#fffdf2')
  })
  if (age < 19) drawPierceShards(pierceVersion === 'C' ? age - 2 : age)
  c.restore()
}

function drawOriginalTrail(age) {
  // 先端が胴を抜けたら後端を追いつかせ、細い菱形を前へ送り切る。
  const front = age < 0 ? age * 64 : 353 * extr(age / 6)
  const tail = -295 + 648 * ease((age + 1) / 11)
  const width = (front - tail) * .022
  const ridge = mix(tail, front, .57)
  fade(ease((age + 4) / 3) * (1 - ease((age - 5) / 5)), () => {
    const tip = (w, ink) => path([[tail, 0], [ridge, -w], [front, 0], [ridge, w]], ink)
    tip(width * 2.8, grad(tail, 0, front, 0, '#ffad2600', '#ffac3844', '#ffcb5600'))
    tip(width, grad(tail, 0, front, 0, '#ffb02f00', '#ffbb48', '#fff5b3'))
    tip(width * .39, '#fffef3')
    for (const sign of [-1, 1]) {
      const y = sign * (width + 3)
      path([[tail, y * 1.5], [ridge, y], [front - 18, 0], [ridge, y + sign * 1.6]], '#ffe9a5')
    }
  })
}

function torsoOnAxis(target) {
  // 対象の足元を軌跡の座標系へ移し、傾いた体の中心線と軌跡の交点を取る。
  const dx = target.x - axis.x
  const dy = target.y - axis.y
  const x = dx * cos(axis.angle) + dy * sin(axis.angle)
  const y = dy * cos(axis.angle) - dx * sin(axis.angle)
  const center = x + y * Math.tan(target.ang - axis.angle)
  const width = target.h * Math.min(art.d.width / art.d.height * .5, .62)
  return { center, width }
}

function coverBody(target, ratio = coverRatio) {
  const { center, width } = torsoOnAxis(target)
  const hole = new Path2D()
  hole.ellipse(center, 0, width * ratio / 2, 55, 0, 0, tau)
  return hole
}

function drawLayeredTrail(age, staged, target) {
  // C は胴を通る3コマを取ってから、出口で加速する。
  let head = 353 * extr(age / 6)
  if (age < 0) head = age * 64
  else if (staged) head = age < 3 ? 55 * age : 165 + 188 * extr((age - 3) / 4)
  // 到達後の先端は減速し、根元は先端を追う。停止・逆送りでも同じ軌跡になる。
  const arrival = staged ? 7 : 6
  const progress = drift ? sat((age - arrival) / (31 - arrival)) : 0
  const flow = 68 * (2 * progress - progress * progress)
  head += flow
  const start = drift
    ? mix(-280, 191, ease((age - 9) / 16)) + flow
    : mix(-280, 353, ease((age - 9) / 9))
  const length = head - start
  if (length <= 0) return
  const thin = ease(progress / .75)
  const w = Math.min(1, length / 320) * (1 - .63 * thin)
  const ridge = head - Math.min(85, length * .38)
  const opacity = drift ? (1 - progress) * (1 - ease((progress - .55) / .45)) : 1 - ease((age - 10) / 8)
  fade(ease((age + 4) / 3) * opacity, () => {
    // 金の外縁の内側に白い芯を残し、先端へ線を収束させる。
    const blade = (size, color) => {
      const y = size * w
      path([[start, 0], [ridge, -y], [head, 0], [ridge, y]], color)
    }
    blade(39, grad(start, 0, head, 0, '#ffc24000', '#ffb02043', '#ffba3610'))
    if (staged && coverRatio && age >= 0) {
      const body = coverBody(target)
      c.save()
      c.clip(body)
      blade(14, '#ffbb4028')
      c.restore()
      // 残りの芯と流線だけを胴の外に限定。外側の fade がクリップを戻す。
      body.rect(-320, -80, 760, 160)
      c.clip(body, 'evenodd')
    }
    blade(14, grad(start, 0, head, 0, '#ffad2600', '#e18c24af', '#ffbf46'))
    blade(5, '#fffde3')
    for (const side of [-1, 1]) {
      for (const layer of [0, 1]) {
        const y = side * w * (19 + 15 * layer)
        const x = start + length * (.11 + .19 * layer)
        const tint = grad(x, 0, head, 0, '#ffd66100', '#ffc452b0', '#fff7dd')
        path([[x, y], [ridge, y * .31], [head, 0], [ridge, y * .45]], tint)
      }
    }
    blade(1.6, '#ffffff')
    path([[head - 117 * w, 0], [head - 53 * w, -9 * w], [head, 0],
      [head - 53 * w, 9 * w]], '#fff5ce')
  })
}

function drawBreakthrough(age, flash) {
  if (age < 0) return
  const hit = extr(age / 9)
  fade(1 - ease(age / 10), () => {
    oval(0, 0, 7 + 22 * hit, 17 + 55 * hit, null, '#ffcc72', 3.5 - 2 * hit)
    oval(0, 0, 5 + 18 * hit, 14 + 49 * hit, null, '#fff1c4a0', 1.5)
  })
  const exit = age - 3
  if (exit < 0) return
  const u = extr(exit / 10)
  fade(1 - ease((exit - 3) / 12), () => {
    c.translate(165, 0)
    // 出口から押し広がる空気の縁。中心は透かして軌跡を見せる。
    const radius = 19 + 74 * u
    const tip = 188 * extr(exit / 4)
    for (const sign of [-1, 1]) {
      const y = sign * radius
      c.beginPath()
      c.moveTo(tip, 0)
      c.quadraticCurveTo(62 * u, y * .32, -28 * u, y)
      c.quadraticCurveTo(18 * u, y * .29, tip, 0)
      c.fillStyle = grad(0, y, 0, 0, '#fff1bbac', '#ffcd6455', '#fff5bd00')
      c.fill()
    }
    if (flash) fade(1 - ease(exit / 8), () => {
      bloom(0, 0, 94, '#ffaf36ae')
      star(0, 0, 41, 1.55, '#ffdf88')
      star(0, 0, 76, .39, '#fffbe5')
    })
  })
}

function drawPierceShards(age) {
  // 突き抜けた側の破片。乱数を固定しコマ戻しでも位置を揃える。
  if (age >= 2) {
    seed = 277
    for (let j = 0; j < 23; j++) {
      const travel = sat((age - 2 - 2 * rand()) / (9 + 6 * rand()))
      const x = 145 + extr(travel) * (72 + rand() * 212)
      const y = (rand() - .5) * (20 + 246 * extr(travel))
      const size = 1 + rand() * 3
      fade(ease(travel / .13) * (1 - ease(travel)), () => {
        c.translate(x, y)
        c.rotate(Math.atan2(y, x - 116))
        path([[-size * 11, 0], [0, -size], [size * 3, 0], [0, size]],
          j % 3 ? '#ffe189' : '#fffef4')
      })
    }
  }
}

function pierceSample(t, noise, low) {
  if (t < 0) return .48 * low * pulse((t + .135) / .135) ** 2
  return .39 * (noise - low) * Math.exp(-64 * t)
    + .34 * sin(tau * (173 * t + 1.8 * (1 - Math.exp(-170 * t)))) * Math.exp(-32 * t)
    + .13 * sin(tau * 1530 * t) * Math.exp(-26 * t)
}
