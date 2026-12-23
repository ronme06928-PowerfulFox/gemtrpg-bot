import { room, logLine } from './room.js'
import { people, owner, friendly, accepts, editor, skills, findSkills, scopeName, predict, forecasts, statusList, allies, traits, setParty } from './declaration.mjs'
import { art } from './card_art.mjs'

const $ = id => document.getElementById(id)
const state = editor()
const pins = new Set(), recent = []
const images = BOARD_IMAGES
const icons = { 出血: 5, 蓄力: 6, 亀裂: 7, 破裂: 8, 荊棘: 9, 凝魔: 10, '凝魔・血漿': 10, 恐怖: 11 }
const crops = [[127,40,574,682], [123,16,598,729], [126,40,519,680], [195,49,432,675]]
const slot = id => document.querySelector('[data-slot="' + id + '"]')
const slotLabel = id => id === 'X' ? '対象専用' : '速度 ' + id
const describe = id => owner(id).name + '　' + slotLabel(id)
let list = skills(+$('count').value), page = 0, drag = null

function gauge(label, n, max, color) {
  return '<div class="gauge ' + label.toLowerCase() + '">' + label + '<i style="--color:' +
    color + ';--fill:' + (100*n/max) + '%"></i><span>' + n + '/' + max + '</span></div>'
}

const forecast = () => $('layout').value === 'D'
function badges(p) {
  const { visible, extra } = statusList(p.states,forecast() ? 5 : 4)
  return visible.map(([name,n]) => '<span aria-label="' + name + ' ' + n + '"><img src="' +
    images[icons[name]] + '" alt="' + name + '">' + (name === '凝魔・血漿' ? '<em>血</em>' : '') +
    n + '</span>').join('') + (extra ? '＋' + extra : '')
}

function lowerArea(mode) {
  $('inspect').hidden = !mode
  $('tray').hidden = !!mode
  document.body.classList.toggle('reading',!!mode)
  $('book').hidden = mode !== 'book'
  $('views').hidden = $('profile').hidden = mode !== 'person'
  leaf()
  resources()
}

function inspect(person) {
  lowerArea(person ? 'person' : null)
  if (!person) return
  const info = traits[people.indexOf(person) % traits.length]
  const select = view => {
    for (const b of $('views').children) b.setAttribute('aria-pressed',b.dataset.view === view)
    $('effects').hidden = view === 'overview'
    $('profile').classList.toggle('show-effects',view !== 'overview')
    if (view === 'overview') return
    $('effects').innerHTML = info[view].map(([name,when,effect]) =>
      '<article><b>' + name + '</b><small>' + when + '</small><p>' + effect + '</p></article>').join('')
    $('effects').scrollTop = 0
  }
  $('views').onclick = e => {
    if (e.target.dataset.view) select(e.target.dataset.view)
  }
  select('overview')
  const profile = $('profile')
  const unit = document.querySelectorAll('.unit')[people.indexOf(person)]
  profile.style.setProperty('--accent',getComputedStyle(unit).getPropertyValue('--team'))
  profile.innerHTML = '<div class="likeness"></div><div><small>' +
    (friendly(person.slots[0]) ? '味方' : '敵陣') + '　／　人物詳細</small><h2>' + person.name +
    '</h2>HP ' + person.hp + ' / ' + person.max + '　MP ' + person.mp + ' / 40　FP ' + person.fp +
    '</div><div><h3>状態</h3>' + person.states.map(([name,n]) =>
      '<div class="condition"><img alt="" src="' + images[icons[name]] + '">' + name + '<b>' + n + '</b></div>').join('') +
    '</div><div><h3>宣言済みの行動</h3>' + person.slots.map(id => {
      const a = forecasts[id] ?? state.saved.get(id)
      return '<p>' + slotLabel(id) + '　' + (a ? a.skill.name + '　→　' +
        (a.target ? describe(a.target) : '敵全体') : id === 'X' ? '行動なし' : '未宣言') + '</p>'
    }).join('') + '</div>'
  const image = unit.querySelector('.portrait').firstChild
  const copy = image.cloneNode(true)
  if (image instanceof HTMLCanvasElement) copy.getContext('2d').drawImage(image,0,0)
  profile.querySelector('.likeness').append(copy)
}
$('back').onclick = () => inspect(null)

