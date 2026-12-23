import test from 'node:test'
import assert from 'node:assert/strict'
import { skills, findSkills, accepts, editor, predict, people, statusList } from './declaration.mjs'
import { roundTimeline, roundAt } from './round.mjs'

test('FPは現値から予約後を表示。変更は置き換え、他枠の予約で不足する技は確定できない', () => {
  const e = editor(), moon = skills(2)[1]
  e.pick(moon)
  assert.deepEqual(e.estimate(people[0],'fp'),{ current:3, after:1 })
  e.aim('7')
  assert.ok(e.autoReady())
  e.commit()
  assert.deepEqual(e.estimate(people[0],'fp',moon),{ current:3, after:1 })
  e.aim('3')
  assert.ok(!e.autoReady())
  e.select('5')
  e.aim('3')
  e.pick(moon)
  assert.equal(e.estimate(people[0],'fp').after,-1)
  assert.ok(!e.ready())
  e.select('8')
  e.undo()
  assert.equal(e.available(people[0],'fp'),3)
  for (const s of skills(6).slice(4)) {
    e.pick(s)
    assert.ok(e.ready() && !e.autoReady())
  }
})

test('技の分類・距離・属性で検索でき、対象と区別できる', () => {
  const list = skills(30)
  assert.deepEqual([...new Set(list.map(s => s.category))].sort(), ['物理','魔法','防御','回避','補助'].sort())
  for (const word of ['斬撃','遠隔','物理']) assert.ok(findSkills(list,word,'8').length)
})

test('状態5件は全表示。6件から残数にまとめる', () => {
  const states = people[1].states
  assert.deepEqual(statusList(states),{ visible: states, extra: 0 })
  assert.deepEqual(statusList([...states,['恐怖',2]]),{ visible: states.slice(0,4), extra: 2 })
})

test('MP予測は別の速度の予約を引き、変更中の予約を二重に引かない', () => {
  const e = editor(), list = skills(10)
  e.aim('7')
  e.pick(list[0])
  assert.deepEqual(e.estimate(people[0],'mp'),{ current:23, after:21 })
  e.commit()
  assert.deepEqual(e.estimate(people[0],'mp'),{ current:23, after:21 })
  assert.deepEqual(e.estimate(people[0],'mp',list[1]),{ current:23, after:18 })
  e.select(e.nextSlot())
  assert.equal(e.source,'5')
  assert.deepEqual(e.estimate(people[0],'mp',list[1]),{ current:23, after:16 })
  assert.deepEqual(e.estimate(people[2],'mp',list[1]),{ current:35, after:35 })
  e.select('8')
  e.undo()
  assert.equal(e.nextSlot(),'8')
  assert.equal(e.estimate(people[0],'mp').after,23)
})

test('対象と技はどちらを先に選んでも同じ。下書き、確定、取消を分ける', () => {
  const a = editor(), b = editor()
  const strike = skills(6)[0]
  a.aim('7')
  a.pick(strike)
  b.pick(strike)
  b.aim('7')
  assert.deepEqual(a.draft, b.draft)
  assert.equal(a.saved.size, 0)
  a.commit()
  a.aim('3')
  assert.equal(a.saved.get('8').target, '7')
  a.select('4')
  assert.equal(a.draft.skill, null)
  a.select('8')
  assert.equal(a.draft.target, '7')
  a.undo()
  assert.equal(a.saved.size, 0)
})

test('味方、自己、広域、対象専用、消費超過を区別する', () => {
  const a = editor(), list = skills(30)
  const skill = scope => list.find(s => s.scope === scope)
  a.pick(skill('enemy'))
  a.aim('4')
  assert.equal(a.draft.skill, null)
  a.pick(skill('ally'))
  assert.ok(a.ready())
  a.pick(skill('self'))
  assert.equal(a.draft.target, '8')
  a.pick(skill('all'))
  assert.ok(a.ready())
  assert.equal(a.draft.target, null)
  assert.ok(accepts('8','X',skill('enemy')))
  a.select('X')
  assert.equal(a.source, '8')
  a.pick({ ...skill('self'), cost: 999 })
  assert.ok(!a.ready())
})

test('適合判定と検索は401件目以降にも届く', () => {
  const list = skills(1200)
  const only = list.map((s,i) => ({...s, scope: i === 400 ? 'ally' : 'enemy'}))
  assert.equal(findSkills(only, '', '8', '4').length, 1)
  for (const i of [499,1199]) assert.deepEqual(findSkills(list, list[i].id, '8'), [list[i]])
})

