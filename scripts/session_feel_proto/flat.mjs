// 「今のアプリ」の見え方。背景の上に立ち絵の枠を置くだけで、結果はログに出る（exploration_view.js）。
import { figure, KIND, TIERS, text, sans, serif } from './art.mjs'
import { wrap } from './core.mjs'
import { key } from './hollow.mjs'
export function flat(c, art, w, h, dpr, s) {
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = 1; c.fillStyle = '#10151f'; c.fillRect(0, 0, w, h)
  if (s.screen === 'end') { text(c, '到達 ' + s.run.floor + 'F', w/2, h/2 - 20, 34, '#fff'); text(c, '遠征を終了しました', w/2, h/2 + 26, 16, '#b9c6d4', { font: sans }); return }
  if (s.screen === 'map') {
    const m = s.map; m.rows.slice(Math.max(0, m.floor - m.first - 1), m.floor - m.first + 4).forEach((r, j) => {
      const f = Math.max(m.first, m.floor - 1) + j, y = 90 + j*105
      if (f === m.floor) { c.fillStyle = '#12414a'; c.fillRect(w*.14, y - 45, w*.72, 90) }
      text(c, f + 'F', w*.2, y, 17, '#b9d2da', { font: serif })
      r.nodes.forEach((n, i) => { const x = w*(.54 + n.x*.17); c.beginPath(); c.roundRect(x - 58, y - 22, 116, 44, 6); c.fillStyle = '#0f1926'; c.fill(); c.strokeStyle = f === m.floor + 1 ? TIERS[m.tier].color : '#4c6072'; c.stroke(); text(c, KIND[n.k], x, y, 13, '#fff', { font: sans }); (m.pins[key(f, i)] ?? []).forEach((id, k) => { c.beginPath(); c.arc(x - 50 + k*20, y - 24, 8, 0, 7); c.fillStyle = s.people.find(p => p.id === id).color; c.fill() }) })
    }); return
  }
  if (s.event) { text(c, s.title?.name ?? '', w/2, h*.3, 28, '#fff'); if (s.tell) wrap(s.tell, w*.7, q => c.measureText(q).width, true).forEach((line, i) => text(c, line, w/2, h*.42 + i*28, 16, '#dfe9ee', { font: sans })); return }
  const k = Math.min(w/art.cave.width, h/art.cave.height), bw = art.cave.width*k, bh = art.cave.height*k
  c.drawImage(art.cave, (w - bw)/2, (h - bh)/2, bw, bh)
  const list = [...s.people, ...s.foes], size = Math.min(150, w/list.length - 26)
  list.forEach((a, i) => { const img = figure(art, a.look), x = w*(i + .5)/list.length, y = h*.6, iw = size*img.width/img.height
    c.drawImage(img, x - iw/2, y - size/2, iw, size); c.font = '700 14px ' + sans; const q = c.measureText(a.name).width + 16
    c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(x - q/2, y + size/2 + 4, q, 24); text(c, a.name, x, y + size/2 + 17, 14, '#fff', { font: sans }) })
  if (s.roll || s.ask || s.speech) text(c, '（舞台に変化なし。結果は右のログ）', w/2, 34, 15, '#cfdbe6', { font: sans, stroke: 4 })
}
