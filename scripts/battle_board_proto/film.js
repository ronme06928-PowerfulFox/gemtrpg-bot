import { specialFilm } from './special_film.mjs'
import { renderer } from './stage.js'
import { roundAt, roundTimeline } from './round.mjs'
import { mix, smooth } from './scene.mjs'
import { approachPoint } from './field_camera.mjs'
import { paintFloor } from './backdrop.js'
import { distantView } from './distance.mjs'
import { frameMeter, sectionFor } from './fps.mjs'
import { fieldChanges } from './changes.mjs'

const $ = id => document.getElementById(id)

function recording(people, steps, formation, version) {
  const count = { ally:0, enemy:0 }
  const homes = formation ?? people.map(p => {
    const n = count[p.side]++, large = people.length > 4
    const x = large ? 470 - n % 3 * 176 : 342 - n * 200
    return [p.side === 'ally' ? x : 1200 - x, large ? 505 - Math.floor(n/3)*230 : 490 - n*145,
      large ? 135 : 210 - n*48]
  })
  const positions = homes.slice()
  const entries = []
  for (const { film } of steps) {
    if (!film) continue
    const index = id => people.findIndex(p => p.id === id)
    const actors = film.pair.map(index)
    if (actors.includes(-1)) continue
    const sides = people[actors[0]].side === 'ally' ? [0,1] : [1,0]
    const ordered = a => sides.map(i => a[i])
    const pair = ordered(actors), lead = index(film.lead)
    const target = pair.find(key => key !== lead)
    const [x,y] = positions[target]
    const tx = Math.max(100, Math.min(1100, x + (lead === pair[0] ? -1 : 1)*170))
    const boss = pair.some(k => people[k].boss)
    const move = formation ? approachPoint(positions,pair,lead,boss) : [lead,tx,y]
    positions[lead] = [move[1],move[2],positions[lead][2]]
    const winner = film.winner ? pair.indexOf(index(film.winner)) : null
    const label = { guard:film.damage ? '防御突破' : '防御成功', evade:film.damage ? '回避失敗' : '回避成功',
      draw:'引き分け', solo:'一方攻撃' }[film.kind]
    entries.push({ ...film, recorded:true, pair, winner, label, move, boss,
      slots:ordered(film.slots), powers:ordered(film.powers), skills:ordered(film.skills),
      hold:film.kind === 'guard' ? 14 : film.kind ? 0 : 12 })
  }
  if (!entries.length) return null
  const timeline = roundTimeline('responses', { homes, entries, quickCamera:version >= 22, quickSolo:version >= 23 })
  timeline.fieldCamera = !!formation
  return timeline
}

// 立ち絵と床は宣言時の要素をそのまま使う。演出の座標系に足元を写し、
// 再生時だけ各駒に差分を適用する。元の陣形とサーバー座標は変更しない。
function boardStage({ units, plan, cam }, dialog, people, version) {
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
  const hidden = [document.querySelector('body > header'), $('dock'), $('tray'), $('units'), $('camera'), $('context'), $('chat')]
  board.append(dialog)
  document.body.classList.toggle('smooth-play', version !== '20')
  document.body.classList.toggle('quick-camera', version >= 22)
  const far = version === '25' && scene.querySelector('.far')
  if (far) board.insertBefore(far,scene)
  paintFloor($('floor'), { width:w, height:h, places:plan.spots, tracking:true, fine:!!far })
  document.body.classList.add('resolving')
  hidden.forEach(el => { el.inert = true })
  dialog.show()
  return {
    homes,
    draw(s) {
      const start = smooth(s.f/(version >= 22 ? 7 : 46))
      const z = s.camera.scale
      const scale = mix(cam.s, z, start)
      const x = mix(cam.x, screenX(0)*(1-z) + pixel*s.camera.x, start)
      const y = mix(cam.y, screenY(0)*(1-z) + pixel*s.camera.y, start)
      scene.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
      scene.style.opacity = 1 - .15*s.focus
      if (far) {
        const view = distantView(w,h,x,y,scale)
        far.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')'
      }
      for (const a of s.actors) {
        const k = a.key, p = portraits[k], [ox,oy] = origin[k]
        const dx = (screenX(a.x) - ox)*start
        const dy = (screenY(a.y) - oy)*start
        const size = mix(homes[k][2]*cam.s, a.h, start)*pixel/p.firstElementChild.height
        p.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) rotate(' + (a.angle || 0) + 'rad) scale(' + size + ')'
        const fallen = s.damageById[k] >= people[k].hp
        p.style.opacity = (a.id < 2 ? a.alpha : s.backgroundAlpha ?? 1 - .68*s.focus) *
          (fallen ? (a.id < 2 ? s.focus : 0) : 1)
        p.style.zIndex = a.id < 2 && s.focus > 0 ? (a.id === s.winner ? 7 : 6) : ''
        p.classList.toggle('impact', a.id === 1 - s.winner && s.damage > 0 && s.age >= 0 && s.age < 9)
      }
    },
    close() {
      hidden.forEach(el => { el.inert = false })
      document.body.classList.remove('resolving')
      document.body.classList.remove('smooth-play','quick-camera')
      scene.style.opacity = ''
      if (far) {
        far.style.transform = ''
        scene.prepend(far)
      }
      for (const p of portraits) {
        p.style.transform = p.style.opacity = p.style.zIndex = ''
        p.classList.remove('impact')
      }
    }
  }
}

