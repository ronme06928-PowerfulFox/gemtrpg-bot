import { createPiece, pieceView, updatePiece } from '../../static/js/battle/board/piece.js'
import { formation } from '../../static/js/battle/board/formation.js'
import { paintFloor } from '../battle_board_proto/backdrop.js'
import * as source from './data.mjs'
import { add, changed, crown, MAX, patternOf, profileOf, remove, swap, unfold } from './state.mjs'

const ME = 'rio', WIDE = 900 // これより狭い盤面は、この幅で並べてから縮める
const REVEAL = { hidden: '伏せる', shade: '影だけ', open: '公開' }
const { skills, items, passives } = MASTERS
const by = (rows, id) => rows.find(row => row.id === id)
const unitOf = seat => by(source.units, seat.unit_id)
const esc = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const room = document.getElementById('room')

let state, view = 'gm', focus = { gm: null, player: ME }, tab = 'skills', settle = null

function restart() {
  settle?.()
  state = {
    phase: 'idle', current: 2, reveal: 'hidden', ready: new Set(),
    party: source.party.map(p => ({ ...p, key: p.id })),
    encounters: source.encounters.map(e => ({ ...e, seats: unfold(by(source.formations, e.formation)),
      apply: { background: true, field: true, avatar: true } })),
  }
  focus = { gm: null, player: ME }
  render()
}
const current = () => by(state.encounters, state.current)

// ---- 盤面 ----
const enemyChar = seat => {
  const u = unitOf(seat)
  return { key: seat.key, name: u.name, image: IMAGES[u.image], hp: u.hp, maxHp: u.hp, mp: u.mp, maxMp: u.mp, fp: 0 }
}
const allyChar = p => ({ ...p, image: IMAGES[p.image] })

// enemies: 'none' 描かない / 'shade' 影だけ / 'open' 公開
function board(host, { enemies, movable, onPick, picked, gems }) {
  const e = current(), foes = enemies === 'none' ? [] : e.seats
  const w = host.clientWidth, h = host.clientHeight
  if (!w || !h) return
  // 敵を伏せる時は、敵の数を陣形から読み取れないよう、味方だけの並びにする。
  const alone = !foes.length, scale = alone ? Math.min(1.45, w / 720, h / 420) : Math.min(1, w / WIDE), width = w / scale, height = h / scale
  const room = alone ? width * 1.62 : width
  const spots = formation({ allies: state.party.length, enemies: foes.length, width: room, height, boss: foes.length > 0 && e.boss })
  const stage = document.createElement('div'), floor = document.createElement('canvas')
  stage.className = 'stage'
  Object.assign(stage.style, { width: width + 'px', height: height + 'px', transform: `scale(${scale})` })
  if (alone) {
    const left = Math.min(...spots.map(s => s.x)), right = Math.max(...spots.map(s => s.x + s.w))
    const shift = Math.round(Math.min(width * .47 - (left + right) / 2, width * .76 - right)) // 敵側の空きを残す
    spots.forEach(s => { s.x += shift })
  }
  paintFloor(floor, { width, height, places: spots })
  stage.append(floor)
  for (const spot of spots) {
    const ally = spot.side === 'ally', row = (ally ? state.party : foes)[spot.post], el = createPiece(row.key)
    updatePiece(el, pieceView(ally ? allyChar(row) : enemyChar(row), spot.side))
    Object.assign(el.style, { left: spot.x + 'px', top: spot.y + 'px', width: spot.w + 'px', zIndex: 10 - spot.row })
    el.style.setProperty('--piece-portrait', spot.portrait + 'px')
    el.style.setProperty('--piece-info', spot.infoWidth + 'px')
    el.classList.toggle('is-back', spot.row > 0)
    el.classList.toggle('is-boss', !!spot.boss && enemies === 'open')
    el.classList.toggle('is-shade', !ally && enemies === 'shade')
    el.classList.toggle('is-picked', row.key === picked)
    el.classList.toggle('is-mine', ally && view === 'player' && row.key === ME)
    if (ally && gems) el.append(Object.assign(document.createElement('i'), { className: 'ready-gem' + (state.ready.has(row.key) ? ' on' : ''), title: state.ready.has(row.key) ? '準備完了' : '準備中' }))
    if (ally || enemies === 'open') hold(el, row.key, ally ? state.party : foes, movable?.(row.key, ally), onPick, scale)
    stage.append(el)
  }
  host.querySelector('.stage')?.remove()
  host.prepend(stage)
}

