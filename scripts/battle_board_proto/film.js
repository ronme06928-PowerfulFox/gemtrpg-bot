import { critical, fallAngle } from './pieces.mjs'
import { specialFilm } from './special_film.mjs'
import { renderer } from './stage.js'
import { roundAt, roundTimeline } from './round.mjs'
import { mix, smooth, readings, reserveVisibility } from './scene.mjs'
import { footing } from './footing.mjs'
import { artOf, runner } from './arts.mjs'
import { paintFloor } from './backdrop.js'
import { distantView } from './distance.mjs'
import { frameMeter, sectionFor } from './fps.mjs'
import { fellAt } from './duel.mjs'
import { fieldChanges } from './changes.mjs'
import { speaker } from './sound.mjs'
import { roundSounds } from './sounds.mjs'

const $ = id => document.getElementById(id)
const sound = TRIAL && Object.keys(BOARD_SOUNDS).length ? speaker(BOARD_SOUNDS) : null

function recording(people, steps, homes, paced) {
  const ground = footing(homes)
  const entries = []
  for (const { film } of steps) {
    if (!film) continue
    const index = id => people.findIndex(p => p.id === id)
    const actors = film.pair.map(index)
    if (actors.includes(-1)) continue
    const sides = people[actors[0]].side === 'ally' ? [0,1] : [1,0]
    const ordered = a => sides.map(i => a[i])
    // 守りを先に宣言していても、駆け寄るのは攻める側。遠隔は立ち位置から撃つ。
    const pair = ordered(actors), boss = pair.some(k => people[k].boss)
    const {attacker,defender} = film.exchange, arts = film.arts.map(artOf)
    const run = runner([attacker.role,defender?.role],arts), lead = actors[run ?? (attacker.role === 'attack' ? 0 : 1)]
    const {move,far,before} = ground.meet(pair,lead,{ranged:run === null,boss})
    entries.push({ film, exchange:film.exchange, sides, pair, move, before, boss, far, arts:ordered(arts), slots:ordered(film.slots), names:ordered(film.skills) })
  }
  if (!entries.length) return null
  const timeline = roundTimeline('responses', { homes, entries, quickCamera:true,
    paced, max:Object.fromEntries(people.map(p => [p.id,p.max])), hp:people.map(p => p.hp), ids:people.map(p => p.id) })
  timeline.fieldCamera = true
  // カメラが引くのに合わせて元の位置へ走り、着いたら待たずに終える。
  timeline.reform = timeline.matches.at(-1).back + 46
  timeline.end = timeline.reform + 68
  return timeline
}

