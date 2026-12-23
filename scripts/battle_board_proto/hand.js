import { responseSlot, supplies, previewNow, useNow } from './special.mjs'
// 計画73 段階2・第15回。盤面での敵の矢印の切り替えと、人物へ大きく寄るキャラ詳細（広い欄・タブ・技の札・広い状態の一覧）を、第14回までの形と切り替えて比べる。
import { trial } from './play.mjs'
import { comparison } from './pairing.mjs'
import { playFilm } from './film.js'
import { initiative, lockedBy, people, owner, friendly, accepts, editor, skills, findSkills, scopeName, predict, forecasts, statusList, setParty } from './declaration.mjs'
import { formation } from './formation.mjs'
import { art } from './card_art.mjs'
import { paintFloor, motes } from './backdrop.js'
import { profile, explain } from './profile.mjs'

const $ = id => document.getElementById(id)
const images = BOARD_IMAGES
const pictures = images.map(src => Object.assign(new Image(), { src }))
const icons = { 出血: 5, 蓄力: 6, 亀裂: 7, 破裂: 8, 荊棘: 9, 凝魔: 10, '凝魔・血漿': 10, 恐怖: 11 }
const crops = { 1: [127,40,574,682], 2: [123,16,598,729], 3: [126,40,519,680], 4: [195,49,432,675] }
const CATS = ['物理','魔法','防御','回避','補助']
// 人物ごとのよく使う技。候補の並びと「★」の見出しに使う。
const favorites = {
  リュカ: ['S-001','S-007','S-003'], ミレイ: ['S-002','S-005','S-008'], カイ: ['S-007','S-001','S-010'],
  セナ: ['S-008','S-004','S-006'], ユナ: ['S-004','S-008','S-002'], ガルド: ['S-009','S-003','S-001']
}
const CHAIN = 2, CARD = 124
const state = editor()
const recent = []
let list = skills(30), drag = null, units = [], fanSize = 8
const dust = motes($('motes'))
// foes は敵の矢印の出し方。hover は触れた敵だけ、all はマッチの組以外のすべて。
const view = { foes: 'hover', foe: null, fanCat: '', fanKey: '', fanPage: 0, bookCat: '', bookKey: '', libCat: '物理', libKey: '', libPage: 0, libFit: false, read: null }

const mode = () => document.body.dataset.hand
const slotEl = id => document.querySelector('#units [data-slot="' + id + '"]')
let glossary = {}
const slotLabel = id => {
  if (id === 'X') return '対象専用'
  const slots = owner(id).slots
  const duplicate = slots.some(s => s !== id && initiative(s) === initiative(id))
  return '速度 ' + initiative(id) + (duplicate ? '（' + (slots.indexOf(id)+1) + '枠目）' : '')
}
const describe = id => owner(id).name + '　' + slotLabel(id)
const duel = TRIAL ? comparison(state,describe) : null
const skillById = (id, person = owner(state.source)) => (person.skills ?? list).find(s => s.id === id)
const cost = s => [s.cost && 'MP ' + s.cost, s.fp && 'FP ' + s.fp].filter(Boolean).join('　') || '消費なし'
const kinds = s => [s.range, s.attribute].filter(Boolean).join('・')
const live = () => Object.entries(forecasts).filter(([id,a]) => owner(id) && owner(a.target))
const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c])

function likeness(p, face = false) {
  const [x,y,w,h] = crops[p.art]
  const c = document.createElement('canvas')
  if (p.form) c.className = p.form
  const [sh, ch] = face ? [w*.62, 120] : [h, 640]
  c.height = ch
  c.width = Math.round(ch*w/sh)
  const g = c.getContext('2d')
  if (p.side === 'ally') g.setTransform(-1,0,0,1,c.width,0)
  g.drawImage(pictures[p.art], x, y, w, sh, 0, 0, c.width, c.height)
  return c
}

// ---- 盤面 ----------------------------------------------------------------
function gauge(kind, n, max) {
  return '<div class="gauge ' + kind + '"><b>' + kind.toUpperCase() + '</b><i style="--fill:' +
    Math.max(0, 100*n/max) + '%"></i><span>' + n + '/' + max + '</span></div>'
}
function badges(p) {
  const { visible, extra } = statusList(p.states, 4)
  return visible.map(([name,n]) => '<span title="' + name + ' ' + n + '"><img src="' + images[icons[name] ?? 11] +
    '" alt="' + name + '">' + (name === '凝魔・血漿' ? '<em>血</em>' : '') + n + '</span>').join('') +
    (extra ? '<span class="extra" title="' + p.states.slice(visible.length).map(s => s.join(' ')).join('・') + '">＋' + extra + '</span>' : '')
}
function buildUnits() {
  $('units').replaceChildren()
  units = people.map(p => {
    const el = document.createElement('div')
    el.className = 'unit ' + p.side + (p.boss ? ' boss' : '')
    el.innerHTML = '<div class="slots">' + p.slots.map(id => '<button class="slot" data-slot="' + id +
      '" aria-label="' + describe(id) + '">' + (id === 'X' ? '◎' : initiative(id)) + '</button>').join('') +
      '</div><div class="portrait"></div><button class="stats" aria-label="' + p.name + 'の詳細"><div class="name"><span>' + p.name +
      '</span><small><i>FP </i>' + p.fp + '</small></div>' + gauge('hp', p.hp, p.max) + gauge('mp', p.mp, p.maxMp ?? 40) +
      '<div class="states">' + badges(p) + '</div></button>'
    el.querySelector('.portrait').append(likeness(p))
    // 寄っている人物の足元の情報を押すと状態の一覧、それ以外は寄って詳細を開く。
    el.querySelector('.stats').onclick = () => focus?.person === p ? toggleStates() : openDetail(p)
    for (const b of el.querySelectorAll('.slot')) {
      const id = b.dataset.slot
      b.onpointerenter = b.onfocus = () => {
        if (drag) return
        if (forecasts[id]) { view.foe = id; arrows() }
        view.slot = b
        sides(id, b)
      }
      b.onpointerleave = b.onblur = () => { if (view.foe) { view.foe = null; arrows() } view.slot = null; sides() }
      b.onpointerdown = e => begin(e, id)
      b.onclick = e => { if (!e.detail) clickSlot(id) }
    }
    $('units').append(el)
    return el
  })
  Object.assign(cam, { s: 1, x: 0, y: 0 })
  layout()
}
function layout() {
  if (document.body.classList.contains('resolving')) return
  const { clientWidth: width, clientHeight: height } = $('board')
  if (!width || !height || units.length !== people.length) return
  const count = side => people.filter(p => p.side === side).length
  // 盤面に重ねる手札のときは、札の見える高さを避けて陣形を組む。
  const reserve = mode() === 'fan' && document.body.dataset.tray === 'over' ? Math.max(0, $('tray').offsetHeight - 20) : 0
  $('board').style.setProperty('--reserve', reserve + 'px')
  const shift = document.body.classList.contains('shift')
  const { unit, places } = formation({ allies: shift ? 4 : count('ally'), enemies: shift ? 2 : count('enemy'), width, height: height - reserve,
    boss: people.some(p => p.boss),
    style: $('formation').value, size: $('size').value, info: $('info').value })
  $('units').style.setProperty('--slot-h', unit.slot + 'px')
  $('units').style.setProperty('--info-h', unit.info.h + 'px')
  $('units').style.setProperty('--info-w', unit.info.w ? unit.info.w + 'px' : '100%')
  const seen = { ally: 0, enemy: 0 }
  const spots = people.map(p => { const index = shift || p.prepared ? p.seat : seen[p.side]++; return places.find(q => q.side === p.side && q.index === index) })
  plan = { width, height: height - reserve, slot: unit.slot, spots, places }
  spots.forEach((spot, i) => {
    units[i].style.setProperty('--info-w', spot.info.w ? spot.info.w + 'px' : '100%')
    // 立ち絵は手前ほど上に重ねる。速度（頭上）と情報（足元）は常に立ち絵より手前。
    units[i].style.setProperty('--z', spot.row ? 1 : spot.depth ? 2 : 3)
    units[i].classList.toggle('back', spot.depth > 0)
  })
  if (document.body.dataset.backdrop === 'layers') {
    $('board').style.setProperty('--horizon', paintFloor($('floor'), { width, height, places }) + 'px')
  }
  place()
}