function hold(el, key, list, movable, onPick, scale) {
  if (onPick) {
    el.tabIndex = 0
    el.setAttribute('role', 'button')
    el.setAttribute('aria-label', el.querySelector('.piece-name').textContent)
    el.onclick = () => onPick(key)
    el.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPick(key) }
    }
  }
  if (!movable) return
  el.classList.add('is-movable')
  el.onpointerdown = event => {
    if (event.button) return
    let moved = false
    el.setPointerCapture(event.pointerId)
    el.onpointermove = ({ clientX, clientY }) => {
      const x = clientX - event.clientX, y = clientY - event.clientY
      if (!moved && Math.hypot(x, y) < 6) return
      moved = true
      el.classList.add('is-held')
      el.style.translate = `${x / scale}px ${y / scale}px`
      const over = under(clientX, clientY)
      for (const row of el.parentElement.querySelectorAll('.is-target')) if (row !== over) row.classList.remove('is-target')
      over?.classList.add('is-target')
    }
    const under = (x, y) => document.elementsFromPoint(x, y).map(n => n.closest('.map-token'))
      .find(n => n && n !== el && list.some(row => row.key === n.dataset.id))
    el.onpointerup = el.onpointercancel = ({ type, clientX, clientY }) => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null
      if (!moved) return
      el.onclick = null
      const target = type === 'pointerup' && under(clientX, clientY)
      if (target) swap(list, key, target.dataset.id)
      render()
    }
  }
}

// ---- 部品 ----
const gauge = (name, now, max) => `<div class="meter ${name.toLowerCase()}"><span>${name}</span><i style="--fill:${max ? 100 * now / max : 0}%"></i><b>${now}</b><small>/ ${max}</small></div>`
const seg = (name, options, value) => `<span class="seg" role="group">${Object.entries(options).map(([key, label]) =>
  `<button data-${name}="${key}" aria-pressed="${key === value}">${label}</button>`).join('')}</span>`
// 効果文の (使用時): を見出しの札にする。
const effect = text => esc(text).replace(/\((①|②|③)?([^()]{2,12}時)\)[:：]?/g, (_, n = '', when) => `<em>${n}${when}</em>`)
const GEMS = { 斬撃: 'ruby', 打撃: 'topaz', 貫通: 'sapphire' }
function skillRow(id) {
  const s = skills[id], kind = [s.kind, s.attribute, s.range].filter(Boolean).join('・')
  return `<li class="skill" style="--gem:var(--gem-${GEMS[s.attribute] ?? 'emerald'})"><div><i></i><strong>${esc(s.name)}</strong><b>${esc(s.power)}</b></div>
    <small>${kind}${s.cost ? `<span>${esc(s.cost.replace(/\(使用時\)[:：]?/, '').replace(/。$/, ''))}</span>` : ''}</small>
    ${s.effect ? `<p>${effect(s.effect)}</p>` : ''}${s.note ? `<p>${effect(s.note)}</p>` : ''}</li>`
}
const plainRows = (rows, none) => rows.length ? `<ul class="rows">${rows.join('')}</ul>` : `<p class="none">${none}</p>`
const passiveRow = id => `<li class="line"><strong>${esc(passives[id].name)}</strong><p>${esc(passives[id].text)}</p></li>`
const chips = params => `<div class="chips">${params.map(p => `<span>${p.label}<b>${p.value}</b></span>`).join('')}</div>`

