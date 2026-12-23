import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, blows, check, fold, gaugeParts, locate, readingTime, rng, wrap } from './core.mjs'

test('判定は 出目の合計＋技能Lv が目標以上で成功', () => {
  assert.equal(check([3, 4], 2, 9).success, true)
  assert.equal(check([3, 3], 2, 9).success, false)
  const parts = gaugeParts(check([3, 6], 2, 9))
  assert.deepEqual(parts.map(p => [p.from, p.to]), [[0, 3], [3, 9], [9, 11]])
})

test('連撃は打ごとに威力が積み上がり、HPは0で止まる', () => {
  assert.deepEqual(blows(6, [4, 5, 3], 40), [
    { roll: 4, power: 10, hp: 30 }, { roll: 5, power: 15, hp: 15 }, { roll: 3, power: 18, hp: 0 }
  ])
})

test('畳んだ場面は、どの順で時刻を指しても同じ状態を返す', () => {
  const step = n => ({ chapter: 'a', hold: 1, make: () => ({ dur: 2, apply: s => { s.n += n }, log: ['+' + n] }) })
  const line = fold({ n: 0, log: [] }, [step(1), step(10), step(100)])
  assert.equal(line.end, 9)
  const seen = [8.5, 0, 5.5, 2.5, 3, 6.1].map(t => locate(line, t).state.n)
  assert.deepEqual(seen, [111, 0, 11, 1, 1, 11])
  assert.equal(locate(line, 2.5).clip, null)
  assert.equal(line.entries[0].before.n, 0)
  assert.deepEqual(line.entries[2].after.log, ['+1', '+10', '+100'])
})

test('進めても元の状態は変わらない', () => {
  const s = { n: 0, log: [] }
  advance(s, { apply: x => { x.n = 5 }, log: ['a'] })
  assert.deepEqual(s, { n: 0, log: [] })
})

test('乱数は種が同じなら同じ並び、待ちは文字数に比例', () => {
  const a = rng(5), b = rng(5)
  assert.deepEqual([a(), a(), a()], [b(), b(), b()])
  assert.ok(readingTime('短い') >= 1 && readingTime('あ'.repeat(36)) === 4.9)
})

test('折り返しは行頭に句読点を置かない', () => {
  const size = s => s.length
  assert.deepEqual(wrap('宿の主人、答える', 4, size), ['宿の', '主人、', '答える'])
  assert.deepEqual(wrap('あ\nい', 9, size), ['あ', 'い'])
  const lines = wrap('遺跡から戻らない調査隊を捜してほしい、と宿の主人は言った。', 26, size, true)
  assert.equal(lines.length, 2)
  assert.ok(Math.min(...lines.map(size)) > 9, lines.join('/'))
})

test('ダイスは出目の面が真上を向いて止まる', async () => {
  const { faceUp } = await import('./art.mjs')
  for (let n = 1; n <= 6; n++) assert.deepEqual(faceUp(n, n).map(x => Math.round(x) + 0), [0, 1, 0])
})
