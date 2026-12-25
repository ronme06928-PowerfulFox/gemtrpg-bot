import test from 'node:test'
import assert from 'node:assert/strict'
import records from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}
import { duel } from './duel.mjs'
import { LEVEL, cursor, duelSounds, roundSounds } from './sounds.mjs'

const play = id => {
  const {exchange} = records.find(r => r.id === id).steps[0]
  return duel(exchange,{sides:[0,1],names:['攻','守'],roll:40,clash:135,blow:137})
}
const named = (d,name) => duelSounds(d).filter(c => c.name === name)

test('どの記録でも、一覧にある音だけを時刻の順に鳴らす', () => {
  for (const {id,steps} of records) for (const step of steps) {
    const {exchange} = step
    if (!exchange?.events.some(e => ['clash','blow'].includes(e.type))) continue
    for (const sides of [[0,1],[1,0]]) {
      const d = duel(exchange,{sides,names:['攻','守'],roll:40,clash:135,blow:137}), list = duelSounds(d)
      assert.ok(list.length,id)
      for (const [i,c] of list.entries()) {
        assert.ok(c.name in LEVEL,id+' '+c.name)
        assert.ok(Number.isFinite(c.at) && c.at >= d.start && c.at < d.back,id+' '+c.name+' '+c.at)
        assert.ok(c.gain > 0 && c.gain <= 1.3 && c.rate > 0 && Math.abs(c.pan) <= 1,id+' '+c.name)
        assert.ok(!i || list[i-1].at <= c.at)
      }
    }
  }
})
test('斬撃は絵と同じ時刻に、打ごとに鳴る。足す音は打ごとに高い', () => {
  const d = play('triple_free'), hits = d.beats.map(b => b.hit)
  assert.deepEqual(named(d,'rise').map(c => c.at),hits.map(h => h-10))
  assert.deepEqual(named(d,'cut').map(c => c.at),hits)
  assert.deepEqual(named(d,'sweep').map(c => c.at),hits.map(h => h+8))
  const up = named(d,'gather').map(c => c.rate)
  assert.ok(up[0] < up[1] && up[1] < up[2])
  assert.deepEqual([named(d,'heavy').length,named(d,'charge').length],[1,1])
  assert.equal(named(d,'total')[0].at,d.total.at)
})
test('避けた打は接触の音を出さず、破れた打は当たる', () => {
  const d = play('evade_break')
  assert.equal(d.beats[0].evade.evaded,true)
  assert.equal(named(d,'evade').length,1)
  assert.equal(named(d,'cut').length,d.beats.length-1)
  assert.ok(named(d,'cut').every(c => c.at > d.beats[0].hit))
})
test('衝突は回数だけ、決着だけ押し合う。全て割れた時だけ砕ける', () => {
  const d = play('clash_longest'), clashes = d.beats.filter(b => b.type === 'clash')
  assert.deepEqual(named(d,'clash').map(c => c.at),clashes.map(b => b.hit))
  assert.deepEqual(named(d,'press').map(c => c.at),[clashes.at(-1).hit])
  assert.deepEqual(named(d,'shatter').map(c => c.at),[clashes.at(-1).hit])
  assert.equal(named(d,'chip').length,clashes.length-1)
})
test('障壁は防御だけ。破られた破砕は割れる絵に合わせる', () => {
  const lost = play('guard_lose'), won = play('guard_win')
  assert.equal(named(lost,'clash').length,0)
  assert.equal(named(lost,'guard')[0].at,lost.beats[0].hit)
  assert.equal(named(lost,'shatter')[0].at,lost.beats[0].hit+10)
  assert.equal(named(won,'guard').length,1)
})
test('全て吸収した打は硬い音、倒した打の後は倒れる音', () => {
  assert.ok(named(play('barrier_absorb'),'soak').length)
  assert.equal(named(play('barrier_absorb'),'heavy').length,0)
  const d = play('defeat_midway'), last = d.beats.at(-1)
  assert.ok(named(d,'fall')[0].at > last.hit+20)
})
test('一回だけ先読みし、遅れた音と速度の違いを扱う', () => {
  const cues = [10,20,30,200].map(at => ({at,name:'cut'}))
  const c = cursor(cues)
  assert.deepEqual(c.take(4,1).map(x => [x.cue.at,+x.delay.toFixed(3)]),[])
  assert.deepEqual(c.take(8,1).map(x => [x.cue.at,+x.delay.toFixed(3)]),[[10,.033]])
  assert.deepEqual(c.take(9,1),[])
  assert.deepEqual(c.take(22,2).map(x => [x.cue.at,+x.delay.toFixed(3)]),[[20,0],[30,.067]])
  // 重い描画で大きく飛んだ分は、まとめて鳴らさない。
  assert.deepEqual(c.take(260,1),[])
})
test('一戦を通した音は、対決ごとの走り寄りを加えて時刻の順に並ぶ', () => {
  const one = play('clash_basic')
  const t = {matches:[{play:one,lead:0,depart:20,before:[[0,0]],after:[[300,0]]},{play:one,lead:0,depart:21,before:[[5,0]],after:[[9,0]]}]}
  const list = roundSounds(t)
  assert.equal(list.filter(c => c.name === 'run').length,1)
  assert.ok(list.every((c,i) => !i || list[i-1].at <= c.at))
})
test('攻撃の種類ごとの音を、絵の時刻に当てる', () => {
  const {exchange} = records.find(r => r.id === 'triple_free').steps[0]
  const make = art => duel(exchange,{sides:[0,1],names:['攻','守'],arts:[art,null],roll:40,clash:135,blow:137})
  for (const magic of [true,false]) for (const ranged of [true,false]) for (const form of ['slash','strike','pierce']) {
    const d = make({form,magic,ranged}), list = duelSounds(d)
    assert.ok(list.every(c => c.name in LEVEL && c.at >= d.start),form)
    const hit = list.filter(c => c.at === d.beats[0].hit && c.pan === 0).map(c => c.name)
    assert.ok(hit.includes(ranged ? form+'Bolt' : {slash:'cut',strike:'blow',pierce:'thrust'}[form]),form+' '+hit)
    assert.equal(list.some(c => c.name === 'circle'),ranged && magic)
    assert.equal(list.some(c => c.name === 'rise'),!ranged && form === 'slash')
  }
})