const OPS = { LTE: '以下', GTE: '以上', EQUALS: '' }
function chart(profile) {
  if (!profile.enabled) return '<p class="none">行動チャートは無効です。</p>'
  const loops = Object.entries(profile.loops).sort(([a], [b]) => (b === profile.initial_loop_id) - (a === profile.initial_loop_id))
  return `<ol class="chart">${loops.map(([id, loop]) => `<li><strong>${esc(id)}</strong>${id === profile.initial_loop_id && loops.length > 1 ? '<small>最初</small>' : ''}
    <div class="steps">${loop.steps.map(step => `<span>${step.actions.map(a => esc(skills[a]?.name ?? (a || '行動なし'))).join('<br>')}</span>`).join('<i>▸</i>')}${loop.repeat && loop.steps.length > 1 ? '<i title="くり返し">↻</i>' : ''}</div>
    ${loop.transitions.map(t => `<div class="when">${t.when_all.map(c => c.param === 'HP割合' ? `HP ${c.value}%${OPS[c.operator]}` : `${esc(c.param)} ${esc(c.value)} ${OPS[c.operator] ?? c.operator}`).join('・') || '次へ'} → <b>${esc(t.to_loop_id)}</b></div>`).join('')}</li>`).join('')}</ol>`
}

// ---- プレイヤー ----
const count = () => `${state.ready.size}<small> / ${state.party.length}</small>`
function personPanel() {
  const p = by(state.party, focus.player), mine = p.id === ME
  const body = {
    skills: () => plainRows(p.skills.map(skillRow), ''),
    items: () => plainRows(Object.entries(p.items).map(([id, n]) => `<li class="line"><strong>${esc(items[id].name)}</strong><b>×${n}</b><p>${esc(items[id].text)}</p></li>`), '持ち物はありません。'),
    passives: () => plainRows(p.passives.map(passiveRow), 'パッシブはありません。'),
  }[tab]()
  return `<header><img src="${IMAGES[p.image]}" alt=""><div><h2>${esc(p.name)}${mine ? '<small>自分</small>' : ''}</h2>${gauge('HP', p.hp, p.maxHp)}${gauge('MP', p.mp, p.maxMp)}</div></header>
    ${chips(p.params)}
    <nav>${seg('tab', { skills: `スキル ${p.skills.length}`, items: `持ち物 ${Object.keys(p.items).length}`, passives: `パッシブ ${p.passives.length}` }, tab)}</nav>
    <div class="scroll">${body}</div>`
}

function renderPlayer() {
  if (state.phase === 'idle') {
    room.innerHTML = '<div class="screen explore"><p>探索中<small>GMが準備を始めると、戦闘準備の画面が開きます</small></p></div>'
    return
  }
  const ready = state.ready.has(ME), stage = by(source.stages, current().stage)
  room.innerHTML = `<div class="screen player">
    <header class="top"><h1>戦闘準備</h1><p>${esc(stage.name)}</p><div class="count" role="status">準備完了 <b>${count()}</b></div></header>
    <section class="field ${state.reveal}">${state.reveal === 'hidden' ? '<div class="unknown"><span>敵影</span><small>戦闘突入まで不明</small></div>' : ''}
      <p class="hint">自分の駒をドラッグして立ち位置を入れ替え</p></section>
    <aside class="panel person">${personPanel()}</aside>
    <footer><span>${ready ? 'GMの戦闘突入を待っています' : '準備ができたら押してください'}</span>
      <button id="ready" class="room-op ${ready ? 'room-op--record' : 'room-op--progress'} big" aria-pressed="${ready}">${ready ? '準備完了を取り消す' : '準備完了'}</button></footer></div>`
  board(room.querySelector('.field'), {
    enemies: state.reveal === 'hidden' ? 'none' : state.reveal, gems: true, picked: focus.player,
    movable: (key, ally) => ally && key === ME, onPick: key => { if (by(state.party, key)) { focus.player = key; render() } },
  })
  room.querySelector('#ready').onclick = () => { ready ? state.ready.delete(ME) : state.ready.add(ME); render() }
  each('tab', key => { tab = key; render() })
}

