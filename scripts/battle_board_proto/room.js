import { roundTimeline, roundAt } from './round.mjs'
import { renderer } from './stage.js'

const $ = id => document.getElementById(id)
const timeline = roundTimeline('responses')

export function logLine(text, kind = 'system') {
  const row = document.createElement('p')
  row.className = kind
  if (kind === 'say') {
    const who = document.createElement('b')
    who.textContent = '自分'
    row.append(who)
  }
  row.append(text)
  $('log').append(row)
  $('log').scrollTop = $('log').scrollHeight
}

export function room(images, refresh) {
  const root = document.body
  let savedChat, request, draw, start, frame = 0
  const inBattle = () => !$('resolution').hidden
  const art = images.map(src => Object.assign(new Image(),{src}))
  const ready = Promise.all(art.map(img => img.decode()))
  function chat(open) {
    $('chat').hidden = !open
    $('toggleChat').setAttribute('aria-expanded',open)
    $('toggleChat').textContent = open ? 'チャット　›' : 'チャット　‹'
    if (!inBattle()) refresh()
  }
  $('toggleChat').onclick = () => chat($('chat').hidden)
  $('collapse').onclick = () => chat(false)
  $('filters').onclick = e => {
    if (!e.target.dataset.kind) return
    $('log').dataset.filter = e.target.dataset.kind
    for (const b of $('filters').children) b.setAttribute('aria-pressed',b === e.target)
  }
  $('say').onsubmit = e => {
    e.preventDefault()
    const text = $('compose').value.trim()
    if (text) logLine(text,'say')
    $('compose').value = ''
  }
  $('lines').onclick = () => {
    $('paths').style.visibility = $('lines').getAttribute('aria-pressed') === 'true' ? 'hidden' : ''
    $('lines').setAttribute('aria-pressed',!$('paths').style.visibility)
  }
  function stop() {
    cancelAnimationFrame(request)
    request = null
    $('pause').textContent = frame >= timeline.end ? 'もう一度' : '再生'
  }
  function paint(f) {
    frame = Math.min(timeline.end,Math.floor(f))
    $('frame').value = frame
    draw(roundAt(timeline,frame))
  }
  function tick(now) {
    paint(Math.max(0,now-start)*.06)
    if (frame >= timeline.end) return stop()
    request = requestAnimationFrame(tick)
  }
  function play() {
    if (frame >= timeline.end) frame = 0
    $('pause').textContent = '一時停止'
    start = performance.now()-frame/.06
    tick(performance.now())
  }
  $('frame').max = timeline.end
  $('frame').oninput = () => { paint(+$('frame').value); stop() }
  $('pause').onclick = $('resolution').querySelector('canvas').onclick = () => request ? stop() : play()
  $('phaseSwitch').onclick = $('watch').onclick = async () => {
    await ready
    const entering = !inBattle()
    if (entering) savedChat = !$('chat').hidden
    $('resolution').hidden = !entering
    root.classList.toggle('resolving',entering)
    $('phaseSwitch').textContent = entering ? '‹　宣言に戻る' : '▶　解決を試写'
    $('phaseName').textContent = entering ? '戦闘解決　／　試写' : '行動宣言'
    chat(entering ? false : savedChat)
    if (!entering) return stop()
    draw ??= renderer($('resolution').querySelector('canvas'),art)
    frame = 0
    play()
  }
  chat(innerWidth >= 1220)
}