function cost(s) {
  return [s.cost && 'MP ' + s.cost, s.fp && 'FP ' + s.fp].filter(Boolean).join('　') || '消費なし'
}
let preview = null
function readSkill(skill,id) {
  lowerArea('book')
  $('book').innerHTML = '<div><small>' + (id ? describe(id) : skill.id) +
    '</small><h2>' + skill.name + '</h2>' + tags(skill) + '<br><b>威力 ' + skill.min + ' – ' + skill.max +
    '</b><p>' + cost(skill) + '</p>' + (id ? '対象　' + describe(forecasts[id].target) : scopeName[skill.scope]) +
    '</div><div id="prose" tabindex="0" aria-label="技の全文">' + skill.sections.map(([label,text]) =>
      '<h3>' + label + '</h3><p>' + text + '</p>').join('') + '</div>'
  $('prose').focus({preventScroll:true})
}
function leaf(skill,id) {
  const panel = $('leaf')
  panel.hidden = !skill || !!drag || !id || !$('resolution').hidden
  preview = skill && !drag ? { skill,id } : null
  if (panel.hidden) return
  const note = id ? '対象　' + describe(forecasts[id].target) : state.shortage(skill) || scopeName[skill.scope]
  panel.innerHTML = '<div><small>' + (id ? describe(id) : '手札　' + skill.id) +
    '</small><h2>' + skill.name + '</h2>' + tags(skill) + '<br><b>威力 ' + skill.min + ' – ' + skill.max +
    '　<span>' + cost(skill) + '</span></b></div><div><strong>' + note + '</strong><p>' + skill.sections[0][1] +
    '</p><small class="read-tip">R で全文を読む</small></div>'
}

function resources(preview) {
  document.querySelectorAll('.unit .mp').forEach((row,i) => {
    const p = people[i]
    const before = p.mp
    const after = forecast() ? state.estimate(p,'mp',preview).after : before
    const fp = forecast() ? state.estimate(p,'fp',preview).after : p.fp
    const counter = row.closest('.stats').querySelector('small')
    counter.textContent = 'FP ' + (fp < 0 ? '不足 ' + -fp : fp === p.fp ? p.fp : p.fp + '→' + fp)
    counter.classList.toggle('low',fp < 0)
    const line = row.querySelector('i')
    line.style.setProperty('--fill',100*Math.max(0,after)/40 + '%')
    line.style.setProperty('--before',100*before/40 + '%')
    row.classList.toggle('spending',before !== after)
    row.classList.toggle('short',after < 0)
    row.querySelector('span').textContent = after < 0 ? '不足 ' + -after :
      before === after ? before + '/40' : before + '→' + after
    const description = row.closest('.unit').querySelector('.more').textContent
    row.closest('.stats').setAttribute('aria-label',p.name + ' HP ' + p.hp + '/' + p.max +
      ' MP ' + row.textContent.slice(2) + ' ' + counter.textContent + '　' + description)
  })
}