// ---- 視点 ----------------------------------------------------------------
// 陣形は1倍の座標で組む。拡大しても速度と情報の大きさは変えず、立ち絵の大きさと人物どうしの間隔だけを広げる。
// 1倍で重ならない陣形は、拡大しても重ならない。視点は盤面（手札を除く）の外へ出ない。詳細を開いている間は右の欄の下まで動ける。
// 寄っている間だけ、倍率の上限を4倍まで上げる。
const ZOOM = [1, 2.5], FOCUS = 4, EDGE = 96
const cam = { s: 1, x: 0, y: 0 }
let plan = null, pan = null
function place() {
  if (!plan) return
  cam.s = Math.min(focus ? FOCUS : ZOOM[1], Math.max(ZOOM[0], cam.s))
  cam.x = Math.min(0, Math.max(plan.width*(1 - cam.s) - panel(), cam.x))
  cam.y = Math.min(0, Math.max(plan.height*(1 - cam.s), cam.y))
  const { s, x, y } = cam
  plan.spots.forEach((spot, i) => {
    const p = spot.portrait*s, w = spot.w*s
    const feet = y + s*(spot.y + plan.slot + spot.portrait)
    Object.assign(units[i].style, { left: x + s*(spot.x + spot.w/2) - w/2 + 'px', top: feet - p - plan.slot + 'px',
      width: w + 'px', height: plan.slot + p + spot.info.h + 'px' })
    units[i].style.setProperty('--portrait', p + 'px')
  })
  $('scene').style.transform = s === 1 ? '' : 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')'
  $('zoomLevel').textContent = Math.round(s*100) + '%'
  $('zoomOut').disabled = $('zoomFit').disabled = s <= ZOOM[0]
  $('zoomIn').disabled = s >= (focus ? FOCUS : ZOOM[1])
  $('board').classList.toggle('zoomed', s > 1)
  if (!$('book').hidden) placeBook()
  placeStates()
  arrows()
}
// 盤面の中の点（px, py）を動かさずに倍率を変える。
function zoomAt(scale, px, py) {
  const s = Math.min(focus ? FOCUS : ZOOM[1], Math.max(ZOOM[0], scale))
  cam.x = px - (px - cam.x)*s/cam.s
  cam.y = py - (py - cam.y)*s/cam.s
  cam.s = s
  place()
}
// 押した位置の立ち絵。透明な所は外し、重なっているときは手前の人物。
function portraitAt(x, y) {
  const order = units.map((u,i) => i).sort((a,b) => units[b].style.getPropertyValue('--z') - units[a].style.getPropertyValue('--z'))
  for (const i of order) {
    const c = units[i].querySelector('.portrait canvas'), r = c.getBoundingClientRect()
    const k = Math.min(r.width/c.width, r.height/c.height)
    const px = (x - r.left - (r.width - c.width*k)/2)/k, py = (y - r.bottom)/k + c.height
    if (px < 0 || py < 0 || px >= c.width || py >= c.height) continue
    if (c.getContext('2d').getImageData(px|0, py|0, 1, 1).data[3] > 40) return people[i]
  }
  return null
}

function powerAttrs(skill) {
  return TRIAL && skill.scope !== 'none' ? ' data-power="' + esc(skill.id) + '"' : ''
}
function readHTML(skill, { slot, empty } = {}) {
  if (!skill) return '<article class="read empty"><p>' + (empty ?? '技に触れると、ここで全文を読めます。') + '</p></article>'
  const note = slot ? '対象　' + describe(forecasts[slot]?.target ?? state.saved.get(slot)?.target) :
    state.shortage(skill) ? '<span class="short">' + state.shortage(skill) + '</span>' : scopeName[skill.scope]
  return '<article class="read" data-category="' + skill.category + '"><header><em>' + skill.category + '</em><span>' + kinds(skill) +
    '</span><small>' + (slot ? describe(slot) : skill.id) + '</small></header><h3>' + esc(skill.name) +
    '</h3><div class="figures"><strong' + powerAttrs(skill) + '>' + (skill.scope === 'none' ? '―' : skill.min + ' – ' + skill.max) + '</strong><span>' + cost(skill) + '</span><span>' + note +
    '</span></div><div class="prose" tabindex="0">' + skill.sections.map(([t,x]) => '<h4>' + t + '</h4><p>' + esc(x) + '</p>').join('') + '</div></article>'
}

// ---- 技の札 ----------------------------------------------------------------
// 手札の札を大きくしたもの。費用・技名・絵・威力・効果の各行を札の表に載せる。
function pageHTML(skill, { source, target } = {}) {
  const short = source && source === state.source ? state.shortage(skill) : ''
  const who = source && owner(source) ? describe(source) + (target ? '　→　' + describe(target) : skill.scope === 'all' ? '　→　敵全体' : '') : ''
  return '<article class="page" data-category="' + skill.category + '"><div class="page-top">' +
    (skill.cost ? '<b class="gem mp" title="MP">' + skill.cost + '</b>' : '') + (skill.fp ? '<b class="gem fp" title="FP">' + skill.fp + '</b>' : '') +
    '<h3>' + esc(skill.name) + '</h3></div><div class="page-art">' + art(skill.art) + '<em>' + skill.category + '</em></div>' +
    '<div class="page-power"><strong' + powerAttrs(skill) + '>' + (skill.scope === 'none' ? '―' : skill.min + '<small>–</small>' + skill.max) + '</strong><span>' + (kinds(skill) || '―') + '<br>' + scopeName[skill.scope] + '</span></div>' +
    (short ? '<p class="page-short">' + short + '</p>' : TRIAL ? '<div></div>' : '') +
    '<div class="page-lines">' + skill.sections.map(([t,x]) => '<p><em>' + t + '</em>' + esc(x) + '</p>').join('') + '</div>' +
    (who ? '<footer>' + who + '</footer>' : '') + '</article>'
}

// 手札・速度の鎖の札に触れると、その札がその場で大きくなって上に浮かぶ。
function zoom(skill, anchor, source) {
  const box = $('zoom')
  view.read = skill
  box.innerHTML = pageHTML(skill, { source })
  box.hidden = false
  const r = anchor.getBoundingClientRect(), w = box.offsetWidth
  let left = Math.max(70, Math.min(innerWidth - w - 8, r.left + r.width/2 - w/2))
  const top = TRIAL ? $('tray').getBoundingClientRect().top - 6 :
    r.top - (anchor.classList.contains('mini') ? 46 : 6)
  if (TRIAL) {
    const active = units[people.indexOf(owner(source))].getBoundingClientRect()
    if (left < active.right + 10 && left + w > active.left - 10) {
      const sides = [active.left - w - 12, active.right + 12].filter(x => x >= 70 && x+w <= innerWidth-8)
      left = sides.sort((a,b) => Math.abs(a-left)-Math.abs(b-left))[0] ?? left
    }
  }
  box.style.left = left + 'px'
  box.style.bottom = (innerHeight - top) + 'px'
  box.style.maxHeight = (top - (TRIAL ? 138 : 54)) + 'px'
  duel?.update(null,null,skill)
}
function unzoom() {
  if ($('zoom').hidden && !view.read) return
  $('zoom').hidden = true
  view.read = null
  duel?.update()
  vitals()
}

