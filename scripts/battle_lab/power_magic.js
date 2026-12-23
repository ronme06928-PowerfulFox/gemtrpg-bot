// 強力魔法は通常版と同じ飛翔時計を使う。粒の位置は時刻から直接求める。
const glint = '#ffeaac'

function powerMagicPose(i, t) {
  const p = plainPose(i, t)
  if (!i) {
    const load = ease(windup) * (1 - ease(rush * 3))
    const recoil = pulse(rush)
    p.x -= 12 * load + 18 * recoil
    p.ang -= .05 * load + .04 * recoil
    p.y += 6 * load
  } else {
    const shove = extr(after / .16) * (1 - ease((after - .16) / .42))
    p.x += (kind === 2 ? 23 : 31) * shove
    p.y += kind === 1 ? 19 * pulse(after / .16) : -8 * shove
    p.ang += .048 * shove
  }
  return p
}

function prism(size) {
  path([[0, -size], [size * .44, 0], [0, size], [-size * .44, 0]], mana, pearl, 1)
  path([[0, -size], [0, size], [-size * .44, 0]], glint)
  path([[0, 0], [size * .44, 0], [0, size]], iris)
}

function gatherMagic(t) {
  const charge = ease((t + 24) / 10)
  fade(charge * (1 - ease((t - 1) / 20)), () => {
    c.translate(454, 289)
    const r = 80 + 44 * charge + 14 * extr(t / 14)
    bloom(0, 0, 176, '#8b61fc99')
    c.save()
    c.scale(.72, 1)
    c.rotate(-t * .04)
    oval(0, 0, r, r, null, glint, 2)
    for (let i = 0; i < 8; i++) {
      c.rotate(PI / 4)
      c.beginPath()
      c.arc(0, 0, r - 6, .09, PI / 4 - .09)
      c.strokeStyle = mana
      c.lineWidth = 3
      c.stroke()
      c.save()
      c.translate(0, -r)
      prism(i % 2 ? 10 : 17)
      c.restore()
    }
    c.restore()
    for (let i = 0; i < 22; i++) {
      const u = sat((t + 24 - i % 8) / 18)
      fade(pulse(u), () => {
        const a = i * 2.4 + u * .86
        const dist = 147 * (1 - u * u)
        c.translate(cos(a) * dist * .74, sin(a) * dist)
        c.rotate(a + PI / 2)
        prism(5 + i % 6)
      })
    }
    fade(pulse((t + 12) / 20), () => {
      flare(0, 0, 88, 105, '#cbc1ffdc')
      flare(0, 0, 89, 9, pearl)
    })
  })
}

function hammerInlay() {
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    path([[30, -35], [39, -35], [39, 35], [30, 35], [35, 0]], glint)
    line(-51, side * 58, 51, side * 58, glint, 4)
    c.restore()
  }
  bloom(0, 0, 31, '#fff2bbcc')
  prism(18)
}

function magicRelease(age, target) {
  const u = extr(age / 26)
  fade(1 - ease((age - 7) / 25), () => {
    if (kind === 0) {
      // 切断線の両側へ、結晶の縁だけを扇状に散らす。
      c.translate(880, 287)
      c.rotate(-.47)
      for (let i = 0; i < 12; i++) {
        const t = sat((age - i % 4) / 24)
        fade(pulse(t), () => {
          const side = i % 2 ? 1 : -1
          c.translate(side * (53 + i % 5 * 18) * extr(t), (i - 5.5) * 27 * u)
          c.rotate(side * (.6 + t * 1.8))
          prism(9 + i % 6)
        })
      }
    } else if (kind === 1) {
      c.translate(880, 317)
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const t = sat((age - i) / 23)
          const x = side * (40 + 34 * i) * extr(t)
          const y = (i % 2 ? -1 : 1) * pulse(t) * (31 + 9 * i)
          fade(pulse(t), () => {
            c.translate(x, y)
            c.rotate(side * (.32 + t * .83))
            prism(12 + i * 2)
          })
        }
      }
      oval(0, 32 * u, 210 * u, 44 * u, null, glint, 4 - 3 * u)
    } else {
      // 出口の光は先端が抜けた後だけ発生し、被弾後の立ち絵に追従する。
      const t = sat((age - 3) / 27)
      if (!t) return
      c.translate(target.x + 43, 287)
      const size = extr(t)
      fade(pulse(t), () => flare(0, 0, 39, 83, '#ffdf9799'))
      oval(0, 0, 22 * size, 86 * size, null, glint, 3 - 2 * t)
      for (let i = 0; i < 9; i++) {
        const x = size * (44 + i % 3 * 18)
        const y = (i - 4) * size * 18
        path([[0, 0], [x * .6, y * .6 - 3.5], [x, y], [x * .6, y * .6 + 3.5]], i % 2 ? mana : glint)
      }
    }
  })
}
