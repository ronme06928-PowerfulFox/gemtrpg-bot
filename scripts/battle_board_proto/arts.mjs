// 攻撃の種類は、技の分類・距離・属性だけで決める。判定には関わらない。
const forms = {斬撃:'slash',打撃:'strike',貫通:'pierce'}
export const plain = {form:'slash',magic:false,ranged:false}
export const artOf = skill => skill ? {form:forms[skill.attribute] ?? 'slash',
  magic:skill.category === '魔法',ranged:skill.distance === '遠隔'} : null

// 強力な絵にする威力と、当たった瞬間に止めるコマ数。
export const STRONG = 18
export const stopOf = strong => strong ? 10 : 8
// 弾が飛ぶコマ数と、出目を威力へ足してから当たるまでのコマ数。
export const flightOf = art => !art?.ranged ? 0 : art.form === 'strike' ? 30 : 18
export const leadOf = art => art?.ranged ? flightOf(art)+4 : 15

// ［宣言した側, 応じる側］のうち走り寄る側。遠隔だけなら誰も動かない。
export function runner(roles, arts) {
  const i = roles.findIndex((role,n) => role === 'attack' && !arts[n]?.ranged)
  return i < 0 ? null : i
}
