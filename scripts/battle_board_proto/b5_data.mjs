import records from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}

export const cases = ['barrier_absorb','triple_free','clash_longest','defeat_midway','clash_basic'].map(id => {
  const {steps} = records.find(row => row.id === id)
  return {id,exchange:steps[0].exchange}
})
