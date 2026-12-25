// 対決ごとの立ち位置と、背後の駒の薄さを決める。演出の座標だけを扱い、盤面の座標や判定には使わない。
import { approachPoint, clearShot } from './field_camera.mjs'
import { mix, smooth } from './scene.mjs'

// 走り寄った駒はその場に残る。ほかの駒は動かさない。
export function footing(homes) {
  let spots = homes
  return {
    // pair は左右の順。
    meet(pair, lead, { ranged = false, boss = false } = {}) {
      const before = spots, far = ranged && clearShot(before,pair,lead,boss)
      const move = far ? [lead,...before[lead].slice(0,2)] : approachPoint(before,pair,lead,boss)
      spots = before.map((p,k) => k === lead ? [move[1],move[2],p[2]] : p)
      return { before,after:spots,move,far }
    }
  }
}

// 二つの体の重なり具合。0は離れている、1は同じ所にいる。
export function cover(a, b) {
  const h = (a.h+b.h)/2
  return (1-smooth((Math.abs(a.x-b.x)/h-.24)/.34))*(1-smooth((Math.abs(a.ground-b.ground)/h-.3)/.5))
}

// 手前の駒と重なるほど薄くする。star は対決に出ている度合い、arrived は最後に走り寄った順。
export function unobscured(actors, star, arrived) {
  return actors.map(a => mix(actors.reduce((left,b) => {
    if (b.key === a.key) return left
    const lead = star[b.key]-star[a.key], later = arrived[b.key] > arrived[a.key] ? 1 : 0
    const front = lead >= 0 ? mix(later,1,lead) : mix(later,0,-lead)
    return left*(1-front*cover(a,b))
  },1),1,star[a.key]))
}
