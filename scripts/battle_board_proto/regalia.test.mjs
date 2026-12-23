import test from 'node:test'
import assert from 'node:assert/strict'
import { guideLayout, inscription } from './regalia.mjs'

test('進行の石と見出しを一組で中央に置き、長いラウンドも幅に収める', () => {
  for (const count of [1, 2, 6, 12, 24, 48]) {
    const { title, stones, pitch } = guideLayout(count)
    assert.equal(stones.length, count)
    assert.equal(title - 80 + stones.at(-1), 1200)
    assert.ok(title >= 310 && stones.at(-1) <= 970)
    assert.ok(pitch > 0 && stones[0] - title >= 90)
  }
})

test('左右とも技名の端が速度と威力の金具に乗らず、仕掛け手の印は中央', () => {
  for (const d of [1,-1]) for (const bounce of [0,.5,1]) {
    const { slot, center, width, stone } = inscription(400,d,bounce)
    assert.equal(center,400-d*38*bounce)
    assert.ok((center-slot)*d >= width/2+23)
    assert.ok((stone-center)*d >= width/2+53)
  }
})