// 速度に触れると、宣言済みの技の札を画面の下の角に出す。味方は左、敵は右。マッチの組は両方と「マッチ」。
// 札は触れている速度にかからない高さまでにする。ドラッグで狙っている間（from が狙う味方の速度）は敵の札だけを、
// ポインターと反対側の角に出す。
function actionOf(id) {
  if (!friendly(id)) return forecasts[id] && owner(forecasts[id].target) ? forecasts[id] : null
  const a = id === state.source && state.draft.skill ? state.draft : state.saved.get(id)
  return a?.skill ? a : null
}
function sides(id, anchor, from) {
  const pair = duel?.update(id,from)
  for (const key of ['sideAlly','sideFoe','clash']) $(key).hidden = true
  for (const key of ['sideAlly','sideFoe']) crawl($(key))
  if (!id || !owner(id) || focus) return
  const matches = TRIAL ? null : from ? predict(state, from, id) : predict(state)
  let ally = friendly(id) ? id : null, foe = friendly(id) ? null : id
  if (TRIAL) {
    if (pair) {
      ally = !from && pair.chosen ? pair.source : null
      foe = pair.target
    }
  } else if (from) ally = null
  else if (ally && matches.has(ally)) foe = actionOf(ally)?.target
  else if (foe) ally = [...matches.keys()].find(a => actionOf(a)?.target === foe) ?? null
  const r = anchor.getBoundingClientRect()
  for (const [key, slot] of [['sideAlly', ally], ['sideFoe', foe]]) {
    const action = slot && actionOf(slot)
    if (!action) continue
    const box = $(key)
    const target = pair ? (slot === pair.source ? pair.target : pair.opponentTarget) : action.target
    box.innerHTML = pageHTML(action.skill, { source: slot, target })
    box.classList.toggle('west', !!from && r.left + r.width/2 > innerWidth/2)
    box.hidden = false
    // 触れている（狙っている）速度にだけはかけない。ドラッグ中は反対側に出るので、味方の列にかかることは許す。
    const s = box.getBoundingClientRect()
    const floor = r.right > s.left && r.left < s.right ? r.bottom + 12 : -Infinity
    box.style.maxHeight = Math.max(160, Math.min(innerHeight*.72, innerHeight - 12 - floor)) + 'px'
    crawl(box)
  }
  duel?.paint()
  if (!TRIAL && (from ? !$('sideFoe').hidden && matches.has(from) : !$('sideAlly').hidden && !$('sideFoe').hidden)) {
    $('clash').textContent = matches.get(from ?? ally) === '引き寄せ' ? 'マッチ（引き寄せ）' : 'マッチ'
    $('clash').hidden = false
  }
}

// 下の角の札は触れられないので、収まらない効果の行は自動で送る。少し待ってゆっくり下へ流し、最後で止めて先頭へ戻る。
// 動きを減らす設定では、一定の間隔で1画面分ずつ送る。
const crawls = new Map()
const CRAWL = { wait: 1500, speed: .024, hold: 1800, page: 3500 }
function crawl(box) {
  cancelAnimationFrame(crawls.get(box))
  crawls.delete(box)
  const lines = box.querySelector('.page-lines')
  box.classList.remove('long')
  if (box.hidden || !lines) return
  lines.scrollTop = 0
  const room = lines.scrollHeight - lines.clientHeight
  if (room <= 2) return
  box.classList.add('long')
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const step = Math.max(40, lines.clientHeight*.9), pages = Math.ceil(room/step) + 1
  const start = performance.now()
  const frame = now => {
    const t = now - start
    if (calm) lines.scrollTop = Math.min(room, Math.floor(t/CRAWL.page) % pages*step)
    else {
      const u = t % (CRAWL.wait + room/CRAWL.speed + CRAWL.hold)
      lines.scrollTop = u < CRAWL.wait ? 0 : Math.min(room, (u - CRAWL.wait)*CRAWL.speed)
    }
    crawls.set(box, requestAnimationFrame(frame))
  }
  crawls.set(box, requestAnimationFrame(frame))
}

// ---- キャラ詳細 ------------------------------------------------------------
// 人物（立ち絵か足元の情報）を押すと、その人物へ寄り、右側の欄に詳細を出す。左には盤面が見えたまま。
// 欄の上部に陣営・名前・タグ・HP・MP・FP・状態のボタン、その下にスキル・ステータス・パッシブのタブ。
const TABS = [['skill','スキル'], ['stats','ステータス'], ['passive','パッシブ']]
let focus = null, gliding = 0
const panel = () => focus ? $('detail').offsetWidth : 0
const trait = ([name, when, text]) => '<li><b>' + name + '</b><small>' + when + '</small><p>' + text + '</p></li>'
function openDetail(p) {
  focus = { person: p, back: focus?.back ?? { ...cam }, tab: focus?.tab ?? 'skill' }
  closeStates()
  closeSkill()
  unzoom()
  sides()
  const d = profile(p, list)
  const bar = (key, n, max) => '<div class="bar ' + key + '"><b>' + key.toUpperCase() + '</b><i style="--fill:' + 100*n/max +
    '%"></i><span>' + n + '<small> / ' + max + '</small></span></div>'
  $('detail').innerHTML = '<div class="head ' + p.side + '"><button class="close" aria-label="キャラ詳細を閉じる">×</button><small>' +
    (p.side === 'ally' ? '味方' : '敵') + '</small><h2>' + p.name + '</h2><ul class="tags">' + d.tags.map(tag => '<li>' + tag + '</li>').join('') +
    '</ul>' + bar('hp', p.hp, p.max) + bar('mp', p.mp, p.maxMp ?? 40) + '<p class="fp"><span>◆ FP <b>' + p.fp + '</b></span><button data-states>状態 <b>' +
    (p.states.length + d.buff.length) + '</b></button></p></div><nav role="tablist">' + TABS.map(([key, name]) =>
      '<button role="tab" data-tab="' + key + '">' + name + '</button>').join('') + '</nav><div class="tab-body"></div>'
  $('detail').hidden = false
  units.forEach((u,i) => u.classList.toggle('focus', people[i] === p))
  showTab(focus.tab)
  glide(focusView(p))
}
function showTab(tab) {
  const p = focus.person, d = profile(p, list)
  focus.tab = tab
  for (const b of $('detail').querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab)
  const speeds = p.slots.map(id => {
    const a = actionOf(id)
    return '<li><b>' + (id === 'X' ? '◎' : initiative(id)) + '</b>' + (a ? '<span>' + esc(a.skill.name) + '</span><small>' +
      (a.target ? '→ ' + describe(a.target) : a.skill.scope === 'all' ? '→ 敵全体' : '') + '</small>' :
      '<small>' + (id === 'X' ? '対象専用の速度' : !p.skills?.length && TRIAL ? '非公開' : '未宣言') + '</small>') + '</li>'
  }).join('')
  $('detail').querySelector('.tab-body').innerHTML = tab === 'skill' ? '<div class="kit">' + (!d.skills.length ? '<p>スキルは非公開です</p>' : '') + d.skills.map(s =>
    '<button class="kit-card" data-kit-skill="' + s.id + '" data-category="' + s.category + '">' + art(s.art) + '<em>' + s.category +
    '</em><b>' + esc(s.name) + '</b><strong>' + (s.scope === 'none' ? '―' : s.min + '–' + s.max) + '</strong><small>' + [kinds(s), scopeName[s.scope]].filter(Boolean).join('・') +
    '</small><i>' + cost(s) + '</i></button>').join('') + '</div>' :
    tab === 'stats' ? '<h3>能力値</h3><dl class="params">' + d.params.map(([k,v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') +
      '</dl><h3>速度と宣言</h3><ul class="speeds">' + speeds + '</ul>' :
    '<ul class="traits">' + (d.passive.map(trait).join('') || '<li>パッシブなし</li>') + '</ul>'
}
// 寄った人物を、右の欄を除いた範囲の横の中央に置く。倍率は立ち絵が見える範囲（手札を除く）の高さの72%になるように。
function focusView(p) {
  const spot = plan.spots[people.indexOf(p)]
  const s = Math.min(FOCUS, Math.max(1.6, .72*plan.height/spot.portrait))
  return { s, x: (plan.width - panel())/2 - s*(spot.x + spot.w/2), y: plan.height*.5 - s*(spot.y + plan.slot + spot.portrait/2) }
}
function glide(to) {
  cancelAnimationFrame(gliding)
  const from = { ...cam }, start = performance.now()
  const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360
  const frame = now => {
    const k = time ? Math.min(1, (now - start)/time) : 1, e = 1 - (1 - k)**3
    for (const key of ['s','x','y']) cam[key] = from[key] + (to[key] - from[key])*e
    place()
    if (k < 1) gliding = requestAnimationFrame(frame)
  }
  frame(start)
}
function closeDetail(animate = true) {
  if (!focus) return
  const { back } = focus
  focus = null
  closeStates()
  closeSkill()
  $('detail').hidden = true
  $('detail').replaceChildren()
  units.forEach(u => u.classList.remove('focus'))
  if (animate) glide(back)
}
// 技の札は、右の欄を除いた範囲の中央に大きく出す。
function openSkill(id) {
  $('skillPop').innerHTML = '<div class="pop">' + pageHTML(skillById(id, focus.person)) + '<button class="close" aria-label="札を閉じる">×</button></div>'
  $('skillPop').style.right = panel() + 'px'
  $('skillPop').hidden = false
}
function closeSkill() { $('skillPop').hidden = true }
// 状態の一覧は立ち絵にかかってよい。広く出し、寄った人物の立ち絵の横の中央に合わせて左の範囲に収める。視点が動いたら付いていく。
function toggleStates() {
  if (!$('states').hidden) return closeStates()
  const p = focus.person
  $('states').innerHTML = '<h3>' + p.name + 'の状態</h3>' + (p.states.length ? '<ul class="conds">' + p.states.map(([name,n]) =>
    '<li><img alt="" src="' + images[icons[name] ?? 11] + '"><b>' + name + '</b><em>' + n + '</em><p>' + esc(glossary[name] ?? explain(name)) + '</p></li>').join('') + '</ul>' :
    '<p class="none">状態なし</p>') + '<h3>バフ</h3><ul class="traits">' + (profile(p, list).buff.map(trait).join('') || '<li>バフなし</li>') + '</ul>'
  $('states').hidden = false
  placeStates()
}
function placeStates() {
  if ($('states').hidden || !focus) return
  const u = units[people.indexOf(focus.person)].querySelector('.portrait canvas').getBoundingClientRect()
  const box = $('states'), left = $('board').getBoundingClientRect().left + 8, limit = innerWidth - panel() - 8
  box.style.width = Math.min(560, limit - left) + 'px'
  const w = box.offsetWidth, h = box.offsetHeight
  box.style.left = Math.max(left, Math.min(limit - w, u.left + u.width/2 - w/2)) + 'px'
  box.style.top = Math.max(54, Math.min(innerHeight - h - 8, u.top + u.height/2 - h/2)) + 'px'
}
function closeStates() { $('states').hidden = true }
$('detail').addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]')?.dataset.tab
  if (tab) return showTab(tab)
  const skill = e.target.closest('[data-kit-skill]')?.dataset.kitSkill
  if (skill) return openSkill(skill)
  if (e.target.closest('[data-states]')) return toggleStates()
  if (e.target.closest('.close')) closeDetail()
})
$('skillPop').addEventListener('click', e => { if (e.target === $('skillPop') || e.target.closest('.close')) closeSkill() })

