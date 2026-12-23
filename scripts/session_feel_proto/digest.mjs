// 1ラウンドの締め。文字の表の前に、誰が誰に何をしてHPがどう動いたかを一目で見せる。
import { highlights, LEVELS, weigh } from './tempo.mjs'

const el = (tag, name = '', text = '') => Object.assign(document.createElement(tag), { className: name, textContent: text })

export function digest({ people, steps, changes, likeness, title, last, next, detail }) {
  const by = id => people.find(p => p.id === id), films = steps.map(s => s.film).filter(Boolean)
  const levels = weigh(films.map(f => {
    const pair = f.pair.map(id => people.findIndex(p => p.id === id))
    return { pair, powers: f.powers, damage: f.damage, kind: f.kind, winner: f.winner ? f.pair.indexOf(f.winner) : null }
  }), people)
  const box = el('dialog', 'digest'), head = el('header'), flow = el('ol', 'flow'), bars = el('div', 'bars'), foot = el('footer')
  box.setAttribute('aria-label', title)
  head.append(el('h2', '', title))
  const shown = highlights(levels, films.map(f => f.damage))
  shown.forEach((at, i) => {
    // 味方は左、敵は右に固定する。
    const f = films[at], order = by(f.pair[0]).side === 'ally' ? [0, 1] : [1, 0], level = levels[at]
    const [a, b] = order.map(k => by(f.pair[k])), powers = order.map(k => f.powers[k]), item = el('li', level), hit = f.winner && f.damage > 0, loser = hit && f.pair.find(id => id !== f.winner)
    item.style.setProperty('--i', i)
    const side = (p, k) => { const cell = el('div', 'who ' + p.side + (p.id === loser ? ' hurt' : '')); cell.append(likeness(p, true), el('span', 'name', p.name), el('b', '', powers[k] ?? '—')); cell.title = p.name; return cell }
    const result = el('div', 'result')
    result.append(el('small', '', LEVELS[level].label || (f.kind === 'guard' ? '防御' : f.kind === 'evade' ? '回避' : f.kind === 'solo' ? '一方攻撃' : '')), el('strong', '', hit ? '−' + f.damage : '0'))
    item.append(side(a, 0), result, side(b, 1))
    item.setAttribute('aria-label', a.name + ' ' + (powers[0] ?? '') + ' 対 ' + b.name + ' ' + (powers[1] ?? '') + (hit ? '、' + by(loser).name + ' に ' + f.damage + ' ダメージ' : '、ダメージなし'))
    flow.append(item)
  })
  if (films.length > shown.length) flow.append(el('li', 'rest', 'ほか ' + (films.length - shown.length) + ' 件'))
  const rows = changes.map(q => ({ ...q, p: people.find(x => x.name === q.name) })).filter(q => q.p && q.before[0] > 0), moved = rows.filter(q => q.before[0] !== q.after[0])
  moved.sort((a, b) => (a.p.side === 'enemy') - (b.p.side === 'enemy')).forEach(({ name, before, after, p }) => {
    const row = el('div', 'bar ' + p.side + (after[0] <= 0 ? ' down' : '')), gauge = el('i')
    gauge.style.setProperty('--from', before[0]/p.max); gauge.style.setProperty('--to', Math.max(0, after[0])/p.max)
    row.append(el('span', '', name), gauge, el('b', '', after[0] <= 0 ? '戦闘不能' : before[0] + ' → ' + after[0]))
    bars.append(row)
  })
  if (moved.length < rows.length) bars.append(el('p', '', 'HPの変化なし：' + (rows.length - moved.length) + ' 人'))
  const more = el('button', '', '詳細な記録'), go = el('button', 'gold', last ? '戦闘の結果へ' : '次のラウンドへ')
  const close = then => { box.close(); box.remove(); then() }
  more.onclick = () => close(detail); go.onclick = () => close(last ? detail : next)
  box.oncancel = e => e.preventDefault()
  foot.append(more, go); box.append(head, flow, bars, foot); document.body.append(box)
  box.showModal(); go.focus()
}
