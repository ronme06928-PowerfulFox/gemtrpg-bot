// t は停止中に進まない人物の時計。光は独立した命中後のコマ数で進める。
function strikePose(i, t) {
  const p = plainPose(i, Math.min(t, 1.7))
  const d = t - 2.4
  if (i) {
    const recoil = extr(d / .21) * (1 - ease((d - .21) / .4))
    p.x += 99 * recoil
    p.up = 29 * pulse(d / .37)
    p.y += 10 * pulse((d - .37) / .13) - p.up
    p.ang = .205 * recoil - .045 * pulse((d - .37) / .24)
    return p
  }
  const approach = sat((t - 2.025) / .375)
  const load = ease((t - 1.7) / .325) * (1 - ease(approach / .64))
  const retreat = (d - (8 + hold + delay) / 60) / .47
  const push = ease(approach ** 1.55) * (1 - ease(retreat))
  p.x += 354 * push - 49 * load + 19 * pulse(d / .21)
  p.up = 9 * pulse(approach) + 22 * pulse(retreat)
  p.y += 23 * load + 12 * push + 8 * pulse(d / .16) - p.up
  p.ang = -.16 * load + (.19 - .12 * ease(d / .24)) * push
  return p
}

function drawImpact(age, flash) {
  if (age < 0 || age >= 26) return
  c.save()
  c.translate(835, 302)
  c.globalCompositeOperation = 'lighter'
  const spread = extr(age / 22)
  const energy = 1 - ease((age - 4) / 17)
  const light = '#fff9da'
  const rim = '#ffc35b'
  // 進行方向に押しつぶした輪を二段に分けてほどく。
  c.rotate(-.12)
  for (const lag of [0, 3]) {
    const u = sat((age - lag) / 17)
    if (u <= 0) continue
    const radius = 30 + 134 * extr(u)
    fade((1 - u) ** 1.6, () => {
      const x = 28 * u
      oval(x, 0, radius * .57, radius, null, '#ffaf3555', 20 * (1 - u))
      oval(x, 0, radius * .57, radius, null, lag ? rim : light, 6 * (1 - u))
    })
  }
  // 同じコマへ戻るたびに同じ破片を描く。
  seed = 731
  for (let j = 0; j < 32; j++) {
    const angle = (j + rand() * .78) * tau / 32
    const length = 55 + rand() * 134
    const reach = 17 + length * spread
    const width = 1.5 + rand() * 5
    const tail = reach - length * (.2 + .55 * energy)
    fade(energy, () => {
      c.save()
      c.rotate(angle)
      path([[tail, 0], [reach - 14, -width], [reach, 0], [reach - 18, width * .5]],
        grad(tail, 0, reach, 0, '#ffb12d00', rim, light))
      c.restore()
    })
  }
  if (flash) fade(1 - ease((age - 2) / 11), () => {
    bloom(0, 0, 119, '#ffb339d0')
    bloom(0, 0, 69, light)
    star(0, 0, 98, .68, light)
    c.rotate(.87)
    star(0, 0, 61, 1.2, '#fff3af')
  })
  c.restore()
}

function strikeSample(t, noise, low) {
  return t < 0 ? low * .33 * pulse((t + .21) / .21)
    : .58 * sin(tau * (71 * t + 2.2 * (1 - Math.exp(-70 * t)))) * Math.exp(-13 * t)
      + .38 * noise * Math.exp(-78 * t) + .46 * low * Math.exp(-18 * t)
}

// 再生位置を指定できるよう、各攻撃の音をモノラルPCMにする。
function makeHitAudio(sample, contact = matches[6].contact) {
  const hz = 24000
  const samples = hz * 4
  const view = new DataView(new ArrayBuffer(44 + samples * 2))
  const bytes = new Uint8Array(view.buffer)
  const tag = (offset, value) => bytes.set(new TextEncoder().encode(value), offset)
  tag(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, hz, true)
  view.setUint32(28, hz * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, samples * 2, true)
  let low = 0
  seed = 81
  for (let j = 0; j < samples; j++) {
    const t = j / hz - contact / 60
    const noise = rand() * 2 - 1
    low += .16 * (noise - low)
    const sound = sample(t, noise, low)
    view.setInt16(44 + 2 * j, sound * 22000, true)
  }
  return new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })))
}