// ---- 手札の候補 ------------------------------------------------------------
function ranked(source, { cat = '', key = '', fit = false } = {}) {
  const p = owner(source)
  const target = source === state.source ? state.draft.target : state.saved.get(source)?.target
  if (p.skills?.[0]?.sample) return findSkills(p.skills,key,source,fit ? target : null)
    .filter(s => !cat || s.category === cat)
  const fav = p.skills ? [p.skills[0].id, p.skills[1].id,
    ...CATS.filter(c => c !== p.skills[0].category).map(c => p.skills.find(s => s.category === c)?.id).filter(Boolean)]
    : favorites[p.name] ?? []
  const score = s => (target && accepts(source, target, s) ? 100 : 0) + (fav.includes(s.id) ? 30 - fav.indexOf(s.id) : 0) +
    (recent.includes(s.id) ? 8 - recent.indexOf(s.id) : 0)
  return findSkills(p.skills ?? list, key, source, fit ? target : null)
    .filter(s => cat === '★' ? fav.includes(s.id) : !cat || s.category === cat)
    .sort((a,b) => score(b) - score(a))
}
function tabs(name, current) {
  return '<div class="tabs" role="tablist">' + ['', ...CATS, '★'].map(c => '<button role="tab" data-' + name + '="' + c +
    '" data-category="' + c + '" aria-selected="' + (c === current) + '">' + (c || '全') + '</button>').join('') + '</div>'
}
function mini(s) {
  const short = state.shortage(s)
  const long = TRIAL && [...s.name].length > 8
  return '<button class="mini' + (long ? ' long-name' : '') + (s.id === state.draft.skill?.id ? ' pick' : '') + '" data-skill="' + s.id + '" data-category="' + s.category +
    '" aria-disabled="' + !!short + '" aria-label="' + esc(s.name + '　' + s.category + '　' + scopeName[s.scope] + '　' + cost(s)) +
    '"><span class="band"><em>' + s.category + '</em>' + kinds(s) + '</span>' + art(s.art) + '<b>' + esc(s.name) + '</b><strong' + powerAttrs(s) + '>' +
    (s.scope === 'none' ? '―' : s.min + '–' + s.max) + '</strong><small>' + scopeName[s.scope] + '<i>' + (short || cost(s)) + '</i></small></button>'
}
function chip(s, source, extra = '') {
  const short = source === state.source ? state.shortage(s) : ''
  return '<button class="chip' + extra + '" data-skill="' + s.id + '" data-source="' + source + '" data-category="' + s.category +
    '" aria-disabled="' + !!short + '"><i></i><b>' + esc(s.name) + '</b><span>' + (s.scope === 'none' ? '―' : s.min + '–' + s.max) + '<small>' + (short || cost(s)) + '</small></span></button>'
}

// ---- 扇 ----------------------------------------------------------------
let quick = null
function quickMode(kind) {
  quick = quick?.kind === kind || !kind ? null : {kind,index:0}
  for (const [i,b] of [...document.querySelectorAll('#dock button')].slice(0,2).entries())
    b.setAttribute('aria-pressed',String(quick?.kind === (i ? 'item' : 'instant')))
  if (kind) {
    unzoom()
    closeLibrary()
    closeDetail(false)
  }
  if (kind || $('tray').querySelector('.quick-list')) fan()
}

function quickCards(p) {
  const {kind,index} = quick, list = supplies[kind], selected = list[index]
  const free = state.available(p)-Math.max(state.saved.get(state.source)?.skill.cost ?? 0,state.draft.skill?.cost ?? 0)
  const {reason,after} = previewNow(p,selected,free)
  const panel = $('tray').querySelector('.fan')
  panel.className = 'quick-list'
  panel.innerHTML = '<nav><b>'+(kind === 'instant' ? '即時発動　／　各ラウンド1回' : '所持アイテム')+
    '</b><button id="backHand">手札へ戻る</button></nav><div class="quick-row">'+
    list.map((a,i) => '<button class="supply" aria-pressed="'+(index===i)+'" data-supply="'+i+'">'+
      art(a.art)+'<b>'+a.name+'</b><span>'+a.key.toUpperCase()+' ＋'+a.value+'</span><small>'+
      (a.cost ? 'MP '+a.cost : '残り '+p[a.stock]+' 個')+'</small></button>').join('')+
    '<section><b>'+p.name+'　／　'+selected.name+'</b><span>'+(reason || selected.key.toUpperCase()+'　'+
      p[selected.key]+' → '+after)+'</span><button class="gold" id="useNow" '+(reason?'disabled':'')+'>'+
      (selected.cost ? '発動する' : '使用する')+'</button></section></div>'
  $('backHand').onclick = () => quickMode(null)
  panel.querySelectorAll('[data-supply]').forEach((b,i) => { b.onclick = () => { quick.index=i; fan() } })
  $('useNow').onclick = () => {
    if (!useNow(p,kind,free,index)) return
    const note = p.name+'　'+selected.name+'を使用'
    say(note)
    units[people.indexOf(p)].querySelector('.hp').outerHTML = gauge('hp',p.hp,p.max)
    render(note)
  }
}

