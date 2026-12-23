import { timeline, sceneAt, mix } from './scene.mjs'
import { roundTimeline, roundAt, syncRound } from './round.mjs'
import { renderer } from './stage.js'

const $ = id => document.getElementById(id)
const canvas = document.querySelector('canvas')
const modes = [...document.querySelectorAll('[data-mode]')]
const images = BOARD_IMAGES.map(src => Object.assign(new Image(), { src }))
let render, t, previous, request, mode = 'C', position = 0, playing = false, loop = false

function display(frame) {
  position = Math.min(t.end, Math.max(0, frame))
  const f = Math.floor(position)
  const mark = t.marks.findLastIndex(([, at]) => at <= f)
  $('seek').value = f
  $('position').textContent = f + ' コマ'
  $('time').textContent = (f / 60).toFixed(2) + ' / ' + (t.end / 60).toFixed(2) + ' 秒'
  Array.from($('marks').children).forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === mark)))
  const s = t.matches ? roundAt(t, f) : sceneAt(t, f)
  if (s.match) {
    const ending = s.match.kind ? '全' + s.matches.length + '戦終了' : '全4マッチ終了'
    $('pair').textContent = s.newRound ? '第2ラウンド　再整列' : s.done ? ending : s.bridge ?
      s.bridge.label + '　→　第' + (s.nextIndex + 1) + '戦' : '第' + (s.index + 1) + '戦　速度 ' + s.match.slots.filter(Boolean).join(' × ')
    if (s.match.label && !s.done) $('pair').textContent += '　' + s.match.label
  }
  render(s)
}
function stop(f = position) {
  cancelAnimationFrame(request)
  playing = false
  $('play').setAttribute('aria-pressed', 'false')
  $('play').textContent = f >= t.end ? '▶　再試写' : '▶　再生'
  display(Math.floor(f))
}
function tick(now) {
  if (!playing) return
  const next = position + Math.max(0, now - previous) * .06 * Number($('rate').value)
  previous = now
  if (next >= t.end && !loop) return stop(t.end)
  if (Math.floor(next) !== Math.floor(position)) display(next % t.end)
  else position = next
  request = requestAnimationFrame(tick)
}
function play(f = position) {
  stop(f >= t.end ? 0 : f)
  playing = true
  $('play').setAttribute('aria-pressed', 'true')
  $('play').textContent = 'Ⅱ　停止'
  previous = performance.now()
  request = requestAnimationFrame(tick)
}
function toggle() { if (playing) stop(); else play() }

// 同一の出来事を基準に案を切り替える。入場以外はコマ単位で維持。
function configure() {
  const old = t
  const multi = $('sequence').value !== 'single'
  $('singleOptions').hidden = multi
  $('pair').hidden = !multi
  $('swap').disabled = !$('enemy').checked
  $('short').disabled = mode !== 'C'
  modes.forEach(el => el.setAttribute('aria-pressed', String(el.dataset.mode === mode)))
  t = multi ? roundTimeline($('sequence').value) : timeline({ mode, enemy: $('enemy').checked, swap: $('swap').checked,
    count: $('triple').checked ? 3 : 1, short: $('short').checked })
  let f = position
  if (old && Boolean(old.matches) !== multi) f = 0
  else if (old && multi) f = syncRound(old, t, position)
  else if (old && f > old.start) {
    if (f < old.power) f = Math.round(mix(t.start, t.power, (f - old.start) / old.entry))
    else if (f >= old.last) f = t.last + f - old.last
    else f = Math.min(t.last, t.power + f - old.power)
  }
  $('length').textContent = multi ? ((t.end / 60).toFixed(1) + ' 秒　／　' +
    (t.reform ? '次ラウンドで再整列' : t.style === 'reset' ? '全景を経由' : '毎回全景より ' + ((roundTimeline('reset').end - t.end) / 60).toFixed(1) + ' 秒短縮')) :
    '入場 ' + (t.entry / 60).toFixed(1) + ' 秒　／　' +
    (t.entry === 30 ? '基準の尺' : '基準 ＋1.3 秒')
  $('seek').max = t.end
  $('marks').replaceChildren(...t.marks.map(([name, at]) => {
    const b = document.createElement('button')
    b.dataset.point = b.textContent = name
    b.onclick = () => stop(at)
    return b
  }))
  if (playing) play(f)
  else stop(f)
}

function cinema(on) {
  document.body.classList.toggle('cinema', on)
  if (on) play(0)
}
function init() {
  render = renderer(canvas, images)
  configure()
  for (const el of modes) el.onclick = () => {
    mode = el.dataset.mode
    if (mode !== 'C') $('sequence').value = 'single'
    configure()
  }
  $('sequence').onchange = () => {
    if ($('sequence').value !== 'single') mode = 'C'
    configure()
    $('sequence').blur()
  }
  for (const id of ['enemy', 'swap', 'triple', 'short']) $(id).onchange = configure
  $('play').onclick = canvas.onclick = toggle
  $('restart').onclick = () => play(0)
  $('prev').onclick = () => stop(position - 1)
  $('next').onclick = () => stop(position + 1)
  $('seek').oninput = () => stop(Number($('seek').value))
  $('loop').onclick = () => $('loop').setAttribute('aria-pressed', String(loop = !loop))
  $('cinema').onclick = () => cinema(true)
  $('leave').onclick = () => cinema(false)
  let hide
  document.onpointermove = () => {
    if (!document.body.classList.contains('cinema')) return
    document.body.classList.add('show')
    clearTimeout(hide)
    hide = setTimeout(() => document.body.classList.remove('show'), 1100)
  }
  document.onkeydown = e => {
    if (e.code === 'Escape') return cinema(false)
    if (e.target.tagName === 'SELECT' || e.altKey || e.ctrlKey || e.metaKey) return
    const actions = { Space: toggle, ArrowLeft: () => stop(position - 1), ArrowRight: () => stop(position + 1),
      Home: () => stop(0), End: () => stop(t.end), KeyF: () => cinema(true) }
    if (!actions[e.code]) return
    e.preventDefault()
    if (!(e.repeat && e.code === 'Space')) actions[e.code]()
  }
  document.onvisibilitychange = () => { if (document.hidden) stop() }
  $('notice').hidden = true
  document.body.dataset.ready = 'true'
}
Promise.all(images.map(img => img.decode())).then(init).catch(error => {
  $('notice').textContent = '準備できませんでした。' + error.message
  throw error
})
