import { smooth } from './scene.mjs'

// 威力と勝者は左右順。移動の先頭と勝者は別に指定する。
const slash = ['横振り', 8, 14], guard = ['結晶防壁', 6, 12], evade = ['影渡り', 6, 12]
export const responses = [
  { label: '防御成功', kind: 'guard', pair: [0,1], move: [0,658,487], slots: [12,11],
    skills: [slash,guard], powers: [10,10], winner: 1, damage: 0, hold: 14 },
  { label: '防御失敗', kind: 'guard', pair: [0,3], move: [3,815,354], slots: [9,10],
    skills: [guard,slash], powers: [8,12], winner: 1, damage: 4, hold: 10 },
  { label: '回避成功', kind: 'evade', pair: [2,1], move: [1,346,487], slots: [7,8],
    skills: [evade,slash], powers: [10,10], winner: 0, damage: 0 },
  { label: '回避失敗', kind: 'evade', pair: [2,1], move: [2,164,355], slots: [6,5],
    skills: [slash,evade], powers: [12,8], winner: 0, damage: 12 },
  { label: '引き分け', kind: 'draw', pair: [0,3], move: [0,686,470], slots: [4,3],
    skills: [slash,['袈裟斬り', 6, 11]], powers: [10,10], winner: null, damage: 0 },
  { label: '一方攻撃', kind: 'solo', pair: [2,3], move: [3,498,315], slots: [null,2],
    skills: [null,slash], powers: [null,12], winner: 1, damage: 12 }
]

// 追跡カメラを適用する前に、対決中の足運びだけを差し替える。
export function respond(s, m) {
  const { kind, damage } = m
  const age = s.age
  const phase = (start, duration) => smooth((age - start) / duration)
  const meet = phase(-39,13)
  const recover = phase(12,24)
  const bounce = phase(-22,11) - recover
  const drive = .22 * phase(-39,31) + .78 * phase(-18,18) - recover
  const recoil = phase(0,8) - phase(15,22)
  s.winner = m.winner
  if (kind === 'guard') s.guardSide = m.pair.findIndex(key => key !== m.lead)
  s.clash = kind === 'draw' ? s.clash : 0
  if (age < -48) return
  for (const a of s.actors.slice(0,2)) {
    const attacking = m.pair[a.id] === m.lead
    let step = 0, lift = 0, lean = 0
    if (kind === 'draw') {
      step = 71 * (meet - recover) - 121 * bounce
      lift = 12 * Math.sin(Math.PI * phase(-22,26))
      lean = .1 * s.clash - .16 * bounce
    } else if (attacking) {
      step = kind === 'guard' ? 79 * (meet - recover) +
        (damage ? 85 * (phase(-14,14) - recover) : -112 * bounce) : 164 * drive
      lean = step / 970
      lift = 10 * Math.sin(Math.PI * phase(-36,36))
    } else {
      if (kind === 'evade') {
        const slip = damage ? 36 * (phase(-5,7) - recover) : 152 * (phase(-14,10) - phase(12,18))
        step = -slip
        lift = slip * .43 * (1 - phase(-4,16))
        lean = -slip / 760
        s.slip = slip
      }
      if (kind === 'guard') {
        step = 24 * (phase(-46,20) - phase(-22,20))
        lean = .09 * (phase(-46,20) - phase(-18,18))
      }
      if (damage) {
        step -= 72 * recoil
        lift += 18 * recoil
        lean -= .2 * recoil
      }
    }
    a.x = 600 - a.dir * (193.75 - step)
    a.y = 490 - lift
    a.angle = a.dir * lean
  }
}