function board() {
  $('units').replaceChildren()
  $('board').dataset.size = people.length / 2
  $('board').style.setProperty('--ruin', 'url(' + images[0] + ')')
  people.forEach((p,i) => {
    const unit = document.createElement('div')
    unit.className = 'unit' + (i%2 ? ' enemy' : '') + (i>1 ? ' rear' : '')
    const rank = Math.floor(i/2)
    const offset = (rank + .5) * 49 / (people.length/2)
    unit.style.setProperty('--position',(i%2 ? 51 + offset : 49 - offset) + '%')
    unit.style.setProperty('--column',i%2 ? 3 + rank%2 : 2 - rank%2)
    unit.style.setProperty('--row',rank < 2 ? 2 : 1)
    const speed = p.slots.map(id => '<button class="slot" data-slot="' + id + '" aria-label="' +
      describe(id) + '">' + (id === 'X' ? '◎' : id) + '</button>').join('')
    const details = p.states.map(([name,n]) => name + ' ' + n).join('　')
    unit.innerHTML = '<div class="slots">' + speed + '</div><div class="portrait"></div>' +
      '<button class="stats"><div class="name">' + p.name +
      '<small>FP ' + p.fp + '</small></div>' + gauge('HP',p.hp,p.max,'#69e9bd') +
      gauge('MP',p.mp,40,'#6caeff') + '<div class="states">' + badges(p) + '</div></button>' +
      '<div class="more" hidden>' + details + '</div>'
    $('units').append(unit)
    const stats = unit.querySelector('.stats'), more = unit.querySelector('.more')
    stats.onblur = () => { more.hidden = true }
    stats.onclick = () => {
      if (!forecast()) { more.hidden = !more.hidden; return }
      inspect(p)
    }
    p.slots.forEach(id => {
      const b = slot(id)
      if (forecasts[id]) {
        b.onpointerenter = b.onfocus = () => leaf(forecasts[id].skill,id)
        b.onpointerleave = b.onblur = () => leaf()
      }
      b.onpointerdown = e => begin(e,id)
      b.onclick = e => { if (!e.detail) clickSlot(id) }
    })
  })
  portraits()
}

function portraits() {
  document.querySelectorAll('.portrait').forEach((el,i) => {
    const mode = $('material').selectedIndex === 4 ? i%4 : $('material').selectedIndex
    if (mode === 2) {
      el.innerHTML = '<div class="unknown">' + people[i].name[0] + '</div>'
      return
    }
    const [x,y,w,h] = crops[i%4]
    const canvas = document.createElement('canvas')
    canvas.height = mode === 3 ? 40 : 440
    canvas.width = Math.round(canvas.height * w/h)
    if (mode !== 3) canvas.style.imageRendering = 'auto'
    const c = canvas.getContext('2d')
    if (mode === 1) {
      const g = c.createLinearGradient(0,0,0,440)
      g.addColorStop(0,'#8192a6')
      g.addColorStop(1,'#1f304c')
      c.fillStyle = g
      c.fillRect(0,0,canvas.width,canvas.height)
    }
    const img = new Image()
    img.onload = () => {
      if (!(i%2)) c.setTransform(-1,0,0,1,canvas.width,0)
      c.drawImage(img,x,y,w,h,0,0,canvas.width,canvas.height)
    }
    img.src = images[i%4+1]
    el.replaceChildren(canvas)
  })
}

