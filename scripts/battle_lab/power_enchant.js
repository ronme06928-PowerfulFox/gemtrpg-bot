// 通常の踏み込みと接点を共有する。追加の移動は溜めと停止解除後だけ。
function empoweredPose(i, t) {
  const p = attack.pose(i, t)
  const d = t - 2.4
  if (i) {
    const recoil = extr(d / .17) * (1 - ease((d - .2) / .43))
    const lift = [8, 5, 3][kind] * pulse(d / .39)
    p.x += [33, 36, 51][kind] * recoil
    p.up += lift
    p.y -= lift
    p.ang += [.08, .13, .035][kind] * recoil
  } else {
    const load = ease((t - 1.7) / .325) * (1 - ease((t - 2.025) / .26))
    p.x += 16 * pulse(d / .19) - 23 * load
    p.y += 11 * load + 8 * pulse(d / .21)
    p.ang += .047 * pulse(d / .21) - .065 * load
  }
  return p
}

function empoweredCamera() {
  // 陣の消失後、接触と停止解除に分けて反動を出す。
  const focus = ease(rush) * (1 - ease((after - (8 + hold + delay) / 60) / .48))
  if (kind !== 1) {
    const contact = pulse(impactAge / .105)
    const kick = pulse(after / .21)
    const wave = contact * sin(impactAge * 143) + 1.9 * kick * sin(after * 118)
    cam.z = 1 + .158 * focus + .035 * kick
    cam.pan = 167 * focus + (kind === 2 ? 8 : 4) * wave
    cam.lift = (kind === 0 ? 8 : 4) * wave
    return
  }
  const shock = pulse(after / .23) * 10
  cam.z = 1 + .158 * focus + .028 * pulse(after / .25)
  cam.pan = 167 * focus + sin(clock * 123) * shock
  cam.lift = cos(clock * 133) * shock + 16 * pulse(after / .4)
}

function crystalCrown() {
  c.save()
  oval(0, 0, 212, 212, null, mana, 3)
  oval(0, 0, 198, 198, null, '#c7adffab', 2)
  for (let i = 0; i < 12; i++) {
    c.rotate(PI / 6)
    path([[-31, -189], [0, -228], [31, -189], [0, -171]], '#a288ff66', pearl, 2)
    path([[0, -228], [11, -192], [0, -171], [-11, -192]], mana)
  }
  c.restore()
}

function drawManaSurge(p, age) {
  // 陣の外周から立ち上がる結晶。術者の顔の手前には描かない。
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const t = sat((age + 39 - i * 2) / 26)
      fade(pulse(t), () => {
        const r = 116 + i * 20
        const converge = ease((t - .45) / .55)
        c.translate(mix(280 + side * r, p.x + side * 76, converge),
          416 - (176 + 31 * (i % 3)) * extr(t) + 55 * converge)
        c.rotate(side * (.15 + t * .53))
        const size = 19 + 13 * pulse(t)
        path([[-4, 0], [0, 138], [5, 0]], grad(0, 0, 0, 138, mana, '#907aff00'))
        bloom(0, 0, 39, '#a095ffba')
        prism(size)
      })
    }
  }
  fade(pulse((age + 16) / 21), () => {
    const prev = attack.pose(0, et - .15)
    for (let i = 0; i < 4; i++) {
      const y = p.y - 65 - 49 * i
      const x = prev.x - 93 - 33 * (i % 2)
      path([[x, y + 22], [p.x, y - 10], [p.x, y + 10]],
        grad(x, y, p.x, y, '#997aff00', '#b9bcff99', pearl))
    }
  })
}