function fan() {
  const p = owner(state.source)
  const found = ranked(state.source, { cat: view.fanCat, key: view.fanKey })
  const pages = Math.max(1, Math.ceil(found.length/fanSize))
  view.fanPage = Math.min(view.fanPage, pages - 1)
  const shown = found.slice(view.fanPage*fanSize, (view.fanPage + 1)*fanSize)
  const plans = p.slots.map(id => '<button class="pip' + (id === state.source ? ' on' : '') + (state.saved.has(id) ? ' done' : '') +
    '" data-pick-slot="' + id + '">' + (id === 'X' ? '◎' : initiative(id)) + '</button>').join('')
  $('tray').innerHTML = '<section class="actor ' + p.side + '"><div class="face"></div><div><h3>' + p.name + '</h3><div class="pips">' + plans +
    '</div><p class="purse"></p><div class="states">' + badges(p) + '</div></div></section>' +
    '<section class="fan"><nav>' + tabs('fan-cat', view.fanCat) +
    (TRIAL ? '<select id="cardTone" aria-label="手札の配色"><option value="night">夜色</option><option value="ivory">象牙色</option></select>' : '') +
    '<input type="search" id="fanKey" placeholder="技名・効果" value="' + esc(view.fanKey) +
    '"><button id="fanPrev" aria-label="前の札"' + (view.fanPage ? '' : ' disabled') + '>‹</button><span>' + (view.fanPage + 1) + ' / ' + pages +
    '</span><button id="fanNext" aria-label="次の札"' + (view.fanPage < pages - 1 ? '' : ' disabled') + '>›</button><button id="fanLibrary">書庫 ' +
    found.length + '</button></nav><div class="cards">' + (shown.map(mini).join('') || '<p>該当する技がありません</p>') + '</div></section>'
  $('tray').querySelector('.face').append(likeness(p, true))
  purse()
  if (quick) return quickCards(p)
  const cards = [...$('tray').querySelectorAll('.cards .mini')]
  const room = $('tray').querySelector('.cards').clientWidth, w = cards[0]?.offsetWidth || CARD
  // 札の幅の8割以上は見せる。収まらない分は次のページへ。
  const fit = Math.max(4, Math.min(8, Math.floor((room - w)/(TRIAL ? w + 4 : w*.8)) + 1))
  if (fit !== fanSize) { fanSize = fit; return fan() }
  if (TRIAL) {
    $('cardTone').value = document.body.dataset.tone
    $('cardTone').onchange = e => { document.body.dataset.tone = e.target.value }
  }
  const step = Math.min(w + 10, (room - w)/Math.max(1, cards.length - 1))
  cards.forEach((c,i) => {
    const k = i - (cards.length - 1)/2
    c.style.left = (room/2 + k*step - w/2) + 'px'
    c.style.setProperty('--turn', k*(TRIAL ? 1 : 1.8) + 'deg')
    c.style.setProperty('--drop', Math.abs(k)**2*.9 + 'px')
  })
  $('fanKey').oninput = e => { view.fanKey = e.target.value; view.fanPage = 0; keepFocus('fanKey', fan) }
  $('fanPrev').onclick = () => { view.fanPage--; fan() }
  $('fanNext').onclick = () => { view.fanPage++; fan() }
  $('fanLibrary').onclick = () => openLibrary()
  duel?.update()
}
function keepFocus(id, redraw) {
  const at = $(id).selectionStart
  redraw()
  $(id).focus()
  $(id).setSelectionRange(at, at)
}
function purse(preview) {
  const box = $('tray').querySelector('.purse') ?? $('book').querySelector('.purse')
  if (!box) return
  const p = owner(state.source)
  const show = key => {
    const { current, after } = state.estimate(p, key, preview)
    const max = key === 'mp' ? ' / ' + (p.maxMp ?? 40) : ''
    return '<span class="' + key + (after < 0 ? ' short' : after !== current ? ' spending' : '') + '">' + key.toUpperCase() + ' ' +
      (after < 0 ? '不足 ' + -after : after === current ? current + max : current + '→' + after) + '</span>'
  }
  box.innerHTML = 'HP ' + p.hp + ' / ' + p.max + show('mp') + show('fp')
}

// ---- 速度の鎖 --------------------------------------------------------------
function chain() {
  const order = people.flatMap(p => p.side === 'ally' ? p.slots : []).sort((a,b) => b - a)
  $('tray').innerHTML = '<div class="links" style="--count:' + order.length + '">' + order.map(id => {
    const p = owner(id), saved = state.saved.get(id), current = id === state.source
    const action = current ? state.draft : saved
    const top = ranked(id).filter(s => s.id !== action?.skill?.id).slice(0, action?.skill ? CHAIN - 1 : CHAIN)
    const head = '<button class="link-head" data-pick-slot="' + id + '"><span class="face"></span><b>' + id + '</b><small>' + p.name + '</small></button>'
    const chosen = action?.skill ? chip(action.skill, id, ' chosen' + (saved === action ? ' done' : '')) +
      '<small class="aim">' + (action.target ? '→ ' + owner(action.target).name : action.skill.scope === 'all' ? '→ 敵全体' : '対象を選ぶ') + '</small>' : ''
    return '<section class="link' + (current ? ' on' : '') + (saved ? ' done' : '') + '" data-link="' + id + '">' + head + chosen +
      top.map(s => chip(s, id)).join('') + '<button class="more" data-more="' + id + '">その他 ›</button></section>'
  }).join('') + '</div>'
  for (const face of $('tray').querySelectorAll('.link-head .face')) face.append(likeness(owner(face.closest('[data-link]').dataset.link), true))
}

// ---- 駒から開く本 ------------------------------------------------------------
function book() {
  if ($('book').hidden) return
  const p = owner(state.source)
  const found = ranked(state.source, { cat: view.bookCat, key: view.bookKey })
  const focus = view.read ?? state.draft.skill ?? found[0]
  $('book').innerHTML = '<div class="page list"><header><div class="face"></div><div><h3>' + p.name + '　<span>' + slotLabel(state.source) +
    '</span></h3><p class="purse"></p></div><button id="closeBook" aria-label="本を閉じる">×</button></header>' + tabs('book-cat', view.bookCat) +
    '<input type="search" id="bookKey" placeholder="技名・効果で探す（' + found.length + ' 技）" value="' + esc(view.bookKey) + '"><div class="rows">' +
    found.map(s => '<button class="row' + (s.id === state.draft.skill?.id ? ' pick' : '') + '" data-skill="' + s.id + '" data-category="' + s.category +
      '" aria-disabled="' + !!state.shortage(s) + '"><i></i><b>' + esc(s.name) + '</b><span>' + (s.scope === 'none' ? '―' : s.min + '–' + s.max) + '</span><small>' +
      (state.shortage(s) || cost(s)) + '</small></button>').join('') + '</div></div><div class="page reader">' + readHTML(focus) + '</div>'
  $('book').querySelector('.face').append(likeness(p, true))
  purse()
  $('closeBook').onclick = () => closeBook()
  $('bookKey').oninput = e => { view.bookKey = e.target.value; keepFocus('bookKey', book) }
}
function placeBook() {
  const box = $('book'), board = $('board')
  const unit = units[people.indexOf(owner(state.source))]
  const w = Math.min(680, board.clientWidth*.52), h = Math.min(430, board.clientHeight - 60)
  Object.assign(box.style, { width: w + 'px', height: h + 'px' })
  const left = unit.offsetLeft - 16 - w, right = unit.offsetLeft + unit.offsetWidth + 16
  const x = left >= 8 ? left : Math.min(right, board.clientWidth - w - 8)
  const y = unit.offsetTop + unit.offsetHeight/2 - h/2
  box.style.left = x + 'px'
  box.style.top = Math.max(46, Math.min(board.clientHeight - h - 8, y)) + 'px'
}
function openBook() {
  view.read = null
  $('book').hidden = false
  placeBook()
  book()
}
function closeBook() {
  $('book').hidden = true
  view.read = null
}

