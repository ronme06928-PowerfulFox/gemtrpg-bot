import test from 'node:test'
import assert from 'node:assert/strict'
import { editor, installRound } from './declaration.mjs'
import { pairing, powerChange } from './pairing.mjs'

test('通常威力と両端を比較し、上下混在と取得待ちは強弱を断定しない', () => {
  const normal = [3,8]
  for (const [range, expected] of [
    [[4,9],'up'], [[3,9],'up'], [[4,8],'up'], [[2,8],'down'], [[3,7],'down'],
    [[2,9],''], [[4,7],''], [[3,8],''], [undefined,'']
  ]) assert.equal(powerChange(range,normal),expected)
})

const blade = { id:'blade', scope:'enemy' }, guard = { id:'guard', scope:'enemy' }
function knownRound() {
  installRound({
    people:[
      { side:'ally', slots:['a','b'], speeds:{ a:4,b:4 } },
      { side:'enemy', slots:['x','y'], speeds:{ x:5,y:3 } }
    ],
    forecasts:{ x:{ target:'a',skill:blade }, y:{ target:'b',skill:guard } }
  })
  const state = editor()
  state.saved.set('a',{ skill:blade,target:'x' })
  state.saved.set('b',{ skill:guard,target:'y' })
  state.select('a')
  return state
}

test('同速でも確定済みの両端から同じ技と相手を読める', () => {
  const s = knownRound()
  assert.deepEqual(pairing(s,'y'),pairing(s,'b'))
  assert.equal(pairing(s,'y').chosen,guard)
  assert.equal(pairing(s,'x').match,'相互指定')
})
test('技を選んでから狙う場合とドラッグは引き寄せの候補を表示し、保存しない', () => {
  const s = knownRound()
  assert.equal(pairing(s,'y','a').match,'引き寄せ')
  s.undo()
  s.pick(blade)
  assert.equal(pairing(s,'y').source,'a')
  assert.equal(pairing(s,'y').match,'引き寄せ')
  assert.equal(s.draft.target,null)
  assert.equal(s.saved.size,1)
})
test('一方攻撃とマッチを区別し、手札のプレビューを解除すると元に戻る', () => {
  const s = knownRound()
  s.select('b')
  s.aim('x')
  assert.equal(pairing(s).match,undefined)
  assert.equal(pairing(s,null,null,blade).chosen,blade)
  assert.equal(pairing(s).chosen,guard)
  s.undo()
  assert.equal(pairing(s),null)
})

test('他の技で引き寄せ済みなら相手の実際の行き先を表示する', () => {
  const s = knownRound()
  s.saved.delete('a')
  s.saved.set('a',{ skill:blade,target:'y' })
  s.select('b')
  const pair = pairing(s)
  assert.equal(pair.match,undefined)
  assert.equal(pair.opponentTarget,'a')
  assert.equal(pairing(s,'y').source,'a')
})
test('引き寄せ候補の相手の技も、自分の速度に向けて表示する', () => {
  const s = knownRound()
  assert.equal(pairing(s,'y','a').opponentTarget,'a')
})

test('相手のいない手札は自分の技だけを読み、伏せた敵は出さない', () => {
  const s = knownRound()
  s.select('b')
  s.undo()
  const skill = { id:'heal',scope:'self' }
  assert.equal(pairing(s,null,null,skill).chosen,skill)
  assert.equal(pairing(s,null,null,skill).enemy,undefined)
  installRound({people:[{side:'ally',slots:['a']},{side:'enemy',slots:['x']}],forecasts:{}})
  const hidden = editor()
  hidden.select('a')
  assert.equal(pairing(hidden,'x'),null)
})

test('別の敵に固定された枠を狙う技は敵の狙いとして残す', () => {
  installRound({
    people:[{side:'ally',slots:['a'],locks:{a:'x'}},{side:'enemy',slots:['x','y']}],
    forecasts:{x:{target:'a',skill:blade},y:{target:'a',skill:guard}}
  })
  const s = editor()
  s.select('a')
  const pair = pairing(s,'y')
  assert.equal(pair.incoming,true)
  assert.equal(pair.enemy.skill,guard)
  assert.equal(pair.opponentTarget,'a')
  assert.equal(pair.match,undefined)
})