test('相互指定、引き寄せの競合、取消、変更の順を予告する', () => {
  const a = editor()
  const strike = skills(6)[0]
  function save(id, target) {
    a.select(id)
    a.aim(target)
    a.pick(strike)
    a.commit()
  }
  assert.equal(predict(a,'8','7').get('8'), '相互指定')
  assert.equal(predict(a,'5','7').size, 0)
  assert.equal(predict(a,'8','X').size, 0)
  assert.equal(predict(a,'8','4').size, 0)
  save('8','3')
  assert.equal(predict(a).get('8'), '引き寄せ')
  assert.deepEqual([...predict(a,'5','3').keys()], ['5'])
  assert.deepEqual([...predict(a).keys()], ['8'])
  save('5','3')
  assert.deepEqual([...predict(a).keys()], ['5'])
  a.undo()
  assert.deepEqual([...predict(a).keys()], ['8'])
  save('5','3')
  save('8','3')
  assert.deepEqual([...predict(a).keys()], ['8'])
  a.select('4')
  a.pick(skills(6).find(s => s.scope === 'all'))
  a.commit()
  assert.equal(predict(a).size, 0)
})

test('出発時のロールは第6回の出目と第5回の足取り・確定・衝突を両立する', () => {
  const early = roundTimeline('early'), old = roundTimeline('quick'), long = roundTimeline('dash')
  assert.equal(early.end, old.end)
  for (const [i,m] of early.matches.entries()) {
    assert.equal(m.hit, old.matches[i].hit)
    assert.equal(m.rollStart + m.rollFrames, m.depart + 47)
    for (let n = 0; n <= 54; n++) {
      const s = roundAt(early, m.rollStart+n)
      assert.deepEqual(s.labels.map(l => l.face), roundAt(long, long.matches[i].power+n).labels.map(l => l.face))
      if (n >= 7) assert.ok(s.labels.every(l => l.alpha === 1))
    }
    for (let f = m.depart; f <= m.hit; f++) {
      assert.deepEqual(roundAt(early,f).actors, roundAt(old,f).actors)
    }
  }
})

test('ロールの延長は疾走と確定値を変えず、最後ほど目の変化を遅くする', () => {
  const long = roundTimeline('dash'), short = roundTimeline('quick')
  assert.equal(short.end, 1280)
  assert.equal(long.end, 1436)
  for (const [i,m] of long.matches.entries()) {
    const old = short.matches[i]
    for (let f = 0; f <= 32; f++) {
      assert.deepEqual(roundAt(long,m.depart+f).world, roundAt(short,old.depart+f).world)
    }
    for (const side of [0,1]) {
      const faces = Array.from({length:55}, (_,f) => roundAt(long,m.power+f).labels[side].face)
      const turns = faces.flatMap((n,k) => n !== faces[k-1] ? [k] : [])
      assert.ok(turns.length >= 10)
      assert.equal(turns.at(-1), 54)
      assert.ok(turns.at(-1)-turns.at(-2) > turns[1])
      assert.equal(faces.at(-1), m.powers[side])
      assert.equal(roundAt(long,m.hit).labels[side].face, m.powers[side])
    }
  }
})

test('遠くを速く走り、減速してダイスを振りながら構えまで詰める', () => {
  const dash = roundTimeline('dash')
  assert.ok(dash.end < roundTimeline('field').end)
  const speeds = []
  for (const m of dash.matches) {
    const side = m.pair.indexOf(m.lead)
    const gap = f => Math.abs(600 - roundAt(dash,f).actors[side].x)
    const spacing = f => {
      const [left, right] = roundAt(dash, f).actors
      return right.x - left.x
    }
    for (let f = m.depart; f < m.hit - 26; f++) {
      assert.ok(spacing(f + 1) < spacing(f), '相手との画面上の距離 ' + f)
    }
    for (let f = m.power; f < m.hit - 26; f++) {
      assert.ok(gap(f + 1) < gap(f), 'ダイスから衝突まで前進 ' + f)
    }
    const x = f => roundAt(dash, f).world[m.lead][0]
    const speed = f => Math.abs(x(f + 1) - x(f))
    const top = Math.max(...Array.from({length: m.power - m.depart}, (_,i) => speed(m.depart + i)))
    speeds.push(top)
    assert.ok(top > Math.abs(x(m.depart) - x(m.arrive)) / 55 * 1.5)
    assert.equal(m.arrive, m.hit - 48)
    for (let f = m.power; f < m.arrive; f++) {
      assert.ok(speed(f) > 0 && speed(f) < top)
      assert.ok(roundAt(dash,f).power >= 32)
    }
    assert.equal(roundAt(dash, m.hit).age, 0)
  }
  assert.ok(speeds[2] > speeds[0] && speeds[0] > speeds[3])
})