// ---- 書庫 ----------------------------------------------------------------
function library() {
  if ($('library').hidden) return
  const found = ranked(state.source, { cat: view.libCat, key: view.libKey, fit: view.libFit })
  const size = Math.max(4, Math.floor(($('library').clientWidth - 420)/134)*2)
  const pages = Math.max(1, Math.ceil(found.length/size))
  view.libPage = Math.min(view.libPage, pages - 1)
  $('library').innerHTML = '<header><h2>書庫</h2><span>' + owner(state.source).name + '（' + slotLabel(state.source) + '）の技　' + found.length + ' 技</span>' + tabs('lib-cat', view.libCat) +
    '<input type="search" id="libKey" placeholder="技名・ID・効果" value="' + esc(view.libKey) + '"><label><input type="checkbox" id="libFit"' +
    (view.libFit ? ' checked' : '') + '>対象に合う技だけ</label><button id="closeLibrary">閉じる</button></header><div class="shelf"><div class="cards">' +
    (found.slice(view.libPage*size, (view.libPage + 1)*size).map(mini).join('') || '<p>該当する技がありません</p>') + '</div><div class="reader">' +
    readHTML(view.read ?? state.draft.skill) + '</div></div><footer><button id="libPrev"' + (view.libPage ? '' : ' disabled') + '>‹ 前</button>' +
    (view.libPage + 1) + ' / ' + pages + '<button id="libNext"' + (view.libPage < pages - 1 ? '' : ' disabled') + '>次 ›</button></footer>'
  $('closeLibrary').onclick = () => closeLibrary()
  $('libKey').oninput = e => { view.libKey = e.target.value; view.libPage = 0; keepFocus('libKey', library) }
  $('libFit').onchange = e => { view.libFit = e.target.checked; view.libPage = 0; library() }
  duel?.update()
  $('libPrev').onclick = () => { view.libPage--; library() }
  $('libNext').onclick = () => { view.libPage++; library() }
}
function openLibrary(source = state.source) {
  if (source !== state.source) state.select(source)
  closeBook()
  view.read = null
  view.libPage = 0
  $('library').hidden = false
  render()
}
function closeLibrary() {
  $('library').hidden = true
  view.read = null
}

// ---- 宣言 ----------------------------------------------------------------
function render(message) {
  const { source, saved, draft } = state
  const { target, skill } = draft
  const confirmed = saved.get(source) === draft
  $('commit').hidden = confirmed || !state.ready()
  $('commit').textContent = saved.has(source) ? '変更を確定' : '宣言を確定'
  $('undo').hidden = !saved.has(source)
  $('clear').hidden = confirmed || (!target && !skill && !saved.has(source))
  const allies = people.flatMap(p => p.side === 'ally' ? p.slots : [])
  const planned = allies.filter(id => saved.has(id)).length
  $('progress').textContent = planned + ' / ' + allies.length
  if (TRIAL) $('planGems').innerHTML = allies.map((_,i) => i < planned ? '<i class="set"></i>' : '<i></i>').join('')
  const next = state.nextSlot()
  if (TRIAL) {
    const editing = !confirmed && !!(target || skill)
    $('resolve').disabled = !!next || editing
    $('fill').disabled = !next || editing
    $('clear').textContent = '編集を中止'
    $('clear').hidden = !editing
  }
  $('advance').hidden = !confirmed || !next
  $('advance').textContent = '次の速度 ' + (next ? initiative(next) : '') + ' ›'
  const action = [describe(source), skill?.name, target ? describe(target) : skill?.scope === 'all' ? '敵全体' : ''].filter(Boolean).join(' → ')
  const ask = document.body.classList.contains('special') ? '支援は味方の速度へ　／　広域・自身・場は札で確定' :
    lockedBy(source) ? '対象固定　'+describe(lockedBy(source))+' に応戦' :
    document.body.classList.contains('secret') ? '相手の宣言は解決まで非公開' :
    mode() === 'book' ? '味方の速度を押すと本が開きます' : '技を選び、敵の速度を押す　／　速度からドラッグでも狙える'
  $('hint').textContent = message || (confirmed ? '確定　' + action : skill && !target && !['all','self','none'].includes(skill.scope) ?
    action + (skill.scope === 'ally' ? '　―　味方の速度を押す' : '　―　対象の速度を押す') : target || skill ? action : ask)
  units.forEach((u,i) => u.classList.toggle('chosen', people[i] === owner(source)))
  for (const b of document.querySelectorAll('#units .slot')) {
    const id = b.dataset.slot
    const eligible = skill && accepts(source, id, skill)
    b.classList.toggle('active', source === id)
    b.classList.toggle('done', saved.has(id))
    b.classList.toggle('aimed', target === id || (skill?.scope === 'all' && !friendly(id)))
    b.classList.toggle('valid', !!eligible && !target && skill.scope !== 'all')
    b.classList.toggle('invalid', !!skill && !eligible && !(skill.scope === 'all' && !friendly(id)))
  }
  vitals()
  if (mode() === 'fan') fan()
  if (mode() === 'chain') chain()
  book()
  library()
  arrows()
  // 速度に触れたまま宣言が変わったら、横の札も出し直す。
  if (view.slot?.isConnected) sides(view.slot.dataset.slot, view.slot)
}
function vitals(preview) {
  people.forEach((p,i) => {
    const row = units[i].querySelector('.mp')
    const { current, after } = state.estimate(p, 'mp', preview)
    row.querySelector('i').style.setProperty('--fill', 100*Math.max(0, after)/(p.maxMp ?? 40) + '%')
    row.querySelector('i').style.setProperty('--before', 100*current/(p.maxMp ?? 40) + '%')
    row.classList.toggle('spending', after !== current)
    row.classList.toggle('short', after < 0)
    row.querySelector('span').textContent = after < 0 ? '不足' + -after : after === current ? current + '/' + (p.maxMp ?? 40) : current + '→' + after
  })
  purse(preview)
}

function arrows() {
  const board = $('board').getBoundingClientRect()
  if (!units.length) return
  const point = id => {
    const r = slotEl(id).getBoundingClientRect()
    return [r.x + r.width/2 - board.x, r.y + r.height/2 - board.y]
  }
  const radius = slotEl(people[0].slots[0]).offsetWidth/2 + 4
  const source = drag?.moving ? drag.id : state.source
  const matches = predict(state, source, drag?.moving && drag.over !== drag.id ? drag.over : null)
  const paths = []
  function draw(from, to, kind, response=false) {
    const [x,y] = point(from)
    const [u,v] = typeof to === 'string' ? point(to) : to
    if (Math.hypot(u - x, v - y) < radius*2) return
    const match = response || kind !== 'foe' && matches.has(from) && typeof to === 'string'
    const color = match ? '#ffe346' : kind === 'foe' ? '#ff9a83' : '#7de8f9'
    const dir = Math.sign(u - x) || 1
    const lift = 26 + Math.abs(u - x)*.1
    // 比較欄の直下から出る線は上に潜らせず、両端を下向きに回す。
    const below = TRIAL && Math.min(y,v) - lift < 92
    const sign = below ? 1 : -1
    const top = below ? Math.min(y,v) + 24 : Math.max(6, Math.min(y, v) - lift)
    const sx = x + dir*radius*.6, sy = y + sign*radius*.75
    const ex = u - dir*radius*.6, ey = v + sign*radius*(typeof to === 'string' ? .8 : 0)
    const cx = (sx + ex)/2
    const d = 'M' + sx + ' ' + sy + 'Q' + cx + ' ' + top + ' ' + ex + ' ' + ey
    const head = (hx, hy, deg) => '<path transform="translate(' + hx + ' ' + hy + ') rotate(' + deg + ')" d="M2 0L-16 -6 -12 0 -16 6Z" fill="' + color + '"/>'
    const link = TRIAL && typeof to === 'string' ? ' data-from="' + esc(from) + '" data-to="' + esc(to) + '"' : ''
    paths.push('<g' + link + ' class="' + kind + (match ? ' matched' : '') + '"><path d="' + d + '" stroke="#071323aa" stroke-width="6" fill="none"/>' +
      '<path class="line" d="' + d + '" stroke="' + color + '" stroke-width="' + (match ? 3.5 : kind === 'foe' ? 2 : 3) + '" fill="none"/>' +
      head(ex, ey, Math.atan2(ey - top, ex - cx)*180/Math.PI) + (match ? head(sx, sy, Math.atan2(sy - top, sx - cx)*180/Math.PI) : '') + '</g>')
  }
  function action(id, value, kind) {
    if (value.skill?.scope === 'all') {
      for (const p of people) if (p.side === 'enemy') {
        const reply = value.skill.sample && responseSlot(p,id,forecasts)
        draw(id, reply || p.slots[0], kind, !!reply)
      }
    } else if (value.target && value.target !== id) draw(id, value.target, kind)
  }
  // マッチになる敵の速度は黄色の両矢印に任せる。
  const actionOf = id => id === source && drag?.moving ? { target: drag.over } : id === state.source ? state.draft : state.saved.get(id)
  const engaged = new Set([...matches.keys()].map(id => actionOf(id)?.target))
  for (const [id,a] of live()) if (actionOf(a.target)?.skill?.scope === 'all' &&
    responseSlot(owner(id),a.target,forecasts) === id) engaged.add(id)
  for (const [id,a] of live()) if (!engaged.has(id) && (view.foes === 'all' || view.foe === id)) draw(id, a.target, 'foe')
  for (const [id,value] of state.saved) if (id !== source || (!drag?.moving && state.draft === value)) action(id, value, 'saved')
  if (drag?.moving) draw(drag.id, drag.over || [drag.x - board.x, drag.y - board.y], 'draft')
  else if (state.draft !== state.saved.get(state.source)) action(state.source, state.draft, 'draft')
  const holes = [...document.querySelectorAll('#units .slot, #units .stats')].map(b => {
    const r = b.getBoundingClientRect()
    return b.classList.contains('slot') ? '<circle cx="' + (r.x + r.width/2 - board.x) + '" cy="' + (r.y + r.height/2 - board.y) + '" r="' + (radius - 2) + '"/>' :
      '<rect x="' + (r.x - board.x) + '" y="' + (r.y - board.y) + '" width="' + r.width + '" height="' + r.height + '"/>'
  })
  $('paths').innerHTML = '<mask id="holes"><rect width="100%" height="100%" fill="white"/><g fill="black">' + holes.join('') +
    '</g></mask><g mask="url(#holes)">' + paths.join('') + '</g>'
  duel?.highlight()
}

