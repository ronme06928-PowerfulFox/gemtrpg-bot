import test from 'node:test'
import assert from 'node:assert/strict'
import { roundTimeline, roundAt, syncRound } from './round.mjs'

test('衝突まで第7回と同じ軌道。拮抗を加えても同じ相手に一度だけ命中する', () => {
  const t = roundTimeline('shatter'), plain = roundTimeline('plain')
  assert.equal(t.end - plain.end, 80)
  assert.deepEqual(t.matches.map(m => m.hold), [20,38,8,14])
  for (const [i,m] of t.matches.entries()) {
    const p = plain.matches[i]
    assert.equal(m.contact - m.depart, 88)
    assert.equal(syncRound(t, plain, m.contact), p.contact)
    assert.equal(syncRound(t, plain, m.hit), p.hit)
    for (let n = 0; n <= m.contact - m.depart; n++) {
      assert.deepEqual(roundAt(t,m.depart+n).actors, roundAt(plain,p.depart+n).actors)
    }
    const at = f => roundAt(t,f)
    const start = at(m.contact)
    assert.equal(start.clash, 1)
    assert.equal(start.duel.sinceContact, 0)
    assert.equal(at(m.hit-22).duel.sinceBreak, 0)
    assert.equal(at(m.hit-22).duel.crack, 1)
    assert.deepEqual(start.labels.map(l => l.face), m.powers)
    assert.deepEqual(at(m.hit-1).damageById, start.damageById)
    assert.deepEqual(at(m.hit).damageById, roundAt(plain,p.hit).damageById)
    assert.deepEqual(at(m.hit).bleedById, roundAt(plain,p.hit).bleedById)
    assert.equal(at(m.hit).age, 0)
    for (let f = m.contact; f < m.hit; f++) {
      const a = at(f)
      assert.ok(a.age < 0)
      for (const b of a.actors) assert.ok(Math.abs(b.x - at(f+1).actors[b.id].x) < 24)
    }
  }
})
