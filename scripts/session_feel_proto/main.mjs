/* global IMAGES, SOUNDS */
import { advance, fold, glide, locate, readingTime, span } from './core.mjs'
import { KIND, loadArt } from './art.mjs'
import { find, measure, paint, REACTS, REACT_TIME } from './stage.mjs'
import * as C from './clips.mjs'
import * as H from './hollow.mjs'
import { chapters, CLUE, foes, HITS, initial, POOL, RELIC, RUN, SKILLS, tier1, tier2, tour } from './story.mjs'
import { flat } from './flat.mjs'
import { play as sound } from './sound.mjs'

const $ = id => document.getElementById(id), stage = $('stage'), c = stage.getContext('2d')
const query = new URLSearchParams(location.search)
const prefs = { role: 'gm', me: 'mirei', fx: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'soft' : 'normal', now: false, sound: false, rate: 1 }
const FX = { soft: 0, normal: 1, bold: 1.7 }
let images, state = initial(), queue = [], clip = null, t = 0, reacts = [], picked = 'mirei', hover
let talks = [], idle = 0, pressed = null, running = null, saved = null, draft = { skill: '鑑定', target: 9, hidden: false }
let line = null, T = 0, playing = false, seenClip = null, last = performance.now(), ambient = 0

// ---- 進行 ----
export function run(...clips) {
  if (line) { state = structuredClone(locate(line, T).state); line = null }
  // 操作は待たせない。流れている演出は結果まで進めて、次を始める。
  while (clip || queue.length) finish()
  running = pressed; queue = clips; next()
}
// 答えのないまま場面が替わった依頼は、取り消しとして記録に残す。
function step(s, k) { const n = advance(s, k); if (s.ask && !n.ask && !n.roll) n.log.push(['sys', '判定依頼を取り消し']); return n }
function next() {
  // 前の演出で対象が消えた操作は null を返すので、飛ばして次を見る。
  clip = null; t = 0
  while (queue.length && !clip) {
    const make = queue.shift()
    clip = typeof make === 'function' ? make(state) : make
    if (clip && prefs.now) { state = step(state, clip); clip = null }
  }
  panel(); logs()
}
function finish() { if (clip) state = step(state, clip); clip = null; next() }
function skip() { if (line) { const { entry } = locate(line, T); T = Math.min(line.end, T < entry.turn - .05 ? entry.turn : entry.end + .001) } else if (clip) finish() }
function tourStart(at = 0) { if (!line && state.log.length) { while (clip || queue.length) finish(); saved = state } talks = []; line ??= fold(initial(), tour); T = at; playing = true; queue = []; clip = null; reacts = []; panel(); logs() }
function tourStop() { if (!line) return; state = structuredClone(locate(line, T).state); line = null; playing = false; panel(); logs() }

function options() {
  const calm = prefs.fx === 'soft'
  return { fx: FX[prefs.fx], calm, time: calm ? 0 : line ? T : ambient, reacts, gm: prefs.role === 'gm', talks: talks.map(q => ({ ...q, p: span(q.t, 0, C.talkTime(q.text)), alpha: 1 - glide(q.t, life(q) - .4, life(q)) })) }
}
function draw() {
  const box = stage.parentElement, w = box.clientWidth, h = box.clientHeight, dpr = Math.min(2, devicePixelRatio || 1)
  if (stage.width !== Math.round(w*dpr) || stage.height !== Math.round(h*dpr)) { stage.width = Math.round(w*dpr); stage.height = Math.round(h*dpr) }
  const now = line ? locate(line, T) : { state, clip, t }
  if (prefs.now) flat(c, images, w, h, dpr, now.state)
  else paint(c, images, w, h, dpr, hover === undefined || now.state.screen !== 'map' ? now.state : { ...now.state, map: { ...now.state.map, hover } }, now.clip, now.t, options())
  return now
}
let shownEntry
function tick(time) {
  requestAnimationFrame(tick)
  const d = Math.min(.1, (time - last)/1000)*prefs.rate; last = time; ambient += d
  if (line && playing) { T = Math.min(line.end, T + d); if (T >= line.end) playing = false }
  if (!line && clip) { const before = t; t += d; ring(clip, before, t); if (t >= clip.dur) { const quiet = clip.quiet; state = step(state, clip); clip = null; if (!quiet) next() } }
  idle = !line && !clip && state.speech ? idle + d : 0
  if (idle > 2 + readingTime(state.speech?.text ?? '')) { clip = C.rest(); t = 0 }
  talks = talks.map(q => ({ ...q, t: q.t + d })).filter(q => q.t < life(q))
  reacts = reacts.map(r => ({ ...r, t: r.t + d })).filter(r => r.t < REACT_TIME)
  const now = draw()
  if (line) {
    if (now.clip && playing) { if (seenClip !== now.clip) seenClip = now.clip; ring(now.clip, now.t - d, now.t) }
    $('seek').value = T/line.end; $('clock').textContent = clock(T) + ' / ' + clock(line.end)
    const key = now.entry.start + (now.clip ? 'a' : 'b')
    if (key !== shownEntry) { shownEntry = key; logs(); marks() }
  }
  $('play').textContent = playing ? '一時停止' : '再生'
}
const life = q => C.talkTime(q.text) + readingTime(q.text)
const clock = s => Math.floor(s/60) + ':' + String(Math.floor(s%60)).padStart(2, '0')
const ring = (k, a, b) => { if (prefs.sound) for (const [at, name] of k.sounds ?? []) if (a <= at && at < b) sound(name, SOUNDS) }

