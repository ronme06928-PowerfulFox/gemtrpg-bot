import test from 'node:test'
import assert from 'node:assert/strict'
import records from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}
import { artOf, flightOf, leadOf, runner } from './arts.mjs'
import { duel, duelAt } from './duel.mjs'
import { aimAt, approachPoint, clearShot } from './field_camera.mjs'
import { roundTimeline, roundAt } from './round.mjs'

const skill = (category,distance,attribute) => artOf({category,distance,attribute})
const sword = skill('物理','近接','斬撃'), spear = skill('物理','近接','貫通')
const blade = skill('魔法','遠隔','斬撃'), hammer = skill('魔法','遠隔','打撃'), arrow = skill('物理','遠隔','貫通')
const find = id => records.find(r => r.id === id).steps[0].exchange

test('分類・距離・属性だけで攻撃の種類を選ぶ', () => {
  assert.deepEqual(sword,{form:'slash',magic:false,ranged:false})
  assert.deepEqual(hammer,{form:'strike',magic:true,ranged:true})
  assert.deepEqual(arrow,{form:'pierce',magic:false,ranged:true})
  assert.equal(artOf(null),null)
  assert.equal(flightOf(sword),0)
  assert.ok(flightOf(hammer) > flightOf(blade) && leadOf(blade) > flightOf(blade))
})
test('走り寄るのは近接で攻める側だけ', () => {
  assert.equal(runner(['attack'],[sword]),0)
  assert.equal(runner(['attack'],[blade]),null)
  assert.equal(runner(['attack','attack'],[blade,sword]),1)
  assert.equal(runner(['attack','attack'],[sword,blade]),0)
  assert.equal(runner(['attack','attack'],[blade,arrow]),null)
  assert.equal(runner(['guard','attack'],[null,sword]),1)
  assert.equal(runner(['attack','evade'],[blade,null]),null)
  assert.equal(runner(['attack'],[null]),0)
})
test('出目は発射の前に威力へ足し、強力は打ごとの威力で決める', () => {
  for (const art of [sword,blade,hammer]) {
    const d = duel(find('triple_free'),{sides:[0,1],names:['甲','乙'],arts:[art,null],roll:20,clash:154,blow:156})
    for (const b of d.beats) {
      assert.equal(b.take,b.hit-b.load-leadOf(art))
      assert.ok(b.roll[1] > b.roll[0]+8 && b.roll[1] < b.take && b.roll[0] >= b.start)
      assert.equal(b.strong,b.power >= 18)
      assert.equal(duelAt(d,b.take-1).sides[0].power,b.previous)
      assert.equal(duelAt(d,b.take).sides[0].power,b.power)
    }
    if (art.ranged) for (let f=20; f<d.back; f++) assert.ok(Math.abs(duelAt(d,f).sides[0].step) < 30)
  }
  const heavy = duel(find('hard_loser'),{sides:[0,1],names:['甲','乙'],arts:[blade,sword],roll:20,clash:154,blow:156})
  assert.deepEqual(heavy.beats.filter(b => b.type === 'blow').map(b => [b.strong,b.art.form,b.art.ranged]),
    [[true,'slash',false],[false,'slash',true]])
})
const homes = [[324,487,135],[876,470,135],[190,420,120],[1010,430,120]]
const fight = (id,arts,pair=[0,1],spots=homes) => {
  const move = [pair[0],...spots[pair[0]].slice(0,2)]
  const t = roundTimeline('responses',{homes:spots,hp:[120,120,120,120],ids:['a','b','c','d'],quickCamera:true,
    entries:[{exchange:structuredClone(find(id)),sides:[0,1],pair,move,far:true,arts,slots:[7,4],names:['甲','乙']}]})
  t.fieldCamera = true
  return t
}
test('遠隔は二人とも動かず、最初の接触が早い', () => {
  const t = fight('triple_free',[blade,null]), [m] = t.matches
  assert.deepEqual(m.before,m.after)
  const near = roundTimeline('responses',{homes,hp:[120,120],ids:['a','b'],quickCamera:true,
    entries:[{exchange:find('triple_free'),sides:[0,1],pair:[0,1],move:[0,500,470],arts:[sword,null],slots:[7,4],names:['甲','乙']}]})
  assert.ok(m.play.first < near.matches[0].play.first-20)
  assert.ok(m.play.beats[0].hit-flightOf(blade) >= m.play.beats[0].roll[1])
})
test('連撃は二人を収めて続け、最後の打だけ標的へ寄る', () => {
  for (const [id,arts] of [['triple_free',[blade,null]],['clash_longest',[hammer,arrow]],['guard_lose',[blade,null]],['evade_break',[blade,null]]]) {
    const t = fight(id,arts), [m] = t.matches, d = m.play
    for (const b of d.beats) {
      const s = roundAt(t,b.hit), on = s.actors.slice(0,2)
      const target = b.type === 'clash' ? on : b.follow ? on : [on[1-b.side]]
      for (const a of target) assert.ok(a.x > 60 && a.x < 1140,id+' '+a.x)
    }
    const last = d.beats.at(-1), at = roundAt(t,last.hit)
    const wide = roundAt(t,(d.beats.find(b => b.follow || b.type === 'clash') ?? last).hit)
    if (last !== d.beats[0] && last.type === 'blow') assert.ok(at.camera.scale > wide.camera.scale,id)
  }
})
test('視点は飛ばずに弾を追う', () => {
  for (const id of ['triple_free','clash_longest','hard_loser']) {
    const t = fight(id,[blade,blade])
    let old = roundAt(t,0).camera
    for (let f=1; f<t.end; f++) {
      const now = roundAt(t,f).camera
      const middle = c => [(600-c.x)/c.scale,(337.5-c.y)/c.scale]
      const [a,b] = [middle(now),middle(old)]
      assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1]) < 26,id+' '+f+' '+Math.hypot(a[0]-b[0],a[1]-b[1]))
      old = now
    }
  }
})
test('弾の起点と終点は、二人の足元と大きさから決まる', () => {
  const t = fight('triple_free',[blade,null]), s = roundAt(t,t.matches[0].play.beats[0].hit)
  const aim = aimAt(s.actors,0)
  assert.equal(aim.dir,1)
  assert.ok(Math.abs(aim.x-s.actors[1].home[0]) < 60 && aim.y < s.actors[1].home[1])
  const back = aimAt(s.actors,1)
  assert.equal(back.dir,-1)
  assert.ok(Math.abs(aim.reach-back.reach) < .001)
  assert.ok(Math.abs(aim.angle) < .5)
})
test('近すぎる時と、上下に離れすぎた時だけ立ち位置を取り直す', () => {
  assert.equal(clearShot(homes,[0,1],0),true)
  const close = homes.map(p => p.slice())
  close[1][0] = 380
  assert.equal(clearShot(close,[0,1],0),false)
  close[1] = [660,120,190]
  assert.equal(clearShot(close,[0,1],0),false)
  const [,x,y] = approachPoint(close,[0,1],0)
  close[0] = [x,y,close[0][2]]
  assert.equal(clearShot(close,[0,1],0),true)
})