// 外殻だけを収束させ、着弾後の結晶は変形させない。
function crystalBlow(x, y, age, release) {
  fade(ease((age + 24) / 8) * (1 - ease((age - 13) / 9)), () => {
    c.translate(age < 0 ? x + 56 * release : 843, mix(y, 300, release))
    const lock = ease((age + 18) / 18)
    bloom(0, 0, 90, '#a491ffda')
    for (let i = 0; i < 6; i++) {
      c.rotate(PI / 3)
      const r = 59 - 18 * lock
      path([[0, -r], [19, -r + 12], [0, -12], [-19, -r + 12]],
        i % 2 ? '#7463e4' : mana, pearl, 1.8)
      path([[0, -r], [0, -12], [-19, -r + 12]], '#eeffff87')
    }
    flare(0, 0, 28, 28, pearl)
  })
  if (age < 0) return
  fade(1 - ease((age - 16) / 21), () => {
    const surge = extr((age - 12) / 24)
    const r = 33 + 24 * extr(age / 10)
    c.translate(843 + 61 * surge, 300)
    flare(0, 0, 44 + 91 * surge, 36, '#9d86ffd9')
    // 停止解除に合わせて圧力の縁を割り、打ち込んだ向きへ散らす。
    for (let i = 0; i < 12; i++) {
      const scatter = extr((age - 12 - i * 7 % 5) / 19)
      const a = i * PI / 6 + .19 * sin(i * 4) * scatter
      const distance = r * (i % 2 ? .79 : 1) + (54 + i * 23 % 52) * scatter
      c.save()
      c.translate(cos(a) * distance * .89, sin(a) * distance * .78 + 18 * scatter ** 3)
      c.rotate(a + .74 * sin(i * 5) * scatter)
      const w = 12 - 5 * scatter
      const length = 8 + (7 + i * 13 % 16) * scatter
      path([[length, 0], [0, -w], [-length, 0], [0, w]], mana, pearl, 1)
      path([[length, 0], [0, w], [-length, 0]], iris)
      c.restore()
    }
  })
}

function empoweredCut(age) {
  const start = -.21
  const span = enchantArc.contact + .94 - start
  const hit = (enchantArc.contact - start) / span
  const elapsed = Math.max(0, age - scene.stop)
  const front = age < 0 ? hit * sat((age + 8) / 8) ** 1.6 : mix(hit, 1, ease(elapsed / 8))
  const exit = ease((elapsed - 9) / 10)
  if (front <= exit) return
  const outside = [], inside = []
  for (const [u, width] of revealCrescent(exit, front)) {
    const angle = start + u * span
    outside.push(enchantRim(angle))
    inside.push(enchantRim(angle, width * 1.66))
  }
  c.save()
  c.shadowBlur = 16
  c.shadowColor = iris
  c.lineJoin = 'round'
  polishedEdge(outside.concat(inside.reverse()), 64, age)
  c.restore()
}

function polishedEdge(blade, width, age) {
  const {cx, cy, radius} = enchantArc
  const steel = c.createRadialGradient(cx, cy, radius - width, cx, cy, radius)
  steel.addColorStop(0, '#6344c7')
  steel.addColorStop(.36, iris)
  steel.addColorStop(.68, mana)
  steel.addColorStop(.87, pearl)
  steel.addColorStop(1, '#ffffff')
  path(blade, steel, pearl, 2)
  // 反射だけが刃に沿って移る。輪郭と接触点は動かさない。
  const [x, y] = enchantRim(-.15 + 2.2 * ease((age + 5) / 28), width * .45)
  const sheen = c.createRadialGradient(x, y, 0, x, y, 94)
  sheen.addColorStop(0, '#ffffff')
  sheen.addColorStop(.35, '#f5ffffda')
  sheen.addColorStop(1, '#c6edff00')
  c.shadowBlur = 0
  path(blade, sheen)
}

function releaseEnchantment(age, target) {
  if (kind === 0) {
    const [x, y] = enchantRim(enchantArc.contact)
    fade(pulse((age - scene.stop) / 25), () => {
      c.translate(x, y)
      c.rotate(enchantArc.contact)
      const spread = extr((age - scene.stop) / 26)
      for (let i = 0; i < 14; i++) {
        c.save()
        c.translate((i - 6.5) * 21 * spread, (i % 2 ? -1 : 1) * (34 + 15 * (i % 4)) * spread)
        c.rotate(i * 2.4 + spread)
        prism(5 + i % 7)
        c.restore()
      }
    })
  } else if (kind === 2) {
    const t = sat((age - scene.stop - 1) / 28)
    fade(pulse(t), () => {
      c.translate(target.x + 45, 287)
      const reach = extr(t)
      oval(0, 0, 17 * reach, 81 * reach, null, mana, 2)
      flare(0, 0, 22, 95, '#cab6ffbe')
      for (let i = -4; i <= 4; i++) {
        c.save()
        const length = (65 + 20 * cos(i * 4)) * reach
        c.translate(length, i * 24 * reach)
        c.rotate(PI / 2 + i * .21)
        prism(16 - 9 * t)
        c.restore()
      }
    })
  }
}