// 立ち絵と床は宣言時の要素をそのまま使う。演出の座標系に足元を写し、
// 再生時だけ各駒に差分を適用する。元の陣形とサーバー座標は変更しない。
function boardStage({ units, plan, cam }, dialog, people) {
  const board = $('board'), scene = $('scene')
  const w = board.clientWidth, h = board.clientHeight
  // 盤面の端まで背景を敷き、演出の中心を画面中央に合わせる。
  const fill = Math.max(document.body.clientWidth/w, document.body.clientHeight/h)
  board.style.setProperty('--fill', fill)
  const cx = w - document.body.clientWidth/(2*fill)
  const cy = h - document.body.clientHeight/(2*fill)
  const pixel = .78*Math.min(w/1200, h/675)
  const film = $('film')
  film.style.width = 1200*pixel + 'px'
  film.style.height = 675*pixel + 'px'
  film.style.left = cx - 600*pixel + 'px'
  film.style.top = cy - 337.5*pixel + 'px'
  const density = Math.max(1, pixel*fill*devicePixelRatio)
  film.width = Math.ceil(1200*density)
  film.height = Math.ceil(675*density)
  const screenX = x => cx + (x - 600)*pixel
  const screenY = y => cy + (y - 337.5)*pixel
  const homes = plan.spots.map(p => [
    600 + (p.x + p.w/2 - cx)/pixel, 337.5 + (p.y + plan.slot + p.portrait - cy)/pixel, p.portrait/pixel
  ])
  const origin = homes.map(([x,y]) => [cam.x + screenX(x)*cam.s, cam.y + screenY(y)*cam.s])
  const portraits = units.map(u => u.querySelector('.portrait'))
  const hidden = [document.querySelector('body > header'), $('dock'), $('tray'), $('units'), $('chat')]
  board.append(dialog)
  const far = scene.querySelector('.far')
  if (far) board.insertBefore(far,scene)
  paintFloor($('floor'), { width:w, height:h, places:plan.spots, tracking:true, fine:!!far })
  document.body.classList.add('resolving')
  hidden.forEach(el => { el.inert = true })
  dialog.show()
  return {
    homes,
    draw(s) {
      const start = smooth(s.f/(7))
      const z = s.camera.scale
      const scale = mix(cam.s, z, start)
      const x = mix(cam.x, screenX(0)*(1-z) + pixel*s.camera.x, start)
      const y = mix(cam.y, screenY(0)*(1-z) + pixel*s.camera.y, start)
      scene.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
      // 倒した瞬間だけ、背景を落として二人を際立たせる。
      const last = s.play?.beat.defeat && s.age >= 0 ? smooth(s.age/5)*(1-smooth((s.age-34)/30)) : 0
      scene.style.opacity = (1 - .15*s.focus)*(1 - .55*last)
      if (far) {
        const view = distantView(w,h,x,y,scale)
        far.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')'
      }
      const read = readings(s), wounds = s.age >= 0 ? s.play?.beat.wounds.filter(w => w.source !== 'barrier') ?? [] : []
      const depth = s.actors.slice().sort((a,b) => a.ground-b.ground)
      for (const a of s.actors) {
        const k = a.key, p = portraits[k], [ox,oy] = origin[k]
        const dx = (screenX(a.x) - ox)*start
        const dy = (screenY(a.y) - oy)*start
        const size = mix(homes[k][2]*cam.s, a.h, start)*pixel/p.firstElementChild.naturalHeight
        const plate = p.firstElementChild.classList.contains('plate')
        const hp = people[k].hp - (s.damageById[k] ?? 0)
        units[k].classList.toggle('low',critical(hp,people[k].max))
        const age = s.age, receiver = wounds.some(w => w.side === a.id)
        const fallen = hp<=0, down = fallen ? s.f-(s.fell?.[k] ?? -Infinity) : -1
        const brace = a.id<2 && !units[k].classList.contains('disabled') && age>=-48 && age<-12
        p.classList.toggle('braced',brace)
        const wobble = plate && receiver ? .15*Math.exp(-age/11)*Math.sin(age*.85) : 0
        const lean = (a.angle || 0)*(plate ? .56 : 1)+wobble
        const fall = smooth(down/42)
        const rotate = fallen && plate ? ' perspective(2450px) rotateX('+fallAngle(down)+'deg)' : ''
        const angle = plate ? lean : lean+fall*1.43*(a.id ? 1 : -1)
        p.style.transform = 'translate3d('+dx+'px,'+dy+'px,0) scale('+size+')'+rotate+' rotate('+angle+'rad)'
        p.style.opacity = fallen ? 1-smooth((down-30)/16)
          : s.star ? mix((1-.68*s.quiet)*s.clear[k]*reserveVisibility(a,read),1,s.star[k])
          : a.id<2 ? a.alpha : (s.backgroundAlpha ?? 1-.68*s.focus)*reserveVisibility(a,read)
        p.style.zIndex = a.id < 2 && s.focus > 0 ? (a.id === s.winner ? 31 : 30) : depth.indexOf(a)+1
        p.classList.toggle('impact', receiver && age < 9)
      }
    },
    close() {
      hidden.forEach(el => { el.inert = false })
      document.body.classList.remove('resolving')
      scene.style.opacity = ''
      if (far) {
        const lit = far.cloneNode()
        far.style.transform = ''
        scene.prepend(far)
        dusk(lit,far)
      }
      for (const [k,p] of portraits.entries()) {
        p.style.transform = p.style.opacity = p.style.zIndex = ''
        p.classList.remove('impact','braced')
        units[k].classList.toggle('low',critical(people[k].hp,people[k].max))
      }
    }
  }
}

// 演出の明るい背景を重ねたまま消し、宣言の明るさへ移す。
function dusk(lit, far) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  lit.classList.add('afterglow')
  far.after(lit)
  lit.animate([{opacity:1},{opacity:0}],{ duration:520,easing:'ease-in-out',fill:'forwards' }).onfinish = () => lit.remove()
  for (const id of ['near','motes']) $(id).animate([{opacity:0},{opacity:1}],{ duration:520 })
}

function reportFrames(rows, partial) {
  const box = $('frameStats')
  box.hidden = !rows.length
  if (!rows.length) return
  const total = rows[0]
  box.querySelector('summary').textContent = '描画計測' + (partial ? '（途中まで）' : '') +
    '　平均 ' + total.fps.toFixed(1) + ' FPS　／　95%点 ' + total.p95.toFixed(1) + ' ms　／　最長 ' + total.max.toFixed(1) + ' ms'
  box.querySelector('tbody').innerHTML = rows.map(r =>
    '<tr><td>' + r.name + '</td>' + [r.fps,r.median,r.p95,r.max].map(n => '<td>' + n.toFixed(1) + '</td>').join('') +
    '<td>' + r.slow + ' / ' + r.count + '</td></tr>').join('')
}

