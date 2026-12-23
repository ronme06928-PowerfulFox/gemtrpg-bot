import test from 'node:test'
import assert from 'node:assert/strict'
import { distantView } from './distance.mjs'

test('遠景は全景からゆっくり寄り、左右の端や最前列でも盤面を覆う', () => {
  for (const z of [1,1.2,2.3,4,6]) {
    for (const offset of [-3000,0,3000]) {
      const { x,y,scale } = distantView(1220,674,offset,-offset,z)
      assert.ok(x<=0 && y<=0 && x+1220*scale>=1220 && y+674*scale>=674)
      assert.ok(scale <= 1.36)
      if (z >= 1.2) assert.ok(scale < z)
    }
  }
})
