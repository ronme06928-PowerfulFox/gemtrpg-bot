// 接触から停止解除までは粒子と光だけを動かす。
function powerStrikePose(i, t) {
  const p = plainPose(i, Math.min(t, 1.7))
  const d = t - 2.4
  if (i) {
    const flight = sat(d / .49)
    const recoil = extr(d / .26) * (1 - ease((d - .39) / .53))
    p.x += 143 * recoil
    p.up = 21 * 4 * flight * (1 - flight)
    p.y += 14 * pulse((d - .49) / .15) - p.up
    p.ang = .25 * recoil - .11 * pulse((d - .49) / .29)
    return p
  }
  const step = ease(sat((t - 2.025) / .375) ** 2.2)
  const load = ease((t - 1.7) / .26) * (1 - step)
  const retreat = sat((d * 60 - 8 - hold - delay) / 28)
  const reach = step * (1 - ease(retreat))
  const drive = extr(d / .12) * (1 - ease((d - .13) / .32))
  p.x += 355 * reach - 79 * load + 36 * drive
  p.up = 11 * pulse(step) + 25 * pulse(retreat)
  p.y += 29 * load + 11 * reach + 13 * drive - p.up
  p.ang = -.21 * load + .16 * reach + .105 * drive
  return p
}

function strikeCamera() {
  const charge = ease(windup) * (1 - ease(rush))
  const compression = ease(impactAge / holdTime)
  const burst = pulse(after / .21)
  cam.z += -.09 * charge + .048 * compression * (1 - ease(after / .15))
  cam.pan += 29 * extr(after / .16) * (1 - ease((after - .18) / .48))
  cam.lift += 10 * burst * sin(117 * after) + 7 * pulse((after - .49) / .13)
  cam.sink = 15 * burst
}

function drawPowerStrike(age, flash, target) {
  dust(217, 2.15, -1)
  if (age < 0) return
  const elapsed = age - scene.stop
  if (elapsed >= 29) {
    dust(target.x, 2.89, 1)
    const landing = sat((after - .49) / .25)
    fade(.8 * pulse(landing), () => {
      oval(target.x, 438, 53 + 126 * extr(landing), 10 + 10 * landing, null, gold, 4 * (1 - landing))
    })
  }
  if (elapsed >= 30) return
  c.save()
  c.translate(830, 307)
  c.rotate(-.12)
  c.globalCompositeOperation = 'lighter'
  if (elapsed < 0) compressImpact(age / scene.stop, flash)
  else releaseImpact(elapsed, flash)
  c.restore()
}

function compressImpact(u, flash) {
  const squeeze = ease(u)
  const radius = 101 - 80 * squeeze
  fade(extr(u * 5), () => {
    oval(0, 0, radius * .61, radius, null, '#ffc35377', 7 - 4 * squeeze)
    oval(0, 0, radius * .61, radius, null, '#fff3be', 1.6)
    seed = 135
    for (let j = 0; j < 22; j++) {
      const angle = (j + rand()) * tau / 22
      const r = 12 + (1 - squeeze) * (65 + rand() * 76)
      const tail = r + 4 + 30 * pulse(u)
      c.save()
      c.rotate(angle)
      path([[r, 0], [r + 6, -2], [tail, 0], [r + 6, 2]], j % 2 ? gold : cream)
      c.restore()
    }
  })
  if (flash) {
    bloom(0, 0, 92 - 48 * squeeze, '#ffad308f')
    bloom(0, 0, 46 - 18 * squeeze, '#fff8d3')
    star(0, 0, 22 + 30 * (1 - extr(u * 4)), 1.4, cream)
  }
}

function releaseImpact(elapsed, flash) {
  // 先行する薄い波と、後から押し出す厚い波。
  for (const lag of [0, 4]) {
    const u = (elapsed - lag) / 21
    if (u < 0 || u >= 1) continue
    const r = 21 + (lag ? 162 : 209) * extr(u)
    fade((1 - u) ** 1.45, () => {
      const x = 45 * extr(u)
      const width = r * (lag ? .58 : .76)
      oval(x, 0, width, r, null, '#ffac303e', lag ? 27 : 15)
      oval(x, 0, width, r, null, '#ffc356af', lag ? 12 : 6)
      oval(x, 0, width, r, null, '#fffadb', lag ? 5 : 2)
    })
  }
  seed = 604
  for (let j = 0; j < 44; j++) {
    const a = (j + rand()) * tau / 44
    const u = sat((elapsed - rand() * 3) / (12 + rand() * 15))
    const reach = 16 + (95 + rand() * 149) * extr(u)
    const w = 1 + 5 * rand()
    fade(pulse(u) ** .72, () => {
      c.translate(46 * extr(u), 49 * u * u)
      c.rotate(a)
      const tail = reach - (1 - u) * w * 18
      path([[tail, 0], [reach - w, -w], [reach + 9, 0], [reach - w, w]],
        grad(tail, 0, reach, 0, '#ffaf3200', '#ffc465', '#fffce6'))
    })
  }
  if (flash) fade(1 - ease(elapsed / 14), () => {
    const size = extr(elapsed / 4)
    bloom(0, 0, 96 + 68 * size, '#ffb23fce')
    bloom(0, 0, 52 + 29 * size, '#fff2c2')
    star(0, 0, 66 + 82 * size, .59, '#fffced')
    c.rotate(.82)
    star(0, 0, 46 + 36 * size, 1.4, '#ffdf9e')
  })
}

function powerStrikeSample(t, noise, low) {
  if (t < 0) return strikeSample(t, noise, low)
  const contact = (.3 * noise + .28 * sin(tau * t * 143)) * Math.exp(-49 * t)
  const stop = powerStop / 60
  const d = t - stop
  if (d < 0) return contact + low * .23 * pulse(t / stop)
  return contact + strikeSample(d, noise, low) * .78 + .36 * sin(tau * d * 59) * Math.exp(-8 * d)
}
