import test from 'node:test'
import assert from 'node:assert/strict'
import { frameMeter, sectionFor } from './fps.mjs'

test('間隔からFPS・遅いフレーム・区間別の値を集計する', () => {
  const meter = frameMeter()
  assert.equal(meter.summary().length, 0)
  for (const n of [0, 10, 20, 60]) meter.sample(n,'追跡')
  meter.sample(80, '命中')
  assert.deepEqual(meter.summary()[0], {name:'全体', fps:50, median:10, p95:40, max:40, slow:1, count:4})
  assert.equal(meter.summary()[1].count, 3)
  assert.equal(meter.summary()[2].fps, 50)
})
test('停止をまたぐ時間は除外し、遅いフレームは再生時計の上限で切らない', () => {
  const meter = frameMeter()
  meter.sample(10,'接近')
  meter.breakChain()
  meter.sample(1000,'接近')
  meter.sample(1200,'接近')
  assert.equal(meter.summary()[0].max,200)
  assert.equal(meter.summary()[0].fps,5)
})
test('追跡・衝突・交代・復帰の区間を分ける', () => {
  const match = { depart:80, contact:150, back:250 }
  const section = (f, index=0, done=false) => sectionFor({ match, f, index, done })
  assert.equal(section(55),'寄り')
  assert.equal(section(100),'追跡')
  assert.equal(section(160),'対決')
  assert.equal(section(251),'交代')
  assert.equal(section(251,0,true),'復帰')
})
