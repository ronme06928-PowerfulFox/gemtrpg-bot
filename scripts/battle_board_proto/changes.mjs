import { smooth } from './scene.mjs'

// 演出用の時計だけを読む。戦闘処理は再生し直さない。
export function changeSequence(t, people, events) {
  // この編成の召喚と増援は同じラウンド更新で発生する。
  const boundary = t.reform + 68
  const timing = { down:t.reform-76, phase:boundary, reinforce:boundary+54,
    summon:boundary+54, reserve:boundary+108, vanish:boundary }
  return events.map(event => {
    const index = people.findIndex(p => p.id === event.id)
    if (event.kind === 'down' && index >= 0) {
      let hp = people[index].hp
      for (const m of t.matches) {
        if (!m.damage || m.winner == null || m.pair[1-m.winner] !== index) continue
        hp -= m.damage
        if (hp <= 0) return { ...event, at:m.hit, index }
      }
    }
    return { ...event, at:timing[event.kind], index }
  })
}

export const changeAt = (event, f) => smooth((f-event.at)/36)

export function fieldChanges(t, people, board) {
  const { events, next, likeness, plan, units } = board
  const sequence = changeSequence(t,people,events)
  const start = events.some(e => e.kind === 'down') ? t.reform-80 : t.reform
  t.end = Math.max(...sequence.map(e => e.at)) + 66
  const layer = document.createElement('div')
  layer.className = 'field-changes'
  const rows = sequence.map(e => {
    const old = units[e.index]?.querySelector('.portrait')
    const person = next.find(p => p.id === e.id)
    const spot = old ? plan.spots[e.index] : plan.places.find(s => s.side === person.side && s.index === person.seat)
    const mark = document.createElement('div')
    mark.className = 'change-mark ' + e.kind
    mark.style.left = (spot.x+spot.w/2)+'px'
    mark.style.top = (spot.y+plan.slot+spot.portrait)+'px'
    mark.style.setProperty('--figure',spot.portrait+'px')
    if (e.kind === 'down') return {e,old}
    mark.innerHTML = '<i></i><b></b>'
    for (let i=0; i<12; i++) {
      const shard = document.createElement('em')
      const angle = i*Math.PI/6
      shard.style.left = Math.cos(angle)*spot.portrait*.49+'px'
      shard.style.top = Math.sin(angle)*spot.portrait*.12+'px'
      shard.style.setProperty('--rise',(-spot.portrait*(.5+(i*7%12)/14))+'px')
      mark.append(shard)
    }
    mark.querySelector('b').textContent = person?.name ?? people[e.index].name
    const image = old ? null : likeness(person)
    if (image) mark.append(image)
    layer.append(mark)
    return {e,mark,old,image}
  })
  document.getElementById('board').append(layer)
  return {
    start,
    draw(f) {
      for (const {e,mark,old,image} of rows) {
        const k = changeAt(e,f)
        if (!mark) {
          if (f >= e.at) old.style.opacity = 1-k
          continue
        }
        mark.hidden = f < e.at
        if (mark.hidden) continue
        if (image) {
          image.style.opacity = k
          const dx = e.kind === 'reinforce' ? 135 : e.kind === 'reserve' ? -110 : 0
          image.style.transform = 'translate('+dx*(1-k)+'px,'+(e.kind==='summon'?30*(1-k):0)+'px)'
        } else if (e.kind === 'phase') {
          old.classList.toggle('awakened',k>.45)
          old.style.filter = k < 1 ? 'brightness('+(1+Math.sin(k*Math.PI)*1.8)+')' : ''
        } else {
          old.style.opacity = 1-k
          old.style.filter = 'grayscale('+k+')'
        }
        mark.style.setProperty('--progress',k)
        mark.querySelector('b').style.opacity = e.kind === 'vanish' ? 1-k : k
      }
    },
    close() {
      for (const {old} of rows) if (old) {
        old.classList.remove('awakened')
        old.style.filter = ''
      }
      layer.remove()
    }
  }
}