// ---- GM ----
function encounterPanel(e) {
  const origin = by(source.formations, e.formation), stage = by(source.stages, e.stage), groups = new Map()
  for (const s of e.seats) groups.set(s.unit_id, [...(groups.get(s.unit_id) ?? []), s])
  const full = e.seats.length >= MAX
  return `<h2>${esc(e.name)}</h2>
    <label class="memo">メモ<textarea rows="2">${esc(e.memo)}</textarea></label>
    <h3>敵編成　<span>${esc(origin.name)}</span>${changed(e, origin) ? '<mark>この遭遇だけ変更</mark>' : ''}</h3>
    <ul class="rows">${[...groups].map(([id, seats]) => {
      const u = by(source.units, id), names = [...new Set(seats.map(s => s.profile ? '個別' : patternOf(s, u).name))]
      return `<li class="unit-row"><img src="${IMAGES[u.image]}" alt=""><div><strong>${esc(u.name)}</strong><small>HP ${u.hp}　${names.map(esc).join('・')}</small></div>
        <span class="step"><button data-less="${id}" aria-label="${esc(u.name)}を1体減らす">−</button><b>${seats.length}</b><button data-more="${id}" aria-label="${esc(u.name)}を1体増やす" ${full ? 'disabled' : ''}>＋</button></span></li>`
    }).join('')}</ul>
    <div class="pair"><select id="addUnit" aria-label="ユニットを追加" ${full ? 'disabled' : ''}><option value="">ユニットを追加</option>${source.units.filter(u => !groups.has(u.id)).map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select>
      <button id="revert" class="room-op room-op--record" ${changed(e, origin) ? '' : 'disabled'}>編成に戻す</button></div>
    <h3>ステージ　<span>${esc(stage.name)}</span></h3>
    <div class="checks">${[['background', '背景', '暗い遺跡洞窟'], ['field', 'フィールド効果', stage.field], ['avatar', 'ステージアバター', stage.avatar]].map(([key, label, value]) =>
      `<label><input type="checkbox" data-apply="${key}" ${e.apply[key] ? 'checked' : ''}>${label}<span>${esc(value)}</span></label>`).join('')}</div>`
}

function seatPanel(e, seat) {
  const u = unitOf(seat), boss = e.boss && e.seats[0] === seat, same = e.seats.filter(s => s.unit_id === seat.unit_id)
  return `<button id="back" class="link">‹ ${esc(e.name)}</button>
    <header><img src="${IMAGES[u.image]}" alt=""><div><h2>${esc(u.name)}${boss ? '<small>♛ ボス</small>' : ''}</h2>${gauge('HP', u.hp, u.hp)}</div></header>
    ${chips(u.params)}
    <div class="pair"><button id="boss" class="room-op room-op--end">${boss ? 'ボスを解除' : '♛ ボスに指定'}</button><button id="drop" class="room-op room-op--danger">1体外す</button></div>
    <h3>行動パターン${seat.profile ? '<mark>この遭遇だけ変更</mark>' : ''}</h3>
    <div class="patterns" role="group">${u.patterns.map(p => `<button data-pattern="${p.id}" aria-pressed="${!seat.profile && patternOf(seat, u) === p}"><strong>${esc(p.name)}${p.id === u.default_pattern_id ? '<small>既定</small>' : ''}</strong><span>${esc(p.note)}</span></button>`).join('')}</div>
    <h3>行動チャート</h3>${chart(profileOf(seat, u))}
    <div class="pair"><button id="edit" class="room-op room-op--prepare">行動チャートを編集</button>${same.length > 1 ? `<button id="spread" class="room-op room-op--record">同じ敵${same.length}体に適用</button>` : ''}</div>
    ${u.passives.length ? `<h3>パッシブ</h3><ul class="rows">${u.passives.map(passiveRow).join('')}</ul>` : ''}`
}