export function playFilm(people, steps, images, done, board) {
  const dialog = $('cinema')
  const meter = frameMeter()
  const resetClock = () => { previous = null; meter.breakChain() }
  let complete = false, skipped = false
  let stage, changes, voice
  const finish = () => {
    cancelAnimationFrame(request)
    removeEventListener('keydown',keys,true)
    document.removeEventListener('visibilitychange', resetClock)
    reportFrames(meter.summary(), !complete || skipped)
    voice?.stop(!complete)
    dialog.close()
    document.body.classList.remove('returning')
    changes?.close()
    stage?.close()
    done()
  }
  let request, previous, frame = 0, paused = false
  const keys = e => {
    if (e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return
    const press = { ArrowLeft:'prevDuel',ArrowRight:'nextDuel',' ':'pauseFilm',Escape:'skipFilm' }[e.key]
    if (!press) return
    e.preventDefault()
    $(press).click()
  }
  try {
    stage = boardStage(board, dialog, people)
    const draw = renderer($('film'), images, people, true, true)
    const special = steps[0]?.field && specialFilm(stage,people,steps,$('film'),draw.effects)
    const timeline = special || recording(people, steps, stage.homes, board.paced)
    if (!timeline) return finish()
    const fell = special ? [] : people.map(p => fellAt(timeline,p.id))
    if (board.events.length) {
      changes = fieldChanges(timeline,people,board)
      if (board.changesOnly) frame = changes.start
    }
    // 広域や編成変化だけの再生には、まだ音を付けない。
    const cues = sound && !special && !board.changesOnly && roundSounds(timeline)
    if (cues) {
      voice = sound.follow(cues)
      sound.volume(Number($('filmSound').value))
      $('filmSound').onchange = () => sound.volume(Number($('filmSound').value))
    }
    $('filmSound').disabled = !voice
    const matches = special ? [] : timeline.matches, top = i => i ? matches[i-1].back : 0
    const tick = now => {
      try {
        frame += Math.min(100, now - (previous ?? now)) * .06 * Number($('filmRate').value)
        previous = now
        if (frame >= timeline.end) { complete = true; return finish() }
        document.body.classList.toggle('returning', !!board.homeward && frame >= timeline.reform)
        if (special) special.draw(frame)
        else {
          const current = roundAt(timeline, frame)
          current.fell = fell
          current.guide = 1-smooth((frame-matches.at(-1).back)/20)
          const fps = !document.hidden && meter.sample(now, sectionFor(current))
          if (fps) $('liveFps').textContent = Math.round(fps) + ' FPS'
          $('prevDuel').disabled = frame < 30
          $('nextDuel').disabled = current.done
          stage.draw(current)
          draw(current)
          changes?.draw(frame)
          voice?.at(frame,Number($('filmRate').value))
        }
        $('filmProgress').value = frame / timeline.end
        if (!paused) request = requestAnimationFrame(tick)
      } catch (error) {
        console.error(error)
        finish()
      }
    }
    $('pauseFilm').textContent = '一時停止'
    $('pauseFilm').onclick = () => {
      paused = !paused
      $('pauseFilm').textContent = paused ? '再開' : '一時停止'
      resetClock()
      voice?.pause(paused)
      if (paused) cancelAnimationFrame(request)
      else request = requestAnimationFrame(tick)
    }
    // 対決の頭へ送る。止めている間は、送った先の1枚だけを描く。
    const jump = to => {
      frame = to
      resetClock()
      if (cues) {
        voice.stop(true)
        voice = sound.follow(cues)
      }
      cancelAnimationFrame(request)
      request = requestAnimationFrame(tick)
      if (paused) voice?.pause(true)
    }
    const now = () => Math.max(0,matches.findIndex(m => frame < m.back))
    $('nextDuel').onclick = () => jump(matches[now()].back)
    // 始まってすぐなら一つ前へ、途中なら今の対決の頭へ戻る。
    $('prevDuel').onclick = () => {
      const i = frame >= matches.at(-1).back ? matches.length : now()
      jump(top(i === matches.length ? i-1 : frame-top(i) > 75 ? i : Math.max(0,i-1)))
    }
    for (const id of ['prevDuel','nextDuel']) $(id).hidden = !matches.length
    addEventListener('keydown',keys,true)
    // 次のラウンドがあれば、駒が帰る所まで送る。もう一度押すとすぐ終える。
    const skip = () => {
      if (!board.homeward || !(frame < timeline.reform)) return finish()
      skipped = true
      if (paused) $('pauseFilm').click()
      jump(timeline.reform)
    }
    $('skipFilm').onclick = skip
    dialog.oncancel = e => { e.preventDefault(); skip() }
    $('liveFps').textContent = '— FPS'
    document.addEventListener('visibilitychange', resetClock)
    request = requestAnimationFrame(tick)
  } catch (error) {
    console.error(error)
    finish()
  }
}
