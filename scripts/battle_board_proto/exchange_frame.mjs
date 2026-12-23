export function frameAt(t,f) {
  const b = t.beats.findLast(b=>b.start<=f)
  const age = f-b.start
  const rolling = (b.type === 'clash' || !b.clash) && age < b.hit-23-(b.load ?? 0)
  const faces = b.clash ? [...b.clash.rolls[0]] : t.exchange.attacker.dice.map(()=>null)
  if (b.type !== 'clash') {
    for (const beat of t.beats) {
      if (beat.blow && f >= beat.start+beat.hit-23-(beat.load ?? 0)) faces[beat.blow.die-1] = beat.blow.roll
    }
  }
  const power = b.type === 'clash' ? (rolling ? null : b.clash.power[0]) :
    b.blow && age >= b.hit-15-(b.load ?? 0) ? b.blow.power : b.previous
  return {...b,age,rolling,faces,power}
}