function renderGm() {
  const e = current(), seat = e.seats.find(s => s.key === focus.gm), prep = state.phase === 'prep'
  const scroll = room.querySelector('.detail')?.scrollTop ?? 0, sameView = room.querySelector('.detail')?.dataset.of === String(focus.gm ?? e.id)
  room.innerHTML = `<div class="screen gm">
    <header class="top"><h1>戦闘準備</h1><p>GM</p><div class="count" role="status">${prep ? `プレイヤーの準備中　準備完了 <b>${count()}</b>` : 'プレイヤーには未公開'}</div></header>
    <aside class="panel queue"><h2>待機列</h2><ul>${state.encounters.map(row => {
      return `<li><button data-open="${row.id}" aria-current="${row.id === e.id}"><strong>${esc(row.name)}</strong>${row.done ? '<em>済</em>' : ''}<small>敵 ${row.seats.length}体${row.boss ? '・♛ ボス' : ''}</small><span>${esc(row.memo)}</span></button></li>`
    }).join('')}</ul></aside>
    <section class="field"><div class="secret"><span>プレイヤーから見た敵</span>${seg('reveal', REVEAL, state.reveal)}</div>
      <p class="hint">敵を押すと詳細、ドラッグで入れ替え</p>${e.seats.length ? '' : '<p class="unknown">敵がいません</p>'}</section>
    <aside class="panel detail" data-of="${focus.gm ?? e.id}">${seat ? seatPanel(e, seat) : encounterPanel(e)}</aside>
    <footer><ul class="party">${state.party.map(p => `<li class="${state.ready.has(p.id) ? 'on' : ''}"><i class="ready-gem ${state.ready.has(p.id) ? 'on' : ''}"></i>${esc(p.name)}<small>${prep ? state.ready.has(p.id) ? '完了' : '準備中' : ''}</small></li>`).join('')}</ul>
      ${prep ? '<button id="cancel" class="room-op room-op--record">準備を中止</button>' : '<button id="begin" class="room-op room-op--prepare big">準備開始</button>'}
      <button id="enter" class="room-op room-op--progress ${prep ? 'big' : ''}" ${e.seats.length ? '' : 'disabled'}><span aria-hidden="true">⚔</span>${prep ? '戦闘突入' : '直接突入'}</button></footer></div>`
  if (sameView) room.querySelector('.detail').scrollTop = scroll
  board(room.querySelector('.field'), { enemies: 'open', gems: prep, picked: focus.gm, movable: () => true,
    onPick: key => { if (e.seats.some(s => s.key === key)) { focus.gm = focus.gm === key ? null : key; render() } } })

  const on = (id, act) => { const el = room.querySelector('#' + id); if (el) el.onclick = () => { act(); render() } }
  each('open', id => { state.current = Number(id); focus.gm = null; render() })
  each('less', id => { remove(e, e.seats.findLast(s => s.unit_id === id).key); render() })
  each('more', id => { add(e, id); render() })
  each('reveal', key => { state.reveal = key; render() })
  each('pattern', id => { Object.assign(seat, { pattern_id: id, profile: null }); render() })
  each('apply', (key, el) => { e.apply[key] = el.checked })
  const memo = room.querySelector('.memo textarea'), pick = room.querySelector('#addUnit')
  if (memo) memo.oninput = () => { e.memo = memo.value }
  if (pick) pick.onchange = () => { add(e, pick.value); render() }
  on('revert', () => Object.assign(e, { seats: unfold(by(source.formations, e.formation)), boss: by(source.encounters, e.id).boss }))
  on('back', () => { focus.gm = null })
  on('boss', () => crown(e, seat.key))
  on('drop', () => { remove(e, seat.key); focus.gm = null })
  on('spread', () => { for (const s of e.seats) if (s.unit_id === seat.unit_id) Object.assign(s, { pattern_id: seat.pattern_id, profile: structuredClone(seat.profile) }) })
  on('begin', () => { state.phase = 'prep'; state.ready.clear() })
  on('cancel', () => { state.phase = 'idle'; state.ready.clear() })
  on('enter', () => { state.phase = 'battle'; e.done = true })
  const edit = room.querySelector('#edit')
  if (edit) edit.onclick = () => openChart(e, seat)
}

function openChart(e, seat) {
  const u = unitOf(seat)
  window.openBehaviorFlowEditorModal({ name: u.name, flags: { behavior_profile: structuredClone(profileOf(seat, u)) } }, {
    ownedSkills: u.skills.map(id => ({ id, name: skills[id].name })),
    hiddenPassiveChoices: [], title: '行動チャート編集', subtitle: `${u.name}（この遭遇だけの変更）`, saveLabel: '適用',
    onSave: profile => { seat.profile = profile; render() },
  })
}

