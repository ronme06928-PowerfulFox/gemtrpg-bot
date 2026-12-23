import test from 'node:test'
import assert from 'node:assert/strict'
import { roundTimeline, roundAt } from './round.mjs'
import { approachPoint } from './field_camera.mjs'

const homes = [[-20,290,110],[1070,414,140],[340,450,120],[830,275,108]]
const entries = []
const positions = homes.slice()
for (const [pair,lead] of [[[0,1],0],[[0,3],3]]) {
  const move = approachPoint(positions, pair, lead)
  positions[lead] = [...move.slice(1), positions[lead][2]]
  entries.push({ pair, move, skills:[['剣',1,8],['槌',1,9]], slots:[7,4], powers:[5,9], winner:1, damage:4 })
}
const t = roundTimeline('responses', { homes, entries })
t.fieldCamera = true
test('60分の1秒より短い移動も補間し、命中前にHPが減らない', () => {
  const m = t.matches[0]
  const a = roundAt(t,m.depart+12), b = roundAt(t,m.depart+12.5)
  assert.notEqual(a.camera.x,b.camera.x)
  assert.equal(roundAt(t,m.hit-.1).damageById[0],0)
  assert.equal(roundAt(t,m.hit).damageById[0],4)
})
const near = (a,b) => assert.ok(Math.abs(a-b) < .001, a+' / '+b)

test('獣王との接近は仕掛け手から両者へ。対決のたびに同じ人物の縮尺比と足元を維持', () => {
  const homes = [[100,420,126],[1000,460,270],[30,300,110]]
  const positions = homes.slice()
  const entries = [[0,1,0],[2,1,1]].map(([left,right,lead]) => {
    const pair = [left,right], move = approachPoint(positions,pair,lead,true)
    positions[lead] = [...move.slice(1),positions[lead][2]]
    return {pair,move,boss:true,skills:[['剣',1,8],['槌',1,9]],slots:[7,4],powers:[5,9],winner:0,damage:4}
  })
  const t = roundTimeline('responses',{homes,entries,quickCamera:true})
  t.fieldCamera = true
  for (const m of t.matches) {
    const start = roundAt(t,m.depart), end = roundAt(t,m.arrive)
    const [ally,boss] = end.actors
    if (m.lead === 0) assert.ok(start.actors[0].h >= 190 && start.camera.scale > end.camera.scale)
    assert.ok(boss.h >= 310 && boss.ground-boss.h >= 160)
    near(ally.h/boss.h,homes[m.pair[0]][2]/homes[1][2])
    near(ally.ground,boss.ground)
    near((ally.x + boss.x)/2,600)
  }
  assert.deepEqual(t.matches[1].before,t.matches[0].after)
})
test('短い寄りと交代でも接近・ロール・命中・復帰の尺を保つ', () => {
  const fast = roundTimeline('responses', { homes, entries, quickCamera:true })
  fast.fieldCamera = true
  const [a,b] = fast.matches
  assert.equal(a.depart,16)
  assert.equal(b.depart-a.back,14)
  assert.equal(fast.transitions[0].middle,b.rollStart)
  assert.equal(t.end-fast.end,136)
  for (const [i,m] of fast.matches.entries()) {
    const old = t.matches[i]
    for (const key of ['rollStart','power','arrive','contact','hit','back']) {
      assert.equal(m[key]-m.depart,old[key]-old.depart)
    }
    for (const key of ['depart','arrive','hit']) {
      const next = roundAt(fast,m[key])
      assert.deepEqual(next.camera,roundAt(t,old[key]).camera)
      assert.equal(next.index,i)
    }
  }
  near(roundAt(fast,0).camera.scale,1)
  const mid = b.rollStart
  for (const key of ['x','y','scale']) {
    near(roundAt(fast,mid-.000001).camera[key],roundAt(fast,mid).camera[key])
  }
})
test('一方攻撃だけ出目確定直後に踏み込み、命中と次の対決を24コマ早める', () => {
  const solo = { ...entries[0], kind:'solo', skills:[['剣',1,8],null], powers:[5,null], winner:0 }
  const options = { homes, entries:[solo,entries[1]], quickCamera:true }
  const old = roundTimeline('responses', options)
  const now = roundTimeline('responses', { ...options, quickSolo:true })
  now.fieldCamera = true
  const [a,b] = now.matches
  assert.equal(a.hit-a.depart,90)
  assert.equal(a.rollStart,old.matches[0].rollStart)
  assert.equal(a.rollFrames,54)
  const fixed = a.rollStart + a.rollFrames
  assert.equal(roundAt(now,fixed).labels[0].face,5)
  assert.ok(roundAt(now,fixed+10).actors[0].x > roundAt(now,fixed).actors[0].x)
  assert.equal(roundAt(now,a.hit-.1).damageById[1],0)
  assert.equal(roundAt(now,a.hit).damageById[1],4)
  assert.equal(b.depart-a.back,14)
  for (const key of ['depart','arrive','contact','hit','back']) {
    assert.equal(b[key],old.matches[1][key]-24)
  }
})
test('戦場、控え、仕掛け手、標的を同じ視点で見る', () => {
  for (const m of t.matches) {
    for (let f=m.depart; f<m.contact-25; f+=3) {
      const s=roundAt(t,f)
      for (const a of s.actors) {
        const [x,y,h]=s.world[a.key]
        near(a.h,h*s.camera.scale)
        near(a.x,x*s.camera.scale+s.camera.x)
        near(a.ground,y*s.camera.scale+s.camera.y)
      }
    }
    const {camera,world} = roundAt(t,m.arrive)
    near(world[m.pair[0]][0]*camera.scale + camera.x,406.25)
    near(world[m.pair[1]][0]*camera.scale + camera.x,793.75)
  }
})
test('次の仕掛け手への移動は連続し、最後は宣言の陣形に戻る', () => {
  const f = t.transitions[0].middle
  const a = roundAt(t,f-1), b = roundAt(t,f)
  for (const p of a.actors) assert.ok(Math.abs(p.x-b.actors.find(q=>q.key===p.key).x)<60)
  for (const p of roundAt(t,t.end).actors) {
    near(p.x,homes[p.key][0])
    near(p.y,homes[p.key][1])
  }
})
