// 計画72の通常斬撃。固定軌道の接点を実際の被弾位置へ合わせる。
const strong = false
let impactAge, release
export function drawSlash(context, age, { x, y, dir, rotation }) {
  if (age <= -11 || age >= 33) return
  c = context
  impactAge = age / 60
  release = Math.max(0, age - 8) / 60
  const curve = descendingCut(true)
  const hit = edgeContact(curve)
  const exit = sat((age - 21.15) / 11)
  const vanish = .66 * exit + .34 * ease(exit)
  c.save()
  c.translate(x, y)
  c.scale(dir, 1)
  c.rotate(rotation)
  c.translate(-hit.x, -hit.y)
  fade(ease((age + 11) / 2) * (1 - ease((vanish - .79) / .21)), () => fixedStroke(curve, vanish, true))
  if (age >= 0 && age < 18) fade(.5 + .5 * extr(age / 2), () => contactLight(curve, 18, true))
  c.restore()
}
