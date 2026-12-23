let slashVersion = 'D'

function powerGem(radius) {
  const burst = pulse((frame - 62) / 22)
  bloom(0, 0, radius * (1.7 + burst), '#ffb22acc')
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4
    const r = radius * (1.14 + burst * .42)
    star(cos(a) * r, sin(a) * r, 2 + 8 * burst, 1.45, '#ffe593')
  }
}

function powerCamera() {
  const pull = ease(windup) * (1 - ease(rush))
  const impact = pulse((impactAge + .025) / .21)
  cam.z -= .093 * pull
  cam.z += .067 * impact
  cam.lift += 7 * sin(clock * 99) * pulse(after / .26)
  if (slashVersion === 'D') {
    cam.sink = 12 * pulse(impactAge / .26)
    const follow = extr(after / .13) * (1 - ease((after - .13) / .36))
    cam.pan += 27 * follow
    cam.lift -= 5 * follow
    cam.lift += 6 * pulse((after - .49) / .12)
  }
}

function powerPose(i, t) {
  const p = plainPose(i, Math.min(t, 1.7))
  const d = t - 2.4
  if (i) {
    const kick = extr(d / .24) * (1 - ease((d - .33) / .59))
    p.x += 142 * kick
    p.ang = .27 * kick
    p.up = (slashVersion === 'D' ? 19 : 26) * pulse(d / .49)
    p.y += 12 * pulse((d - .49) / .15) - p.up
    return p
  }
  const approach = sat((t - 2.025) / .375)
  const original = slashVersion === 'A'
  const lunge = ease(approach ** (original ? 2.1 : 2.5))
  const load = ease((t - 1.7) / (original ? .325 : .245)) * (1 - lunge)
  const back = sat((d * 60 - 8 - hold - delay) / 28)
  const reach = lunge * (1 - ease(back))
  p.x += 344 * reach - (original ? 76 : 88) * load
  p.up = (original ? 31 : 20) * pulse(lunge) + 32 * pulse(back)
  p.ang = -.21 * load + (.22 - .115 * ease(d / .18)) * reach
  p.y += 22 * load + 11 * pulse(d / .22) - p.up
  if (!original) {
    const carry = extr(d / .15) * (1 - ease((d - .15) / .32))
    p.x += 27 * carry
    p.ang += .095 * carry - .055 * load
    p.y += 9 * carry
  }
  return p
}

function drawPowerSlash(age, flash, target) {
  if (slashVersion !== 'A') {
    drawCrescent(age, flash, slashVersion !== 'B')
    if (slashVersion === 'D') {
      dust(203, 2.14, -1)
      dust(target.x, 2.89, 1)
      const land = sat((after - .49) / .25)
      fade(pulse(land) * .75, () => {
        oval(target.x, 437, 55 + 113 * extr(land), 9 + 8 * land, null, '#ffda92', 3 * (1 - land))
      })
    }
    return
  }
  if (age <= -11 || age >= 39 + hold + delay) return
  const curve = descendingCut(true)
  const vanish = ease((release * 60 - 8 - hold * .55) / 17)
  // 図形は通常斬撃と同じ基準点。副軌跡だけが遅れて追いつく。
  fade(ease((age + 11) / 2) * (1 - vanish ** 3), () => {
    const echo = (lag, shift, width, opacity) => {
      const tip = Math.max(0, curve.front - lag * (1 - ease(after / .24)))
      if (tip <= 0) return
      fade(opacity, () => {
        c.translate(890 + shift, 287 - shift)
        c.rotate(PI / 4)
        c.scale(1, width)
        c.rotate(-PI / 4)
        c.translate(-890, -287)
        fixedStroke({ ...curve, front: tip }, vanish, true)
      })
    }
    echo(.15, -65, .44, .7)
    echo(.23, 22, .69, .53)
    echo(0, 0, 1.37, 1)
  })
  if (age < 0) return
  if (flash && age < 23) contactLight(curve, 23, true)
  cutSparks(edgeContact(curve), age, 38)
}

// Dは完成した三日月の位置と幅を固定し、進行方向にだけ露出範囲を変える。
function finishedWidth(u) {
  return 74 * .52 * pulse(u) ** .9 * ease((1 - u) / .115) * ease(u / .18)
}

const crescentProfile = Array.from({ length: 161 }, (_, i) => [i / 160, finishedWidth(i / 160)])

function revealCrescent(start, end) {
  const visible = [[start, 0]]
  for (const [u, width] of crescentProfile) {
    if (u <= start || u >= end) continue
    // 切っ先が本来の幅へ接線を合わせてつながるよう、先端からの距離で上限を付ける。
    const limit = 205 * Math.min(end - u, u - start)
    const ratio = Math.min(1, limit / (2 * width))
    visible.push([u, width * ratio * (2 - ratio)])
  }
  visible.push([end, 0])
  return visible
}

