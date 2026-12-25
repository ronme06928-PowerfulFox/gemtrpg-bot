import test from 'node:test'
import assert from 'node:assert/strict'
import { cover, footing, unobscured } from './footing.mjs'
import { formation } from './formation.mjs'
import { roundAt, roundTimeline } from './round.mjs'

// 実際の陣形の足元を、演出の座標（1200×675）に近い大きさで使う。
function field(allies, enemies, boss = false) {
  const { places, unit } = formation({ allies, enemies, width:1130, height:560, boss })
  const homes = places.map(p => [p.x+p.w/2,p.y+unit.slot+p.portrait,p.portrait])
  const side = name => places.flatMap((p,i) => p.side === name ? [i] : [])
  return { homes, allies:side('ally'), enemies:side('enemy') }
}
function play(f, list) {
  const ground = footing(f.homes)
  const entries = list.map(([pair,lead]) => ({ pair, ...ground.meet(pair,lead), skills:[['剣',1,8],['槌',1,9]],
    slots:[7,4], powers:[9,5], winner:0, damage:4 }))
  return Object.assign(roundTimeline('responses',{ homes:f.homes, entries, quickCamera:true }),{ fieldCamera:true })
}

test('走り寄る駒だけが動き、背後の駒は立った所に残る', () => {
  const f = field(3,3), [a,b] = f.allies, [x,y] = f.enemies, ground = footing(f.homes)
  const first = ground.meet([a,x],a)
  first.after.forEach((p,k) => { if (k !== a) assert.deepEqual(p,f.homes[k]) })
  const next = ground.meet([b,y],b)
  assert.deepEqual(next.before,first.after)
  assert.deepEqual(next.after[a],first.after[a])
  const calm = footing(f.homes).meet([a,x],a,{ranged:true})
  assert.equal(calm.far,true)
  assert.deepEqual(calm.after,f.homes)
})
test('重なり具合は、同じ所で1、離れると0になる', () => {
  const at = (x,ground) => ({x,ground,h:200})
  assert.equal(cover(at(0,0),at(0,0)),1)
  assert.equal(cover(at(0,0),at(120,0)),0)
  assert.equal(cover(at(0,0),at(0,165)),0)
  const row = Array.from({length:60},(_,i) => cover(at(0,0),at(i*2,0)))
  assert.ok(row.every((n,i) => !i || (n <= row[i-1] && row[i-1]-n < .06)))
})
test('対決の二人は薄くならず、重なる控えは消え、離れた控えは変わらない', () => {
  const at = (key,x,ground) => ({key,x,ground,h:200})
  const actors = [at(0,400,490),at(1,800,490),at(2,410,495),at(3,100,400)]
  assert.deepEqual(unobscured(actors,[1,1,0,0],[1,-1,0,-1]).map(n => +n.toFixed(2)),[1,1,0,1])
  // 控えどうしが重なった時は、後から来た方だけを見せる。
  assert.deepEqual(unobscured([at(0,0,0),at(1,0,0)],[0,0],[0,1]),[0,1])
})
test('全員で同じ相手を攻めても、対決中に二人と重なって見える駒はない', () => {
  for (const [n,e,boss] of [[3,3],[6,6],[4,10],[4,1,true]]) {
    const f = field(n,e,boss), x = f.enemies[0]
    const t = play(f,f.allies.map(k => [[k,x],k]))
    for (const m of t.matches) {
      const s = roundAt(t,m.contact), duel = s.actors.slice(0,2)
      for (const a of s.actors.slice(2)) {
        const seen = s.clear[a.key]*Math.max(...duel.map(b => cover(a,b)))
        assert.ok(seen < .26,n+'対'+e+' '+m.lead+' '+a.key+' '+seen)
      }
      assert.deepEqual(m.pair.map(k => s.clear[k]),[1,1])
    }
  }
})
test('薄さは、場面が次の対決へ替わる時も飛ばない', () => {
  const f = field(4,4), [a,b,c] = f.allies, [x,y] = f.enemies
  const t = play(f,[[[a,x],a],[[b,x],b],[[a,y],y],[[c,x],c]])
  let old = roundAt(t,0).clear
  for (let n=1; n<t.end; n++) {
    const now = roundAt(t,n).clear
    now.forEach((v,k) => assert.ok(Math.abs(v-old[k]) < .2,n+' '+k+' '+old[k]+'→'+v))
    old = now
  }
  assert.ok(old.every(v => v === 1),'次の陣形では全員が見える')
})