function each(name, act) {
  for (const el of document.querySelectorAll(`[data-${name}]`)) {
    if (el.type === 'checkbox') el.onchange = () => act(el.dataset[name], el)
    else el.onclick = () => act(el.dataset[name], el)
  }
}

// ---- 戦闘突入 ----
function renderBattle(play) {
  room.innerHTML = '<div class="screen battle"><section class="field"></section></div>'
  const field = room.querySelector('.field')
  board(field, { enemies: 'open' })
  if (play && !matchMedia('(prefers-reduced-motion: reduce)').matches) enter(field)
}
// 第44回と同じ。味方が歩いて入り、敵が影から現れる。
function enter(field) {
  const layer = document.createElement('div'), running = [], ease = 'cubic-bezier(.2,.8,.3,1)'
  layer.className = 'opening'
  layer.innerHTML = '<div class="opening-veil"></div><div class="opening-title"><strong>戦闘突入</strong><i></i></div>'
  field.append(layer)
  const run = (el, frames, options) => running.push(el.animate(frames, { fill: 'backwards', easing: ease, ...options }))
  const [veil, title] = layer.children, linear = { delay: 150, duration: 1750, fill: 'both', easing: 'linear' }
  run(veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 1100, fill: 'both', easing: 'ease-out' })
  run(title, [{ opacity: 0 }, { opacity: 1, offset: .16 }, { opacity: 1, offset: .76 }, { opacity: 0 }], linear)
  run(title.firstChild, [{ letterSpacing: '.7em', transform: 'scale(1.12)' }, { letterSpacing: '.32em', transform: 'none', offset: .34 }, { letterSpacing: '.36em', transform: 'none' }], linear)
  run(title.lastChild, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)', offset: .4 }, { transform: 'scaleX(1)' }], linear)
  const nth = { ally: 0, enemy: 0 }
  for (const piece of field.querySelectorAll('.map-token')) {
    const side = piece.dataset.side, n = nth[side]++, boss = piece.classList.contains('is-boss'), el = piece.querySelector('.piece-portrait')
    run(piece.querySelector('.piece-info'), [{ opacity: 0 }, { opacity: 1 }], { delay: 1500 + n * 35, duration: 350 })
    if (side === 'ally') run(el, [{ transform: `translateX(-${piece.getBoundingClientRect().right + 30}px)` }, { transform: 'none' }], { delay: 120 + n * 85, duration: 900, easing: 'cubic-bezier(.25,.6,.4,1)' })
    else {
      const time = { delay: (boss ? 420 : 560) + n * 70, duration: boss ? 1000 : 850 }
      run(el, [{ opacity: 0, transform: 'translateY(16px) scale(.94)' }, { opacity: 1, transform: 'none', offset: .45 }, { opacity: 1, transform: 'none' }], time)
      run(el, [{ filter: 'brightness(0)' }, { filter: 'brightness(0)', offset: .55 }, { filter: 'brightness(1.7)', offset: .78 }, { filter: 'brightness(1)' }], { ...time, easing: 'linear' })
    }
  }
  settle = () => { running.forEach(a => a.finish()); layer.remove(); settle = null }
  const done = settle
  Promise.allSettled(running.map(a => a.finished)).then(() => { if (settle === done) done() })
}

let shown = null
function render() {
  const entering = state.phase === 'battle' && shown !== 'battle'
  shown = state.phase
  document.body.dataset.phase = state.phase
  for (const el of document.querySelectorAll('[data-view]')) el.setAttribute('aria-pressed', el.dataset.view === view)
  document.getElementById('others').disabled = state.phase !== 'prep' || state.party.every(p => p.id === ME || state.ready.has(p.id))
  if (state.phase === 'battle') renderBattle(entering)
  else (view === 'gm' ? renderGm : renderPlayer)()
}

each('view', key => { settle?.(); view = key; render() })
document.getElementById('others').onclick = () => { state.ready.add(state.party.find(p => p.id !== ME && !state.ready.has(p.id)).id); render() }
document.getElementById('restart').onclick = restart
let resizing
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { settle?.(); render() }, 120) })
restart()