// ---- 記録 ----
const esc = s => String(s).replace(/[&<>]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[x])
function logs() {
  const s = line ? locate(line, T).state : state, who = id => { const p = [...initial().people, ...foes].find(x => x.id === id); return '<b style="--c:' + p.color + '">' + p.name + '</b>' }
  $('log').innerHTML = s.log.map(row => {
    const [kind, ...x] = row
    if (kind === 'say') return '<p>' + who(x[0]) + esc(x[1]) + '</p>'
    if (kind === 'gm') return '<p class="gm">' + esc(x[0]) + '</p>'
    if (kind === 'dice') { const r = x[2]; return '<p class="dice">' + who(x[0]) + x[1] + '判定　' + r.dice.join('＋') + '＋Lv' + r.level + ' ＝ <strong>' + r.total + '</strong>' + (x[3] && prefs.role !== 'gm' ? '' : '（目標 ' + r.target + (x[3] ? '・非公開' : '') + '）' + '<span>' + (r.success ? '成功' : '失敗') + '</span>') + '</p>' }
    if (kind === 'clue') return '<p class="clue">手がかり「' + esc(x[0]) + '」を共有</p>'
    if (kind === 'relic') return '<p class="clue">淵遺物「' + esc(x[0]) + '」を入手（魔力負荷 ＋' + x[1] + '）</p>'
    if (kind === 'hit') return '<p class="dice">' + who(x[0]) + '【' + x[1] + '】' + x[3].map(b => b.power).join('・') + ' ダメージ → ' + who(x[2]) + (x[3].at(-1).hp ? '' : '戦闘不能') + '</p>'
    if (kind === 'pin') return '<p>' + who(x[0]) + 'が道を推薦</p>'
    if (kind === 'spot') return '<p class="sys">演出：注目（' + who(x[0]) + '）</p>'
    return '<p class="sys">' + esc(x[0]) + '</p>'
  }).join('')
  $('log').scrollTop = 1e6
}

// ---- 操作 ----
const button = (label, act, cls = '', attrs = '') => '<button type="button" data-act="' + act + '" class="' + cls + (clip && act === running ? ' busy' : '') + '" ' + attrs + '>' + label + '</button>'
const chips = () => '<div class="chips" role="group" aria-label="人物">' + state.people.map(p => button('<i style="--c:' + p.color + '"></i>' + p.name, 'pick:' + p.id, picked === p.id ? 'on' : '', 'aria-pressed="' + (picked === p.id) + '"')).join('') + '</div>'
const block = (title, body) => '<section><h3>' + title + '</h3>' + body + '</section>'
const row = (...x) => '<div class="row">' + x.join('') + '</div>'
const d6 = () => 1 + Math.floor(Math.random()*6)