function reportFrames(rows, partial, version) {
  const box = $('frameStats')
  box.hidden = !rows.length
  if (!rows.length) return
  const total = rows[0]
  box.querySelector('summary').textContent = '第' + version + '回の描画計測' + (partial ? '（途中まで）' : '') +
    '　平均 ' + total.fps.toFixed(1) + ' FPS　／　95%点 ' + total.p95.toFixed(1) + ' ms　／　最長 ' + total.max.toFixed(1) + ' ms'
  box.querySelector('tbody').innerHTML = rows.map(r =>
    '<tr><td>' + r.name + '</td>' + [r.fps,r.median,r.p95,r.max].map(n => '<td>' + n.toFixed(1) + '</td>').join('') +
    '<td>' + r.slow + ' / ' + r.count + '</td></tr>').join('')
}

export function playFilm(people, steps, images, done, board) {
  const dialog = $('cinema')
  const version = board ? $('replayVersion').value : '17'
  const baseline = version === '20'
  const meter = frameMeter()
  const resetClock = () => { previous = null; meter.breakChain() }
  let complete = false
  let stage, changes
  const finish = () => {
    cancelAnimationFrame(request)
    document.removeEventListener('visibilitychange', resetClock)
    reportFrames(meter.summary(), !complete, version)
    dialog.close()
    changes?.close()
    stage?.close()
    done()
  }
  let request, previous, frame = 0, paused = false
  try {
    if (board) stage = boardStage(board, dialog, people, version)
    const draw = renderer($('film'), images, people, !!stage, Number(version))
    const special = steps[0]?.field && specialFilm(stage,people,steps,$('film'),draw.effects)
    const timeline = special || recording(people, steps, stage?.homes, version)
    if (!timeline) return finish()
    if (board?.events?.length) {
      changes = fieldChanges(timeline,people,board)
      if (board.changesOnly) frame = changes.start
    }
    const tick = now => {
      try {
        frame += Math.min(100, now - (previous ?? now)) * .06 * Number($('filmRate').value)
        previous = now
        if (frame >= timeline.end) { complete = true; return finish() }
        if (special) special.draw(frame)
        else {
          const current = roundAt(timeline, stage && !baseline ? frame : Math.floor(frame))
          const fps = !document.hidden && meter.sample(now, sectionFor(current))
          if (fps) $('liveFps').textContent = Math.round(fps) + ' FPS'
          stage?.draw(current)
          draw(current)
          changes?.draw(frame)
        }
        $('filmProgress').value = frame / timeline.end
        request = requestAnimationFrame(tick)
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
      if (paused) cancelAnimationFrame(request)
      else request = requestAnimationFrame(tick)
    }
    $('skipFilm').onclick = finish
    dialog.oncancel = e => { e.preventDefault(); finish() }
    $('liveFps').textContent = '— FPS'
    document.addEventListener('visibilitychange', resetClock)
    if (!stage) dialog.showModal()
    request = requestAnimationFrame(tick)
  } catch (error) {
    console.error(error)
    finish()
  }
}