function pick(skill, source = state.source) {
  if (source !== state.source) state.select(source)
  if (state.shortage(skill)) return
  state.pick(skill)
  unzoom()
  // 選んだ札の上ではすぐに大きな札を出し直さない。対象を押しに行く邪魔になる。
  view.quiet = skill.id
  closeBook()
  closeLibrary()
  if (state.autoReady()) return confirmAction()
  render()
}
function aim(target) {
  if (document.body.classList.contains('special') && !friendly(target)) return render('広域は札で確定　／　支援は味方の速度へ')
  if (TRIAL && friendly(target) && !document.body.classList.contains('special')) return render('敵の速度を選んでください')
  if (lockedBy(state.source) && lockedBy(state.source) !== target) {
    return render('対象固定　' + describe(lockedBy(state.source)) + ' に引き寄せられています')
  }
  const old = state.draft.skill
  state.aim(target)
  closeLibrary()
  if (state.autoReady()) return confirmAction()
  render(old && !state.draft.skill ? '対象が変わったため技を解除しました' : '')
  if (mode() === 'book' && !state.draft.skill) openBook()
}
function clickSlot(id) {
  if (!owner(id)) return
  const awaitingAlly = state.draft.skill?.scope === 'ally' && !state.draft.target
  if (friendly(id) && !awaitingAlly) {
    if (id !== state.source) state.select(id)
    view.read = null
    view.fanPage = 0
    closeLibrary()
    if (mode() === 'book') openBook()
    render()
  } else aim(id)
}
function confirmAction() {
  const { skill, target } = state.draft
  state.commit()
  say(describe(state.source) + '　' + skill.name + ' → ' + (target ? describe(target) : scopeName[skill.scope]))
  recent.splice(0, recent.length, skill.id, ...recent.filter(s => s !== skill.id).slice(0, 6))
  closeBook()
  render()
}
function say(text) {
  const row = document.createElement('p')
  row.className = 'system'
  row.textContent = text
  $('log').append(row)
  $('log').scrollTop = $('log').scrollHeight
}

// ---- ドラッグ --------------------------------------------------------------
function begin(e, id) {
  if (e.button !== 0 || !e.isPrimary) return
  drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY }
  e.currentTarget.setPointerCapture(e.pointerId)
}
function cancel() {
  if (drag?.edge) cancelAnimationFrame(drag.edge)
  drag = null
  sides()
  document.body.classList.remove('dragging')
  document.querySelector('.slot.over')?.classList.remove('over')
}
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pointer || !friendly(drag.id)) return
  if (!drag.moving && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return
  document.body.classList.add('dragging')
  Object.assign(drag, { moving: true, x: e.clientX, y: e.clientY })
  track()
  drag.edge ??= requestAnimationFrame(edge)
})
// ポインターの下の速度を狙いとして読み直す。敵の速度なら、その敵の技の札を出す。視点が動いたときも呼ぶ。
function track() {
  const el = document.elementFromPoint(drag.x, drag.y)?.closest('#units [data-slot]')
  const over = drag.over = el?.dataset.slot
  for (const b of document.querySelectorAll('#units .slot')) b.classList.toggle('over', b.dataset.slot === over)
  $('hint').textContent = over ? describe(drag.id) + '　→　' + describe(over) : '対象の速度で放す　／　Esc で中止'
  if (over && !friendly(over)) sides(over, el, drag.id)
  else sides()
  arrows()
}
// 拡大中は、見えている範囲（手札と右の欄を除く）の端から96px以内へ寄せると、その方向へ視点が動く。端に近いほど速い。
// 敵の速度が1つも見えていない間は2.5倍の速さで、敵の陣営まで素早く寄せる。
function edge() {
  if (!drag?.moving) return
  drag.edge = requestAnimationFrame(edge)
  if (cam.s <= 1) return
  const r = $('board').getBoundingClientRect(), right = r.left + plan.width - panel(), bottom = r.top + plan.height
  const seen = [...document.querySelectorAll('#units .enemy .slot')].some(b => {
    const s = b.getBoundingClientRect()
    return s.left >= r.left && s.right <= right && s.top >= r.top && s.bottom <= bottom
  })
  const push = d => d < EDGE ? (1 - Math.max(0, d)/EDGE)*(seen ? 24 : 60) : 0
  const before = cam.x + ',' + cam.y
  cam.x += push(drag.x - r.left) - push(right - drag.x)
  cam.y += push(drag.y - r.top) - push(bottom - drag.y)
  place()
  if (cam.x + ',' + cam.y !== before) track()
}
document.addEventListener('pointerup', e => {
  if (!drag || drag.pointer !== e.pointerId) return
  const { id, moving, over } = drag
  cancel()
  if (!moving) return clickSlot(id)
  if (!over || id === over) return render('ドラッグを中止しました')
  if (state.source !== id) state.select(id)
  aim(over)
})
document.addEventListener('pointercancel', () => { cancel(); render() })

// ---- 手札・本・書庫の共通の操作 ------------------------------------------------
function chooseTab(e) {
  const tab = e.target.closest('[role=tab]')
  if (!tab) return false
  for (const [key, attr] of [['fanCat','data-fan-cat'], ['bookCat','data-book-cat'], ['libCat','data-lib-cat']]) {
    if (tab.hasAttribute(attr)) view[key] = tab.getAttribute(attr)
  }
  view.fanPage = view.libPage = 0
  view.read = null
  render()
  return true
}
function handleClick(e) {
  if (chooseTab(e)) return
  const slot = e.target.closest('[data-pick-slot]')?.dataset.pickSlot
  if (slot) return clickSlot(slot)
  const more = e.target.closest('[data-more]')?.dataset.more
  if (more) return openLibrary(more)
  const card = e.target.closest('[data-skill]')
  if (card && card.getAttribute('aria-disabled') !== 'true') pick(skillById(card.dataset.skill), card.dataset.source ?? state.source)
}
function handleHover(e) {
  const card = e.target.closest('[data-skill]')
  const skill = card && skillById(card.dataset.skill)
  const zone = e.currentTarget
  if (TRIAL && zone === $('tray') && !card && e.target.closest('nav,.actor')) return unzoom()
  if (!card || card.dataset.skill === view.quiet) return
  view.quiet = null
  if (!skill || view.read === skill) return
  view.read = skill
  if (zone === $('tray')) {
    zoom(skill, card, card.dataset.source ?? state.source)
    vitals((card.dataset.source ?? state.source) === state.source ? skill : null)
    return
  }
  const reader = zone.querySelector('.reader')
  if (reader) reader.innerHTML = readHTML(skill)
  if (zone === $('library')) duel?.update(null,null,skill)
  vitals(skill)
}
function handleLeave(e) {
  view.quiet = null
  if (!view.read) return
  if (e.currentTarget === $('tray')) return unzoom()
  view.read = null
  vitals()
  const reader = e.currentTarget.querySelector('.reader')
  if (reader) reader.innerHTML = readHTML(state.draft.skill)
  if (e.currentTarget === $('library')) duel?.update()
}

