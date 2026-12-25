import { duelAt } from './duel.mjs'
import { flightOf, stopOf } from './arts.mjs'

// 音の名前と大きさの対応は、ここだけに置く。素材は scripts/sound_lab/board/build.py が作る。
export const LEVEL = {
  roll:.42,reroll:.34,set:.3,gather:.34,charge:.4,
  rise:1.05,cut:1.05,sweep:1.05,swing:.7,blow:.9,rush:.8,thrust:.9,
  circle:.36,slashFly:.6,strikeFly:.6,pierceFly:.6,slashBolt:.85,strikeBolt:.85,pierceBolt:.85,heavy:.42,soak:.55,evade:.5,
  clash:.7,flash:.6,press:.42,chip:.4,shatter:.62,guard:.58,
  fall:.55,total:.34,run:.3
}

// 近接の攻撃の音。接近・接触・振り抜きの順。打撃と貫通は、接触と抜ける音が一つ。
const melee = {slash:['rise',10,'cut','sweep'],strike:['swing',15,'blow',null],pierce:['rush',6,'thrust',null]}

// 1つの対決で鳴らす音。at はコマで、絵の時間割（duel）と同じ時計。
export function duelSounds(d) {
  const list = []
  const add = (name,at,{gain = 1,rate = 1,side} = {}) =>
    list.push({name,at,gain,rate,pan:side === undefined ? 0 : side ? .32 : -.32})
  const broken = (b,side,at) => {
    const lost = b.lost?.[side]
    if (lost?.length) add(duelAt(d,b.hit).sides[side].broken === null ? 'chip' : 'shatter',at,{side})
  }
  let nth = 0
  for (const b of d.beats) {
    const span = b.roll ?? b.evadeRoll
    if (span) {
      add(span[1]-span[0] > 40 ? 'roll' : 'reroll',span[0],{side:b.side})
      add('set',span[1],{side:b.side})
    }
    if (b.type === 'clash') {
      const guard = d.heads.findIndex(h => h.findLast(x => x.at <= b.start || x === h[0])?.skill.role === 'guard')
      add(guard >= 0 ? 'guard' : d.arts.some(a => a?.magic) ? 'flash' : 'clash',b.hit,guard < 0 ? {} : {side:guard})
      if (guard < 0 && b.decided) add('press',b.hit)
      // 障壁が割れる絵は接触の10コマ後。
      for (const side of [0,1]) broken(b,side,b.hit+(side === guard ? 10 : 0))
      continue
    }
    nth = b.linked ? nth+1 : 0
    const to = 1-b.side, evaded = b.evade?.evaded, last = b.finisher || b.defeat
    const own = b.wounds.filter(w => w.side === to && w.source === 'normal')
    const lost = own.some(w => w.amount > w.absorbed)
    if (last) add('charge',b.hit-27,{side:b.side})
    add('gather',b.take,{side:b.side,rate:2**(Math.min(nth,6)*2/12)})
    const {form,magic,ranged} = b.art, gain = last || b.strong ? 1.15 : 1
    if (evaded) add('evade',b.hit-4,{side:to})
    if (ranged) {
      const shot = b.hit-flightOf(b.art)
      if (magic) add('circle',Math.max(d.start,shot-24),{side:b.side})
      add(form+'Fly',shot,{side:b.side,gain})
      if (!evaded) add(form+'Bolt',b.hit,{gain})
    } else {
      const [near,lead,touch,out] = melee[form]
      add(near,b.hit-lead,{gain})
      if (!evaded) add(touch,b.hit,{gain})
      if (out) add(out,b.hit+(evaded ? 8 : stopOf(b.strong)),{gain:evaded ? .55 : gain})
    }
    if (own.length && !lost) add('soak',b.hit,{side:to})
    else if (lost && last) add('heavy',b.hit+2,{side:to})
    if (b.wounds.some(w => !['normal','barrier'].includes(w.source))) add('chip',b.hit+14,{side:to,gain:.8})
    broken(b,to,b.hit)
    if (b.defeat) add('fall',b.hit+34,{side:to})
  }
  if (d.total) add('total',d.total.at)
  return list.sort((a,b) => a.at-b.at)
}

export function roundSounds(t) {
  return t.matches.flatMap(m => {
    const [from,to] = [m.before[m.lead],m.after[m.lead]]
    const run = Math.hypot(to[0]-from[0],to[1]-from[1]) > 40
    return [...(run ? [{name:'run',at:m.depart,gain:1,rate:1,pan:0}] : []),...duelSounds(m.play)]
  }).sort((a,b) => a.at-b.at)
}

// 少し先まで一度だけ取り出す。遅れは秒。大きく飛んだ分は捨てる。
export function cursor(cues, ahead = .08, late = .1) {
  let next = 0
  return { take(frame, speed) {
    const due = []
    while (next < cues.length) {
      const delay = (cues[next].at-frame)/60/speed
      if (delay > ahead) break
      if (delay >= -late) due.push({cue:cues[next],delay:Math.max(0,delay)})
      next++
    }
    return due
  } }
}