function skillById(id) { return list[Number(id.slice(2))-1] }
function tags(skill) {
  return [skill.category,skill.range,skill.attribute].filter(Boolean).join(' · ')
}
function summary(skill) {
  return skill.name + '　' + tags(skill) + '　' + scopeName[skill.scope] + '　' + cost(skill) + '　' + state.shortage(skill)
}
function showCards() {
  leaf()
  resources()
  const { target, skill } = state.draft
  const filter = $('filter').value
  const key = $('search').value
  const candidates = findSkills(list, key, state.source, $('match').checked ? target : null)
    .filter(s => !$('category').value || s.category === $('category').value)
    .filter(s => filter === 'pin' ? pins.has(s.id) : !filter || s.scope === filter)
  function priority(s) {
    const score = target && accepts(state.source,target,s) ? 100 : 0
    const rank = recent.indexOf(s.id)
    return score + (pins.has(s.id) ? 20 : 0) + (rank < 0 ? 0 : 8-rank)
  }
  candidates.sort((a,b) => priority(b)-priority(a))
  const open = $('tray').classList.contains('open')
  const cols = Math.min(7,Math.max(3,Math.floor(($('tray').clientWidth-90)/195)))
  const size = cols * (open ? 2 : 1)
  const total = Math.max(1,Math.ceil(candidates.length/size))
  page = Math.max(0,Math.min(page,total-1))
  const rows = candidates.slice(page*size,(page+1)*size)
  $('cards').style.gridTemplateColumns = 'repeat(' + cols + ',minmax(0,1fr))'
  $('cards').innerHTML = rows.map(s => {
    const body = s.sections.map(([title,text]) => '<b>' + title + '</b>' + text).join('')
    return '<div data-category="' + s.category + '" class="tile' + (s.id === skill?.id ? ' pick' : '') + '">' +
      '<button data-skill="' + s.id + '" class="card" aria-label="' + summary(s) +
      '" aria-disabled="' + !!state.shortage(s) + '"><span class="types"><em>' + s.category +
      '</em>' + [s.range,s.attribute].filter(Boolean).join(' · ') + '</span>' + art(s.art) + '<b>' + s.name +
      '</b><strong>' + s.min + ' – ' + s.max + '</strong><small>' + scopeName[s.scope] +
      '<i>' + cost(s) + '</i></small></button><div class="script" tabindex="0" data-text="' + s.id +
      '" aria-label="' + s.name + 'の説明">' + body + '</div><i class="rail" hidden></i><button class="pin" title="お気に入り" aria-pressed="' +
      pins.has(s.id) + '" data-pin="' + s.id + '">' + (pins.has(s.id) ? '★' : '☆') + '</button></div>'
  }).join('') || '該当する技がありません'
  for (const text of $('cards').querySelectorAll('.script')) {
    const rail = text.nextElementSibling
    if (text.scrollHeight <= text.clientHeight) continue
    rail.hidden = false
    const update = () => {
      rail.style.setProperty('--top',100*text.scrollTop/text.scrollHeight + '%')
      rail.style.setProperty('--length',100*text.clientHeight/text.scrollHeight + '%')
    }
    text.onscroll = update
    update()
  }
  $('prev').disabled = !page
  $('next').disabled = page === total-1
  $('detail').textContent = skill ? summary(skill) : ''
  $('page').textContent = (page+1) + ' / ' + total + '　　' + candidates.length + ' 技　　技名で選択・本文はスクロール　　使用可能　MP ' + state.available() + '　FP ' + state.available(owner(state.source),'fp')
}

function render(message) {
  const { source, saved, draft } = state
  const { target, skill } = draft
  const confirmed = saved.get(source) === draft
  $('commit').hidden = confirmed || !state.ready()
  $('commit').textContent = saved.has(source) ? '変更を確定' : '宣言を確定'
  $('undo').hidden = !saved.has(source)
  $('clear').hidden = confirmed || (!target && !skill && !saved.has(source))
  $('progress').textContent = saved.size + ' / ' + allies.length
  const next = state.nextSlot()
  $('advance').hidden = !confirmed || !next
  $('advance').textContent = '次の速度 ' + (next ?? '') + ' ›'
  const action = [describe(source),skill?.name,target ? describe(target) : ''].filter(Boolean).join(' → ')
  $('hint').textContent = message || (confirmed ? '確定　' + action :
    target || skill ? action : '青い速度からドラッグ　／　敵の速度で技を確認　／　足元で人物詳細')
  document.querySelectorAll('.unit').forEach((unit,i) => unit.classList.toggle('chosen',people[i] === owner(source)))
  for (const b of document.querySelectorAll('.slot')) {
    const id = b.dataset.slot
    const eligible = skill && accepts(source,id,skill)
    b.classList.toggle('active',source === id)
    b.classList.toggle('done',saved.has(id))
    b.classList.toggle('aimed',target === id || (skill?.scope === 'all' && !friendly(id)))
    b.classList.toggle('valid',!!eligible && !target && skill.scope !== 'all')
    b.classList.toggle('invalid',!!skill && !friendly(id) && !eligible)
    const action = saved.get(id)
    b.title = forecasts[id] ? '' : describe(id) + (action ? '　' + action.skill.name + ' → ' +
      (action.target ? describe(action.target) : '敵全体') : '')
  }
  showCards()
  arrows()
}