// 札の上でホイールを回すと、大きな札の効果の行が流れる。
$('tray').addEventListener('wheel', e => {
  const prose = $('zoom').querySelector('.page-lines')
  if ($('zoom').hidden || !prose || !e.target.closest('[data-skill]')) return
  e.preventDefault()
  prose.scrollTop += e.deltaY
}, { passive: false })
for (const zone of [$('tray'), $('book'), $('library')]) {
  zone.addEventListener('click', handleClick)
  zone.addEventListener('pointerover', handleHover)
  zone.addEventListener('focusin', handleHover)
  zone.addEventListener('pointerleave', handleLeave)
}

$('commit').onclick = confirmAction
$('undo').onclick = () => { say(describe(state.source) + '　宣言を取消'); state.undo(); render() }
$('clear').onclick = () => { state.select(state.source); render() }
$('advance').onclick = () => clickSlot(state.nextSlot())
$('openLibrary').onclick = () => openLibrary()
$('lines').onclick = () => {
  const on = $('lines').getAttribute('aria-pressed') !== 'true'
  $('lines').setAttribute('aria-pressed', on)
  $('paths').style.visibility = on ? '' : 'hidden'
}
$('foeArrows').onclick = e => {
  const kind = e.target.closest('[data-foes]')?.dataset.foes
  if (!kind) return
  view.foes = kind
  for (const b of $('foeArrows').querySelectorAll('[data-foes]')) b.setAttribute('aria-checked', b.dataset.foes === kind)
  arrows()
}
$('boxes').onchange = () => document.body.classList.toggle('boxes', $('boxes').checked)
function chat(open) {
  $('chat').hidden = !open
  $('toggleChat').setAttribute('aria-expanded', open)
}
$('toggleChat').onclick = () => chat($('chat').hidden)
$('closeChat').onclick = () => chat(false)
$('modes').onclick = e => {
  const hand = e.target.closest('[data-hand]')?.dataset.hand
  if (!hand) return
  document.body.dataset.hand = hand
  for (const b of $('modes').children) b.setAttribute('aria-checked', b.dataset.hand === hand)
  closeBook()
  closeLibrary()
  unzoom()
  $('tray').replaceChildren()
  render()
  layout()
}
function party() {
  cancel()
  closeBook()
  closeLibrary()
  closeDetail(false)
  setParty(+$('allyCount').value, +$('enemyCount').value)
  let removed = 0
  for (const [id, a] of state.saved) {
    if (!owner(id) || (a.target && !owner(a.target))) { state.saved.delete(id); removed++ }
  }
  if (!owner(state.source)) state.select(people[0].slots[0])
  else if (state.draft.target && !owner(state.draft.target)) state.select(state.source)
  buildUnits()
  render(removed ? '編成変更で外れた宣言を解除しました' : '')
}
$('allyCount').onchange = $('enemyCount').onchange = party
$('count').onchange = () => {
  list = skills(+$('count').value)
  for (const [id, a] of state.saved) if (!skillById(a.skill.id)) state.saved.delete(id)
  state.select(state.source)
  view.fanPage = view.libPage = 0
  render()
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('#prep[open]')) return
  if (document.body.classList.contains('resolving')) return $('skipFilm').click()
  if (quick && !focus && $('library').hidden && !drag) return quickMode(null)
  if (drag) { cancel(); return render('ドラッグを中止しました') }
  if (!$('skillPop').hidden) return closeSkill()
  if (!$('states').hidden) return closeStates()
  if (focus) return closeDetail()
  if (!$('library').hidden) closeLibrary()
  else if (!$('book').hidden) closeBook()
  unzoom()
  render()
})
$('formation').onchange = $('size').onchange = () => { closeDetail(false); Object.assign(cam, { s: 1, x: 0, y: 0 }); layout(); render() }
$('info').onchange = () => { document.body.dataset.info = $('info').value; buildUnits(); render() }
$('trayStyle').onchange = () => { document.body.dataset.tray = $('trayStyle').value; unzoom(); $('tray').replaceChildren(); render(); layout() }
function backdrop() {
  document.body.dataset.backdrop = $('backdrop').value
  if ($('backdrop').value === 'layers') dust.start()
  else dust.stop()
  layout()
}
$('backdrop').onchange = backdrop
// 遠景と手前の影絵だけをポインターの位置で逆向きに少し動かす。
$('board').addEventListener('pointermove', e => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = $('board').getBoundingClientRect()
  $('board').style.setProperty('--px', ((e.clientX - r.left)/r.width - .5).toFixed(3))
  $('board').style.setProperty('--py', ((e.clientY - r.top)/r.height - .5).toFixed(3))
})
// 盤面の上のホイールで、ポインターの位置を中心に拡大・縮小する。
$('board').addEventListener('wheel', e => {
  if (document.body.classList.contains('resolving')) return
  if (e.target.closest('#book, #library, #chat')) return
  e.preventDefault()
  const r = $('board').getBoundingClientRect()
  zoomAt(cam.s*Math.exp(-e.deltaY*.0015), e.clientX - r.left, e.clientY - r.top)
}, { passive: false })
$('zoomIn').onclick = () => zoomAt(cam.s*1.25, plan.width/2, plan.height/2)
$('zoomOut').onclick = () => zoomAt(cam.s/1.25, plan.width/2, plan.height/2)
$('zoomFit').onclick = () => zoomAt(1, 0, 0)
// 何もない所のドラッグで視点を動かす（拡大中だけ）。動かさずに放したら、その位置の立ち絵の詳細を開く。
$('board').addEventListener('pointerdown', e => {
  if (document.body.classList.contains('resolving')) return
  if (e.button !== 0 || !e.isPrimary || e.target.closest('button, input, select, #book, #library, #chat, #context')) return
  pan = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false }
  $('board').setPointerCapture(e.pointerId)
})
$('board').addEventListener('pointermove', e => {
  if (pan?.id !== e.pointerId) return
  if (!pan.moved && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 6) return
  pan.moved = true
  $('board').classList.toggle('panning', cam.s > 1)
  Object.assign(cam, { x: pan.cx + e.clientX - pan.x, y: pan.cy + e.clientY - pan.y })
  place()
})
for (const type of ['pointerup', 'pointercancel']) $('board').addEventListener(type, e => {
  if (pan?.id !== e.pointerId) return
  const { moved } = pan
  pan = null
  $('board').classList.remove('panning')
  if (moved || type !== 'pointerup') return
  const person = portraitAt(e.clientX, e.clientY)
  if (person) openDetail(person)
  else closeStates()
})
new ResizeObserver(() => { layout(); if (mode() === 'fan') fan(); library() }).observe($('board'))

Promise.all(pictures.map(img => img.decode())).then(() => {
  $('board').style.setProperty('--ruin', 'url(' + images[0] + ')')
  if (TRIAL) return trial({ state, say, render, duel, likeness, quickMode,
    animate(people, steps, done, changes) {
      const compare = new URLSearchParams(location.search).get('v') === '17'
      if (compare && !steps[0]?.field && !changes.events.length) return playFilm(people, steps, pictures, done)
      cancelAnimationFrame(gliding)
      cancel()
      unzoom()
      closeDetail(false)
      closeLibrary()
      playFilm(people, steps, pictures, () => {
        Object.assign(cam, { s:1, x:0, y:0 })
        layout()
        done()
      }, { units, plan, cam, likeness, ...changes })
    }, redraw(data,round) {
    glossary = data
    cancel()
    closeLibrary()
    closeDetail(false)
    sides()
    $('zoom').hidden = true
    Object.assign(view, { foe:null, slot:null, read:null, quiet:null, fanKey:'', fanCat:'', fanPage:0,
      libKey:'', libCat:'', libPage:0 })
    buildUnits()
    backdrop()
    if (round.special) duel.stop()
    else duel.start(round)
    render()
  } })
  setParty(6, 6)
  buildUnits()
  backdrop()
  render()
})
