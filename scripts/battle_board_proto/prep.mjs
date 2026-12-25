import { formation } from './formation.mjs'

export const lineup = people => Object.fromEntries(['ally','enemy'].map(side =>
  [side,people.filter(p => p.side === side).map(p => p.id)]))

export const movable = (viewer,id) => viewer === 'gm' || viewer === id

export function exchange(order,a,b,viewer = 'gm') {
  const ids = Object.values(order).find(row => row.includes(a) && row.includes(b))
  if (!ids || a === b || ![a,b].some(id => movable(viewer,id))) return false
  const i = ids.indexOf(a), j = ids.indexOf(b)
  ids[i] = b
  ids[j] = a
  return true
}

export function arrange(order,people) {
  for (const p of people) {
    p.seat = order[p.side].indexOf(p.id)
    p.boss = p.id === order.enemy[0]
    p.prepared = true
  }
}

export function preparation(people,likeness,begin) {
  const initial = lineup(people)
  let order = lineup(people), selected, note, viewer = 'gm', exploring = false, started = false
  const positions = new Map()
  const dialog = document.createElement('dialog')
  dialog.id = 'prep'
  dialog.setAttribute('aria-label','戦闘準備と探索')
  dialog.innerHTML = `<div class="prep-top"><strong></strong><span>遺跡の見張り台</span>
    <label>操作者 <select id="viewer"><option value="gm">GM</option></select></label>
    <button id="roam">探索へ</button></div>
    <div class="ground"></div>
    <div class="prep-bar"><span role="status"></span><button id="resetSeats">整列</button>
    <button id="crown">♛ ボスに指定</button><button class="gold" id="enter">戦闘開始</button></div>`
  document.getElementById('board').append(dialog)
  const get = s => dialog.querySelector(s)
  const ground = get('.ground'), status = get('[role=status]')
  const trade = (a,b) => {
    const done = exchange(order,a.id,b.id,viewer)
    note = done ? a.name+' ⇄ '+b.name+'　入れ替え完了' : '同じ陣営の相手を選択'
    if (done) selected = null
    draw()
  }
  const view = get('#viewer')
  people.forEach((p,i) => { if (p.side === 'ally') view.add(new Option(p.name,i)) })
  view.onchange = () => {
    viewer = view.value === 'gm' ? 'gm' : people[view.value].id
    selected = note = null
    draw()
  }
  const buttons = people.map(p => {
    const b = document.createElement('button')
    b.className = 'piece '+p.side
    b.append(likeness(p),document.createElement('span'))
    ground.append(b)
    b.onclick = () => {
      if (exploring) return
      if (selected && selected !== p) return trade(selected,p)
      note = movable(viewer,p.id) ? null : '自分の駒を選択'
      selected = selected || note ? null : p
      draw()
    }
    b.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary || !movable(viewer,p.id)) return
      const x = e.clientX, y = e.clientY
      const origin = [b.offsetLeft,b.offsetTop]
      let moving = false
      b.setPointerCapture(e.pointerId)
      b.onpointermove = ev => {
        const dx = ev.clientX-x, dy = ev.clientY-y
        if (!moving && Math.hypot(dx,dy)<6) return
        moving = true
        b.classList.add('held')
        b.style.transform = 'translate('+dx+'px,'+dy+'px)'
      }
      b.onpointercancel = b.onpointerup = ev => {
        b.onpointermove = b.onpointerup = b.onpointercancel = null
        b.classList.remove('held')
        b.style.transform = ''
        if (!moving || ev.type === 'pointercancel') return
        b.addEventListener('click', ev => ev.stopImmediatePropagation(),{capture:true,once:true})
        if (exploring) {
          positions.set(p.id,[(origin[0]+ev.clientX-x)/ground.clientWidth,(origin[1]+ev.clientY-y)/ground.clientHeight])
        } else {
          b.style.pointerEvents = 'none'
          const target = document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.piece')
          b.style.pointerEvents = ''
          const other = people[buttons.indexOf(target)]
          if (other) return trade(p,other)
        }
        selected = null
        draw()
      }
    }
    return b
  })
  function draw() {
    if (!dialog.open) return
    const width = ground.clientWidth, height = ground.clientHeight
    const {places,unit} = formation({allies:4,enemies:3,width,height,boss:true})
    people.forEach((p,i) => {
      const b = buttons[i], seat = (exploring ? initial : order)[p.side].indexOf(p.id)
      const spot = places.find(s => s.side === p.side && s.index === seat)
      const big = !exploring && order.enemy[0] === p.id
      const h = exploring ? 110 : spot.portrait
      const point = exploring && positions.get(p.id)
      const x = point ? point[0]*width : spot.x+spot.w/2
      const y = point ? point[1]*height : spot.y+unit.slot+spot.portrait
      b.style.left = Math.max(76,Math.min(width-76,x))+'px'
      b.style.top = Math.max(h+4,Math.min(height-38,y))+'px'
      b.style.height = h+'px'
      b.classList.toggle('large',big)
      b.classList.toggle('fixed',!movable(viewer,p.id))
      b.classList.toggle('own',viewer === p.id)
      b.setAttribute('aria-pressed',String(selected === p))
      b.lastChild.textContent = (big ? '♛ ' : '')+p.name
    })
    get('strong').textContent = exploring ? '探索' : '戦闘準備'
    status.textContent = exploring ? '立ち絵をドラッグして移動' : note || (selected ?
      selected.name+'　同じ陣営の相手を選択' : viewer === 'gm' ? 'ドラッグまたは2人を選んで入れ替え' :
        '自分の駒を味方へドラッグ、または順に選んで入れ替え')
    get('#crown').disabled = !selected || selected.side !== 'enemy' || selected.id === order.enemy[0]
    for (const id of ['#crown','#roam','#resetSeats']) get(id).hidden = exploring || viewer !== 'gm'
    view.parentElement.hidden = exploring
    get('#enter').hidden = viewer !== 'gm'
    get('#enter').textContent = !exploring ? '戦闘開始' : started ? '戦闘へ戻る' : '準備へ戻る'
  }
  get('#crown').onclick = () => { trade(selected,people.find(p => p.id === order.enemy[0])) }
  get('#resetSeats').onclick = () => { order = lineup(people); selected = note = null; draw() }
  const roam = () => {
    selected = note = null
    exploring = true
    if (!dialog.open) dialog.showModal()
    draw()
  }
  get('#roam').onclick = document.getElementById('explore').onclick = roam
  get('#enter').onclick = () => {
    if (exploring && !started) { exploring = false; draw(); return }
    dialog.close()
    if (!started) { started = true; begin() }
  }
  dialog.oncancel = e => { e.preventDefault(); if (exploring) get('#enter').click() }
  const observer = new ResizeObserver(draw)
  observer.observe(ground)
  dialog.showModal()
  draw()
  return {
    apply(next) { arrange(order,next) },
    destroy() { observer.disconnect(); dialog.remove(); document.getElementById('explore').onclick = null }
  }
}