// 一枚の円弧を内側へ帯状に塗り分ける。切っ先と根元は同じ曲線上を進む。
function drawCrescent(age, flash, resist) {
  if (age <= -10) return
  const elapsed = release * 60
  const exit = ease((elapsed - 8 - hold * .48) / 18)
  if (exit >= 1) return
  const bite = resist ? .038 * extr(age / scene.stop) : 0
  const hit = .58
  const advance = resist ? ease(sat(elapsed / 8) ** .63) : sat(elapsed / 8)
  const front = age < 0 ? hit * ((age + 10) / 10) ** 1.6
    : hit + bite + (1 - hit - bite) * advance
  const angle = u => .79 + (u - hit) * 1.99
  const radius = 304
  const cx = 910 - radius * sin(.79)
  const cy = 269 + radius * cos(.79)
  const point = (u, inset) => [cx + (radius - inset) * sin(angle(u)), cy - (radius - inset) * cos(angle(u))]
  const [x, y] = point(hit + bite, 0)
  const force = resist ? ease(age / scene.stop) * (1 - ease(elapsed / 6)) : 0
  fade(ease((age + 10) / 3) * (1 - exit ** 2), () => {
    const fixed = slashVersion === 'D'
    const nodes = fixed ? revealCrescent(exit, front) : Array.from({ length: 81 }, (_, j) => {
      const u = mix(exit, front, j / 80)
      const end = ease((front - u) / .115)
      const width = 74 * pulse(u) ** .9 * end * ease((u - exit) / .18)
      return [u, width * (1 - .48 * ease(elapsed / 10))]
    })
    const band = (outer, inner, color) => {
      const left = [], right = []
      for (const [u, width] of nodes) {
        left.push(point(u, outer * width))
        right.push(point(u, inner * width))
      }
      path(left.concat(right.reverse()), color)
    }
    band(-.21, 1.14, '#ffbc3825')
    band(-.07, 1, grad(540, 180, 985, 420, '#ffb03025', '#ed8a26b8', '#ffcd6266'))
    band(0, .73, grad(585, 200, 950, 373, '#ffc74866', '#ffed99', '#ffa72890'))
    band(0, .29, '#ffe394')
    band(0, .12, '#fffef5')
    band(.93, .96, '#ffd875')
    if (fixed) return
    // 金色の筋を内側だけに走らせる。
    for (let i = 0; i < 4; i++) {
      const start = .34 + i * .135
      const shine = mix(exit, front, sat((age + 9 - i * 3) / 26))
      const [a, b] = point(shine, 0)
      band(start, start + .023, grad(a - 97, b - 90, a + 97, b + 90,
        '#fff5c100', '#fff9dc', '#fff5c100'))
    }
  })
  if (age < 0) return
  if (flash) {
    const burst = resist ? pulse((elapsed + 1) / 10) : pulse(age / 12)
    fade(.54 * (1 - ease(age / 7)) + force + burst, () => {
      c.translate(x, y)
      c.rotate(angle(hit + bite))
      bloom(0, 0, 88 - 44 * force + 42 * burst, '#ffb62cb8')
      bloom(0, 0, 44, '#fff5ab')
      star(0, 0, 67 + 61 * burst - 32 * force, .42, '#fffef0')
    })
  }
  if (resist && age < scene.stop) {
    fade(pulse(age / scene.stop), () => {
      for (let j = 0; j < 11; j++) {
        const a = j * 2.4
        const r = (85 + 23 * sin(j)) * (1 - force)
        kite(x + r * cos(a), y + r * sin(a), 3.2, cream)
      }
    })
  }
  const sparks = resist ? elapsed : age
  if (sparks >= 0) cutSparks({ x, y, angle: angle(hit + bite) }, sparks, 32)
}

function cutSparks(hit, age, count) {
  seed = 541
  for (let j = 0; j < count; j++) {
    const u = sat((age - rand() * 6) / (20 + rand() * 19))
    const angle = hit.angle + (rand() - .5) * 1.9
    const distance = (75 + rand() * 170) * extr(u)
    const size = 1 + rand() * 4
    fade(pulse(u) ** .7, () => {
      c.translate(hit.x + distance * cos(angle), hit.y + distance * sin(angle) + u * u * 37)
      c.rotate(angle)
      path([[-size * 7, 0], [0, -size], [size * 2, 0], [0, size]], j % 2 ? gold : cream)
    })
  }
}