function panel() {
  const gm = prefs.role === 'gm', out = [], s = state
  if ($('skill')) draft = form()
  document.body.dataset.theme = s.mode === 'hollow' || s.screen !== 'stage' ? 'abyss' : 'night'
  document.body.classList.toggle('touring', !!line)
  if (line) { $('panel').innerHTML = block('通し再生中', '<p>下の帯で好きな時刻へ移動できます。</p>' + row(button('ここから自分で操作', 'takeover', 'go'), ...(saved ? [button('操作中の場面へ戻る', 'resume')] : []))); return }
  const mine = s.ask && (gm || s.ask.ids.includes(prefs.me))
  if (clip?.name === '判定') { $('panel').innerHTML = block('判定中', row(button('結果へ', 'skip', 'big'))); return }
  if (s.ask) {
    const names = s.ask.ids.map(id => find(s, id).name).join('・'), lv = s.ask.ids.length === 1 ? '2d6 ＋ Lv' + s.ask.level : '2d6 ＋ 各自のLv'
    out.push(block('判定', '<p class="lead">' + names + '　<b>' + s.ask.skill + '</b><br>' + lv + (s.ask.hidden && !gm ? '　目標は非公開' : '　目標 ' + s.ask.target + (s.ask.hidden ? '（非公開）' : '')) + '</p>' + (mine ? row(button('振る', 'roll', 'go big')) : '<p>' + names + ' の判定を待っています</p>') + (gm ? row(button('依頼を取り消す', 'unask')) : '')))
  }
  if (s.mode === 'battle') {
    const k = ['light', 'heavy'].find(q => s.foes.some(f => f.id === HITS[q].to)), by = k && find(s, HITS[k].by).name
    out.push(block(k ? '手番：' + by : '戦闘', row(!k ? gm ? button('戦闘を終える', 'victory', 'go') : '<p>GM の進行を待っています。</p>' : gm || HITS[k].by === prefs.me ? button(HITS[k].skill + '（' + HITS[k].dice.length + '打）', 'hit:' + k, 'go') : '<p>' + by + ' の行動を待っています。</p>')))
  }
  else if (s.screen === 'map') {
    const options = H.nextNodes(s.map)
    out.push(block('次のマス', options.length ? '<div class="paths">' + options.map(([i, n]) => row(button(KIND[n.k] + 'へ降りる', 'down:' + i, 'go', 'data-node="' + i + '"' + (gm ? '' : ' disabled')), button('推薦', 'pin:' + i, '', 'aria-label="' + KIND[n.k] + 'を推薦"'))).join('') + '</div>' + (gm ? '' : '<p>進む道はホストが決めます。推薦ピンで意見を出せます。</p>') : '<p>この試作の地図はここまでです。</p>'))
    if (gm) out.push(block('場面の試写', row(button('次の層へ', 'tier', '', s.map.tier === 2 ? 'disabled' : ''), button('遠征の記録', 'end'))))
  } else if (s.mode === 'hollow' && s.screen === 'stage') {
    const reward = s.roll?.results[0].success, fight = ['battle', 'elite', 'boss'].includes(s.event)
    if (s.event === 'pool' && !s.chosen) out.push(block('選択', '<div class="paths">' + POOL.choices.map((q, i) => button('<span>' + q.label + '</span><small>' + (q.skill ? q.skill + '・難易度 ' + q.target : '判定なし') + '</small>', 'choice:' + i, 'choice')).join('') + '</div>'))
    if (fight) out.push(gm ? block('進行', row(button('戦闘突入', 'ambush', 'warn'))) : '<p>GM の進行を待っています。</p>')
    if (['chest', 'camp', 'shop', 'town'].includes(s.event)) out.push('<p>' + KIND[s.event] + 'の中身は、この試作の対象外です。</p>')
    if (reward) out.push(block('結果', row(button('淵遺物を受け取る', 'relic', 'go'))))
    // 受け取っていない遺物・選んでいない場面を残したまま戻さない。
    if (!fight && !reward && !s.ask && (s.event !== 'pool' || s.chosen)) out.push(gm ? row(button('地図へ戻る', 'back', 'go')) : '<p>地図へはホストが戻します。</p>')
  } else if (s.screen === 'end') out.push(block('遠征の記録', row(button('もう一度見る', 'end'), button('宿場町へ戻る', 'reset', 'go'))))
  if (s.mode === 'explore' && s.screen === 'stage') {
    if (gm) {
      if (s.card) out.push(row(button('手がかりを閉じる', 'close', 'go')))
      if (!s.ask) out.push(block('判定依頼', chips() + '<div class="form"><label>技能<select id="skill">' + SKILLS.map(k => '<option' + (k === draft.skill ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label><label>目標<input id="target" type="number" min="2" max="20" value="' + draft.target + '"></label><label class="check"><input id="hidden" type="checkbox"' + (draft.hidden ? ' checked' : '') + '>非公開</label></div>' + row(button('依頼', 'ask', 'go'), button('全員に依頼', 'askall'))))
      out.push(block('場面', row(...Object.entries(C.PLACES).map(([k, [name]]) => button(name, 'scene:' + k, '', s.place[0] === k ? 'disabled' : '')))))
      out.push(block('演出', row(button('震動', 'quake'), button(s.dark ? '明転' : '暗転', 'dark'), button('注目', 'spot'), button('手がかり', 'clue'))))
      out.push(block('進行', row(button('戦闘突入', 'ambush', 'warn'), button('ホロウの地図', 'map'))))
    }
  }
  if (!gm && s.screen === 'stage') out.push(block('リアクション', '<div class="reacts">' + Object.entries(REACTS).map(([k, name], i) => button(name, 'react:' + k, '', 'title="' + (i + 1) + ' キー"')).join('') + '</div>'))
  // 描き直しても、使っていた操作の続きから触れるようにする。
  const focus = document.activeElement?.dataset?.act, inPanel = $('panel').contains(document.activeElement)
  $('panel').innerHTML = out.join('') || '<p>GM の進行を待っています。</p>'
  if (inPanel) ($('panel').querySelector('[data-act="' + focus + '"]:enabled') ?? $('panel').querySelector('.go:enabled') ?? $('panel').querySelector('button:enabled'))?.focus()
  const speaker = $('speaker').value
  $('speaker').innerHTML = (gm ? '<option value="">語り（GM）</option>' : '') + s.people.filter(p => gm || p.id === prefs.me).map(p => '<option value="' + p.id + '">' + p.name + '</option>').join('')
  if ([...$('speaker').options].some(q => q.value === speaker)) $('speaker').value = speaker
}
const acts = {
  pick: id => { picked = id; panel() }, skip, roll: () => run(s => s.ask && C.roll(s, s.ask.ids.map(() => [d6(), d6()]))),
  unask: () => { state.ask = null; state.chosen = false; state.log.push(['sys', '判定依頼を取り消し']); panel(); logs() }, close: () => { state.card = null; panel() },
  ask: () => request([picked]), askall: () => request(state.people.map(p => p.id)),
  scene: k => run(C.scene([k])), quake: () => run(C.quake()), dark: () => run(C.darken(!state.dark)), spot: () => run(C.spotlight(picked)),
  clue: () => run(C.clue(...CLUE)), ambush: () => run(state.mode === 'hollow' ? C.ambush(foes, state.map.floor + 'F　' + KIND[state.event]) : C.ambush(foes)), hit: k => run(s => s.foes.some(f => f.id === HITS[k].to) && C.strike(s, HITS[k])), victory: () => run(C.victory()),
  map: () => run(H.enterMap(tier1, '入穴 3F に到着')), down: i => run(s => s.screen === 'map' && H.descend(s, +i), ...(state.map.rows[state.map.floor - state.map.first + 1].nodes[i].k === 'pool' ? [C.tell(POOL.text)] : [])),
  pin: i => run(H.pin(prefs.role === 'gm' ? picked : prefs.me, (state.map.floor + 1) + ':' + i)),
  choice: i => { const q = POOL.choices[i]; state.chosen = true; q.skill ? run(s => C.ask(s, { ids: [prefs.role === 'gm' ? picked : prefs.me], skill: q.skill, target: q.target })) : run(i === '2' ? C.tell('書き留めた言葉は、まだ誰も知らない地名だった。') : H.backToMap()) },
  relic: () => run(s => H.relic(s, RELIC)), back: () => run(H.backToMap()), tier: () => run(s => H.nextTier(s, tier2)), end: () => run(H.expeditionEnd(RUN)),
  reset: () => { state = initial(); run(C.scene(['inn'])) }, react: kind => react(prefs.me, kind), takeover: tourStop,
  resume: () => { state = saved; saved = line = null; playing = false; panel(); logs() },
}
const request = ids => { const q = { ids, ...form() }; run(s => C.ask(s, q)) }
const form = () => ({ skill: $('skill').value, target: Math.max(2, Math.min(20, +$('target').value || 9)), hidden: $('hidden').checked })
function react(id, kind) { reacts = [...reacts.filter(r => r.id !== id), { id, kind, t: 0 }] }
$('panel').onclick = e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const act = b.dataset.act, [name, arg] = act.split(':'); if (clip && act === running) return; pressed = act; acts[name](arg); pressed = null }
$('panel').onpointerover = $('panel').onfocusin = e => { const n = e.target.closest('[data-node]'); hover = n ? +n.dataset.node : undefined }
$('panel').onpointerleave = () => { hover = undefined }
$('talk').onsubmit = e => {
  e.preventDefault(); const value = $('words').value.trim(); if (!value) return
  if (line) tourStop()
  $('words').value = ''; const id = $('speaker').value
  const s = state, talking = clip && ['発言', '語り', '余韻'].includes(clip.name)
  // 舞台が空いていれば人物へ寄る。攻撃・判定・地図の途中なら、進行を止めずに重ねる。
  if (prefs.now || (s.screen === 'stage' && s.mode !== 'battle' && !s.ask && !s.card && !(s.mode === 'hollow' && s.roll) && (!clip || talking) && !queue.length)) {
    if (clip && talking) finish()
    if (id && state.speech && state.speech.id !== id) say({ ...state.speech, t: C.talkTime(state.speech.text) })
    talks = talks.filter(q => q.id !== id); run(id ? C.speak(id, value) : C.tell(value))
  } else { say({ id, text: value, t: 0 }); state.log.push(id ? ['say', id, value] : ['gm', value]); logs() }
}
const say = q => { talks = [...talks.filter(x => x.id !== q.id), q] }
stage.onclick = e => {
  if (line) return playing ? (playing = false) : (playing = true)
  if (clip) return skip()
  const box = stage.getBoundingClientRect(), V = measure(box.width, box.height), x = (e.clientX - box.left)/V.s - V.w/2, y = (e.clientY - box.top)/V.s - V.floor
  if (state.card) { state.card = null; return panel() }
  if (state.screen === 'map') { if (prefs.role !== 'gm') return; const hit = H.nextNodes(state.map).find(([, n]) => Math.hypot(x - H.nodeX(n), y + V.floor*.5 - 148) < 46); if (hit) acts.down(hit[0]); return }
  const p = state.people.find(a => Math.abs(x - a.x) < a.h*.36 && y < a.y + 36 && y > a.y - a.h)
  if (p && prefs.role === 'gm') { picked = p.id; panel() }
}
document.onkeydown = e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); line ? (playing = !playing) : skip() }
  if (e.key === 'Escape') skip()
  if (line && e.key === 'ArrowRight') T = Math.min(line.end, T + 2)
  if (line && e.key === 'ArrowLeft') T = Math.max(0, T - 2)
  if (!line && prefs.role === 'player' && state.screen === 'stage' && REACTS[Object.keys(REACTS)[e.key - 1]]) react(prefs.me, Object.keys(REACTS)[e.key - 1])
}