function arrows() {
  const compact = $('board').clientWidth < ({3:930,4:1240}[$('party').value] ?? 0)
  $('board').classList.toggle('compact',compact)
  const preview = drag?.moving && drag.over && drag.over !== drag.id
  const source = drag?.moving ? drag.id : state.source
  const matches = predict(state, source, preview ? drag.over : null)
  const target = drag?.moving ? drag.over : state.draft.target
  const reason = matches.get(source)
  const opposed = target && !friendly(target) && (!state.draft.skill || state.draft.skill.scope === 'enemy' || drag?.moving)
  $('hint').classList.toggle('match', !!reason && !!opposed)
  if (opposed) {
    const label = reason ? 'マッチ（' + reason + '）' : '一方攻撃'
    const confirmed = !drag?.moving && state.saved.get(source) === state.draft
    const prefix = drag?.moving || !state.draft.skill ? '単体なら' : (confirmed ? '確定　' : '') + state.draft.skill.name
    $('hint').textContent = prefix + '　' + label + '　' + describe(source) + (reason ? ' ↔ ' : ' → ') + describe(target)
  }
  const rect = $('board').getBoundingClientRect()
  const point = id => {
    const r = slot(id).getBoundingClientRect()
    return [r.x + r.width/2 - rect.x,r.y + r.height/2 - rect.y]
  }
  const radius = slot('8').offsetWidth/2 + 5
  const paths = []
  function draw(source, target, saved) {
    const [x,y] = point(source)
    const [u,v] = typeof target === 'string' ? point(target) : target
    if (Math.hypot(u-x,v-y) < radius*2) return
    const match = matches.has(source) && typeof target === 'string'
    const color = match ? '#ffe346' : '#7de8f9'
    const dir = Math.sign(u-x) || 1
    const rise = compact && Math.abs(y-v) < radius && y > rect.height/2
    const sign = rise ? -1 : 1
    const sx = x + dir*radius*.72, sy = y + sign*radius*.83
    // 同じ速度を複数で狙う場合も、マッチの矢じりと一方攻撃の矢じりを分ける。
    const ex = u - dir*radius*(match ? .12 : .85)
    const ey = v + (typeof target === 'string' ? sign*radius*(match ? 1.2 : .84) : 0)
    const h = rise ? y-55 : Math.min(rect.height-20,Math.max(y,v) + 44 + (Number(source)%8)*5)
    const cx = (sx+ex)/2
    const angle = Math.atan2(ey-h,ex-cx)*180/Math.PI
    const d = 'M'+sx+' '+sy+'Q'+cx+' '+h+' '+ex+' '+ey
    const head = (x,y,deg) => '<path transform="translate('+x+' '+y+') rotate('+deg+')" d="M2 0L-18 -7 -13 0 -18 7Z" fill="'+color+'"/>'
    const kind = (saved ? 'saved' : 'draft') + (match ? ' matched' : '')
    paths.push('<path d="'+d+'" stroke="#071323ab" stroke-width="7" fill="none"/>' +
      '<path class="'+kind+'" d="'+d+'" stroke="'+color+'" stroke-width="'+(match ? 4 : 3)+'" fill="none"/>' +
      head(ex,ey,angle) + (match ? head(sx,sy,Math.atan2(sy-h,sx-cx)*180/Math.PI) : ''))
  }
  function action(id, draft, fixed) {
    if (draft.skill?.scope === 'all') {
      for (const p of people) if (!friendly(p.slots[0])) draw(id,p.slots[0],fixed)
    } else if (draft.target) draw(id,draft.target,fixed)
  }
  for (const [id,value] of state.saved) {
    if (id !== source || (!drag?.moving && state.draft === value)) action(id,value,true)
  }
  if (drag?.moving) draw(drag.id,drag.over || [drag.x-rect.x,drag.y-rect.y],false)
  else if (state.draft !== state.saved.get(state.source)) action(state.source,state.draft,false)
  // 通過する矢印で他の速度や確定印を隠さない。
  const holes = [...document.querySelectorAll('.slot')].map(b => {
    const [x,y] = point(b.dataset.slot)
    return '<circle cx="'+x+'" cy="'+y+'" r="'+(radius-1)+'" fill="black"/>'
  })
  for (const stats of document.querySelectorAll('.stats')) {
    const box = stats.getBoundingClientRect()
    holes.push('<rect x="' + (box.left-rect.left) + '" y="' + (box.top-rect.top) +
      '" width="' + box.width + '" height="' + box.height + '" fill="black"/>')
  }
  $('paths').innerHTML = '<mask id="slots"><rect width="100%" height="100%" fill="white"/>' +
    holes.join('') + '</mask><g mask="url(#slots)">' + paths.join('') + '</g>'
}

