import { readFileSync } from 'node:fs'

const path = new URL('../../.claude/worktrees/battle-multi-dice/tests/fixtures/multi_dice/samples.json', import.meta.url)
const records = JSON.parse(readFileSync(path,'utf8'))
export const cases = ['barrier_absorb','triple_free','clash_longest','defeat_midway','clash_basic'].map(id => {
  const {steps} = records.find(row => row.id === id)
  return {id,exchange:steps[0].exchange}
})