// ---- 上下の帯 ----
$('tour').onclick = () => line ? tourStop() : tourStart()
$('play').onclick = () => { if (!line) return tourStart(); if (T >= line.end) T = 0; playing = !playing }
$('skip').onclick = skip
$('seek').oninput = e => { if (!line) tourStart(); playing = false; T = e.target.value*line.end }
function marks() { const at = locate(line, T).entry, i = line.entries.indexOf(at), k = line.entries.slice(0, i + 1).findLast(q => q.chapter)?.chapter; document.querySelectorAll('[data-chapter]').forEach(b => b.setAttribute('aria-current', b.dataset.chapter === k)) }
$('chapters').innerHTML = chapters.map(([id, name]) => '<button type="button" data-chapter="' + id + '">' + name + '</button>').join('')
$('chapters').onclick = e => { const id = e.target.dataset.chapter; if (!id) return; line ??= fold(initial(), tour); tourStart(line.entries.find(q => q.chapter === id).start) }
$('role').onchange = e => { prefs.role = e.target.value; document.body.dataset.role = prefs.role; panel(); logs() }
$('fx').value = prefs.fx; $('fx').onchange = e => { prefs.fx = e.target.value }
$('rate').onchange = e => { prefs.rate = +e.target.value }
$('compare').onchange = e => { prefs.now = e.target.value === 'now'; if (prefs.now && clip) finish(); $('nowNote').hidden = !prefs.now }
$('sound').onclick = () => { prefs.sound = !prefs.sound; $('sound').setAttribute('aria-pressed', prefs.sound); $('sound').textContent = prefs.sound ? '音：入' : '音：切' }

images = await loadArt(IMAGES)
document.body.dataset.role = prefs.role
panel(); logs(); requestAnimationFrame(tick)
if (query.has('tour')) tourStart(+query.get('tour') || 0)
// 検査用。時刻を指して1枚描き、ふつうの再生と同じ経路で絵を確かめる。
window.lab = { run, prefs, get reacts() { return reacts }, get talks() { return talks }, draw(time) { line ??= fold(initial(), tour); T = time; playing = false; draw(); return locate(line, T).entry.clip.name }, get state() { return state }, get clip() { return clip }, get line() { return line }, get T() { return T },
  at(time) { line ??= fold(initial(), tour); T = time; playing = false; draw(); panel(); logs(); return locate(line, T).entry.clip.name }, end: () => (line ??= fold(initial(), tour)).end }
document.body.dataset.ready = 'yes'
