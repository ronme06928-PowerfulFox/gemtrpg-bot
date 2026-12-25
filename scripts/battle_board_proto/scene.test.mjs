import test from 'node:test'
import assert from 'node:assert/strict'
import { damagePosition, readings, reserveVisibility, sceneAt, timeline } from './scene.mjs'

for (const mode of ['C', 'B', 'A']) {
  for (const enemy of [false, true]) {
    for (const count of [1, 3]) {
      test(`${mode} ${enemy ? '敵' : '味方'}始動 ${count}撃`, () => {
        const t = timeline({ mode, enemy, count })
        const first = sceneAt(t, 0)
        const end = sceneAt(t, t.end)
        assert.deepEqual(first.actors, end.actors)
        assert.equal(end.zoom, 0)
        assert.equal(end.window, 0)
        assert.equal(t.hits.length, count)
        assert.equal(t.hits[0] - t.power, 114)
        let previous = first
        for (let f = 0; f <= t.end; f++) {
          const frame = sceneAt(t, f)
          assert.equal(frame.damage, t.hits.filter(hit => hit <= f).length * 4)
          assert.equal(frame.bleed, frame.damage / 4 * 5)
          assert.equal(frame.winner, enemy ? 1 : 0)
          assert.equal(new Set(frame.actors.map(a => a.id)).size, 4)
          for (const a of frame.actors) {
            assert.ok(a.y - a.h > 0 && a.y < 675)
            if (mode !== 'A') assert.ok(Math.abs(a.x - previous.actors[a.id].x) < 55)
          }
          previous = frame
        }
        assert.equal(sceneAt(t, t.hits[0]).window, 1)
        assert.equal(sceneAt(t, t.hits[0]).actors[t.enemy ? 1 : 0].x < 600, !enemy)
      })
    }
  }
}
test('接近が寄りに先行し、額が開いても二人の位置が飛ばない', () => {
  const t = timeline({ mode: 'C' })
  const p = sceneAt(t, t.start + 45)
  assert.ok(p.actors[0].x > 400 && p.actors[1].x < 800)
  assert.equal(p.zoom, 0)
  assert.equal(p.window, 0)
  assert.equal(sceneAt(t, t.power).zoom, 1)
  assert.equal(sceneAt(t, t.end - 1).window, 0)
  assert.equal(timeline({ mode: 'C', short: true }).power - t.start, 30)
})
test('攻撃側を左へ切り替えてもダメージの対象は同じ', () => {
  const t = timeline({ mode: 'C', enemy: true, swap: true })
  assert.ok(sceneAt(t, t.power).actors[1].x < 600)
  assert.equal(sceneAt(t, t.end).actors[1].x > 600, true)
  assert.equal(sceneAt(t, t.end).winner, 1)
})

test('接触前に刃が顔へ上がらず、吹き飛びの間も数値欄が空いている', () => {
  for (const enemy of [true, false]) {
    const t = timeline({ enemy })
    for (let age = -10; age < 46; age++) {
      const s = sceneAt(t, t.last + age)
      const target = s.actors[1 - s.winner]
      const fx = s.impact
      const label = damagePosition(target,fx.dir,age)
      assert.ok((label.x-target.x)*fx.dir >= target.h*.35)
      assert.ok(Math.abs(label.x-target.x) < target.h*.65)
      assert.ok(label.y < target.y-target.h*.5)
      assert.ok(fx.y - 80 * Math.sin(fx.rotation) - 90 * Math.cos(fx.rotation) > 315)
      if (age === 0) assert.ok(Math.abs(target.x - fx.x) <= 40)
    }
  }
})

test('連撃の切れ目で人物が止まり、復帰で状態が巻き戻らない', () => {
  const t = timeline({ count: 3 })
  for (const hit of t.hits.slice(1)) {
    const f = hit - 48
    assert.deepEqual(sceneAt(t, f - 1).actors, sceneAt(t, f).actors)
    assert.deepEqual(sceneAt(t, f + 1).actors.map(a => a.id), [0, 1, 2, 3])
  }
  assert.equal(sceneAt(t, t.end).bleed, 15)
})

test('勝者は打ち合った位置を保ち、そのまま斬り抜く', () => {
  for (const enemy of [true, false]) {
    const t = timeline({ enemy, count: 3 })
    for (const hit of t.hits) {
      const at = age => sceneAt(t, hit + age).actors[Number(enemy)]
      for (let age = -26; age < 0; age++) {
        const a = at(age)
        assert.ok(a.dir * (at(age + 1).x - a.x) >= 0)
      }
      assert.deepEqual(at(0), at(7))
    }
  }
})

test('数字・技名・HPと重なる控えだけが、出ている間だけ退く', () => {
  const target = { x:812, y:487, h:267 }
  const at = (age,more) => readings({ damage:7, impact:{dir:1}, winner:0, actors:[null,target], match:{}, age, window:0, ...more })
  const reserve = { x:960, y:470, h:267 }
  const seen = (age,actor=reserve,more) => reserveVisibility(actor,at(age,more))
  assert.equal(seen(-12),1)
  assert.equal(seen(10),0)
  assert.equal(seen(80),1)
  assert.equal(seen(10,{...reserve,x:560}),1)
  assert.equal(seen(10,{...reserve,y:180}),1)

  // 技名・ダイスとHPは、数字の出ない時も読ませる。
  const actors = [{dir:1},{dir:-1}], labels = [{x:406,y:110,alpha:1},{x:794,y:110,alpha:1}]
  const open = readings({ damage:0, age:-90, actors, match:{}, window:1, labels })
  assert.equal(reserveVisibility({x:387,y:640,h:180},open),0)
  assert.equal(reserveVisibility({x:806,y:240,h:180},open),0)
  assert.equal(reserveVisibility({x:70,y:480,h:150},open),1)
  // 一方攻撃は、技のない側の見出しに座標がない。
  const solo = readings({ damage:0, age:-90, actors, match:{}, window:1, labels:[{alpha:0,y:0},labels[1]] })
  assert.equal(reserveVisibility({x:387,y:640,h:180},solo),0)
  const closed = readings({ damage:0, age:-90, actors, match:{}, window:0, labels:labels.map(l => ({...l,alpha:0})) })
  assert.equal(reserveVisibility({x:387,y:640,h:180},closed),1)
})