function begin(e,id) {
  if (e.button !== 0 || !e.isPrimary) return
  leaf()
  drag = { id, pointer: e.pointerId, x:e.clientX, y:e.clientY }
  e.currentTarget.setPointerCapture(e.pointerId)
}
function move(e) {
  if (!drag || e.pointerId !== drag.pointer || !friendly(drag.id)) return
  if (!drag.moving && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) < 6) return
  document.body.classList.add('dragging')
  const over = document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot]')?.dataset.slot
  Object.assign(drag,{ moving:true, x:e.clientX, y:e.clientY, over })
  for (const b of document.querySelectorAll('.slot')) b.classList.toggle('over',b.dataset.slot === over)
  $('hint').textContent = over ? describe(drag.id) + '　→　' + describe(over) : '対象の速度で放す　／　Esc で中止'
  arrows()
}
function aim(target) {
  inspect(null)
  const old = state.draft.skill
  state.aim(target)
  page = 0
  if (state.autoReady()) return confirmAction()
  render(old && !state.draft.skill ? '対象が変わったため技を解除しました' : '')
}
function clickSlot(id) {
  inspect(null)
  if (id === state.source && state.draft.skill?.scope !== 'ally') return
  if (friendly(id) && !(state.draft.skill?.scope === 'ally' && !state.draft.target)) {
    state.select(id)
    page = 0
    render()
  } else aim(id)
}
function cancel() {
  drag = null
  document.body.classList.remove('dragging')
  document.querySelector('.slot.over')?.classList.remove('over')
}
document.addEventListener('pointermove',move)
document.addEventListener('pointercancel',() => { cancel(); render() })
document.addEventListener('pointerup',e => {
  if (!drag || drag.pointer !== e.pointerId) return
  move(e)
  const { id, moving, over } = drag
  cancel()
  if (!moving) return clickSlot(id)
  if (!over || id === over) return render('ドラッグを中止しました')
  if (state.source !== id) state.select(id)
  aim(over)
})
function expand(open) {
  $('tray').classList.toggle('open',open)
  $('expand').textContent = open ? '一覧を閉じる' : '一覧を開く'
  if (open) document.body.classList.remove('folded')
}
$('cards').onclick = e => {
  const pin = e.target.closest('[data-pin]')?.dataset.pin
  if (pin) {
    if (pins.has(pin)) pins.delete(pin)
    else pins.add(pin)
    page = 0
    showCards()
    return
  }
  const id = e.target.closest('[data-skill]')?.dataset.skill
  if (!id) return
  const skill = skillById(id)
  if (state.shortage(skill)) return
  state.pick(skill)
  expand(false)
  if (state.autoReady()) return confirmAction()
  render()
}
// 確定で手札が並び替わっただけでは別の技の消費を見せない。
$('cards').onmousemove = $('cards').onfocusin = e => {
  const card = e.target.closest('.tile')?.querySelector('[data-skill]')
  const skill = card && skillById(card.dataset.skill)
  if (preview?.skill === skill) return
  leaf(skill)
  resources(skill)
  $('detail').textContent = skill ? summary(skill) : state.draft.skill ? summary(state.draft.skill) : ''
}
$('cards').onmouseleave = $('cards').onfocusout = () => {
  if (!preview?.id) leaf()
  resources()
  $('detail').textContent = state.draft.skill ? summary(state.draft.skill) : ''
}
$('advance').onclick = () => {
  inspect(null)
  state.select(state.nextSlot())
  page = 0
  render()
}
function confirmAction() {
  inspect(null)
  const id = state.draft.skill.id
  state.commit()
  logLine(describe(state.source) + '　' + state.draft.skill.name + ' → ' + (state.draft.target ? describe(state.draft.target) : '敵全体'))
  recent.splice(0,recent.length,id,...recent.filter(s => s !== id).slice(0,6))
  render()
}
$('commit').onclick = confirmAction
$('undo').onclick = () => { inspect(null); logLine(describe(state.source) + '　宣言を取消'); state.undo(); render() }
$('clear').onclick = () => { state.select(state.source); render() }
$('party').onchange = () => {
  cancel()
  inspect(null)
  expand(false)
  setParty(+$('party').value)
  const absent = action => action.target && !owner(action.target)
  let removed = 0
  for (const [id,action] of state.saved) {
    if (!owner(id) || absent(action)) {
      state.saved.delete(id)
      removed++
    }
  }
  if (!owner(state.source)) state.select('8')
  else if (absent(state.draft)) state.select(state.source)
  board()
  render(removed ? '編成変更で外れた宣言を解除しました' : '')
}
$('expand').onclick = () => {
  expand(!$('tray').classList.contains('open'))
  page = 0
  showCards()
}
$('fold').onclick = () => {
  expand(false)
  const folded = document.body.classList.toggle('folded')
  $('fold').textContent = folded ? '⌃' : '⌄'
  render()
}
$('prev').onclick = () => { page--; showCards() }
$('next').onclick = () => { page++; showCards() }
for (const id of ['search','match','filter','category']) $(id).oninput = () => { page = 0; showCards() }
$('count').onchange = () => {
  list = skills(+$('count').value)
  const retained = action => !action.skill || skillById(action.skill.id)
  const removed = [...state.saved].filter(([,action]) => !retained(action))
  for (const [id] of removed) state.saved.delete(id)
  if (!retained(state.draft)) state.select(state.source)
  $('search').value = $('category').value = $('filter').value = ''
  page = 0
  render(removed.length ? '所持技から外れた宣言を解除しました' : '')
}
$('layout').onchange = () => {
  $('board').dataset.layout = $('layout').value
  inspect(null)
  document.querySelectorAll('.states').forEach((row,i) => { row.innerHTML = badges(people[i]) })
  render()
}
$('material').onchange = () => { inspect(null); portraits() }
document.onkeydown = e => {
  if (!$('resolution').hidden) {
    if (e.key === 'Escape') $('phaseSwitch').click()
    return
  }
  if (preview && e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.altKey && !e.metaKey &&
      !e.target.matches('input,textarea')) {
    e.preventDefault()
    return readSkill(preview.skill,preview.id)
  }
  if (e.key !== 'Escape') return
  if (!$('inspect').hidden && !drag) return inspect(null)
  inspect(null)
  cancel()
  expand(false)
  render()
}
$('actorInfo').onclick = () => { expand(false); inspect(owner(state.source)) }
$('catalog').onclick = () => { inspect(null); $('expand').click() }
function refresh() {
  if (!$('tray').hidden) {
    const offsets = new Map([...$('cards').querySelectorAll('.script')].map(e => [e.dataset.text,e.scrollTop]))
    showCards()
    for (const text of $('cards').querySelectorAll('.script')) text.scrollTop = offsets.get(text.dataset.text) ?? 0
  }
  arrows()
  const over = document.querySelector('.enemy .slot:hover')?.dataset.slot
  if (forecasts[over]) leaf(forecasts[over].skill,over)
}
window.addEventListener('resize',refresh)
board()
render()
room(images,refresh)
