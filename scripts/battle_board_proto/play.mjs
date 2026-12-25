import { samples } from './exchange.mjs'
import { isSample, samplesFor } from './duel_samples.mjs'
import { setupSpecial, sumField, hidePlans, fillSpecial, resolveSpecial } from './special.mjs'
import { preparation } from './prep.mjs'
import { closeBattle, finishOpening, openRound } from './opening.mjs'
import { allies, people, owner, forecasts, installRound, lockedBy } from './declaration.mjs'

export const orders = state => [...state.saved].map(([slot, a]) => ({ slot, target:a.target, skill:a.skill.id }))

// 手動で確定した分を保ち、狙われている速度を優先して無消費の基本技で応戦する。
export function fillRemaining(state) {
  const foes = people.filter(p => p.side === 'enemy').flatMap(p => p.slots)
  const used = new Set([...state.saved.values()].map(a => a.target))
  for (const id of allies) {
    if (state.saved.has(id)) continue
    const target = lockedBy(id) ?? foes.find(f => forecasts[f]?.target === id && !used.has(f)) ??
      foes.find(f => !used.has(f)) ?? foes[0]
    state.saved.set(id, { target, skill:owner(id).skills[0] })
    used.add(target)
  }
  state.select(state.source)
}

const $ = id => document.getElementById(id)
const text = (tag, content, style = '') => Object.assign(document.createElement(tag),
  { textContent:content, className:style })

export function trial({ state, redraw, render, say, animate, duel, likeness, quickMode, layout }) {
  let round
  // 点検用。ラウンドと戦闘の終わりに、解決の記録の窓を出す。
  const review = new URLSearchParams(location.search).get('review') === '1'
  document.body.dataset.tone = new URLSearchParams(location.search).get('tone') === 'night' ? 'night' : 'ivory'
  const gems = document.createElement('span')
  gems.id = 'planGems'
  gems.setAttribute('aria-hidden','true')
  $('progress').after(gems)
  const log = $('log')
  log.replaceChildren()
  $('toggleChat').textContent = '戦闘ログ'
  $('chat').querySelector('b').textContent = '戦闘ログ・自分用メモ'
  const form = document.createElement('form')
  const memo = Object.assign(document.createElement('input'), { placeholder:'メモを残す（この試遊のみ）', maxLength:240 })
  form.append(memo, text('button','記録'))
  $('chat').append(form)
  form.onsubmit = e => {
    e.preventDefault()
    if (memo.value.trim()) say('メモ　' + memo.value.trim())
    memo.value = ''
  }
  const dock = [...document.querySelectorAll('#dock button')].slice(0,2)
  let prep
  const show = data => {
    prep?.apply(data.people)
    const preset = $('partySize').value
    if (preset === 'pieces') {
      for (const person of data.people) {
        person.picture = [null,'square','tall','none'][person.seat]
      }
    }
    if (preset === 'special') setupSpecial(data)
    if (preset === 'pvp') hidePlans(data)
    document.body.classList.toggle('special',!!data.special)
    $('diceTrial').hidden = !data.special
    document.body.classList.toggle('secret',preset === 'pvp')
    quickMode(null)
    dock.forEach((button,i) => {
      button.disabled = !data.special
      button.title = (i ? 'アイテム' : '即時発動') + (data.special ? '' : '（配置見本）')
      button.onclick = data.special ? () => quickMode(i ? 'item' : 'instant') : null
    })
    if (data.round === 1) {
      log.replaceChildren()
    }
    const order = data.order ?? data.people.flatMap(p => p.slots.map(id => [id,p.speeds[id]])).sort((a,b) => b[1]-a[1]).map(([id]) => id)
    document.body.classList.remove('settled')
    round = data
    installRound(data)
    state.saved.clear()
    state.select(people.find(p => p.side === 'ally').slots[0])
    document.querySelector('.round').textContent = '第 ' + data.round + ' ラウンド'
    say('第 ' + data.round + ' ラウンド　行動宣言')
    document.body.classList.toggle('shift',data.shift)
    redraw(data.glossary,data)
    if (!isSample(preset)) openRound({...data,order})
    if (data.shift) {
      const notice = data.round === 1 ? '試遊イベント　カイが生存した場合もラウンド末の残響で戦闘不能になります' :
        data.round === 2 ? '試遊イベント　晶霊ルチルの召喚はこのラウンドまでです' : '編成変化は終了しました'
      say(notice)
      $('hint').textContent = notice
    }
  }
  async function load(path, body, done) {
    if (document.body.inert) return
    duel.stop()
    document.body.inert = true
    $('hint').textContent = path === '/new' ? '編成を準備中…' : '行動を解決中…'
    try {
      const response = await fetch(path, { method:'POST', headers:{ 'Content-Type':'application/json' },
        body:JSON.stringify(body) })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      done(data)
    } catch (error) {
      if (round) { duel.start(round); duel.update() }
      $('hint').textContent = '試遊を更新できませんでした。' + error.message
      console.error(error)
    } finally {
      document.body.inert = false
    }
  }
  const preset = new URLSearchParams(location.search).get('party')
  if ([...$('partySize').options].some(option => option.value === preset)) $('partySize').value = preset
  if (new URLSearchParams(location.search).get('pace') === 'even') $('pace').value = 'even'
  const requested = new URLSearchParams(location.search).get('sample')
  const watch = () => {
    const id = $('sample').value
    const source = people.find(p=>p.side==='ally'), target = people.find(p=>p.side==='enemy')
    if (id === 'mass_summation') {
      const steps = people.filter(p=>p.side==='enemy').map(p=>({field:sumField(source,p,source.slots[1],round.forecasts)}))
      return animate(people,steps,()=>render(),{events:[]})
    }
    const field = {source:source.id,target:target.id,name:'流星斬',counter:id==='guard_lose'?'堅守':'鉄の斬撃',
      exchange:samples[id][0],speed:source.speeds[source.slots[0]],counterSpeed:target.speeds[target.slots[0]]}
    animate(people,[{field}],()=>render(),{events:[]})
  }
  $('watchDice').onclick = watch
  let first = true
  const start = () => load('/new', { size:['special','pvp'].includes($('partySize').value) || isSample($('partySize').value) ? 3 : $('partySize').value === 'prep' ? 'escort' :
    Number($('partySize').value) || $('partySize').value }, data => {
    prep?.destroy()
    prep = null
    $('explore').hidden = $('partySize').value !== 'prep'
    if (!$('explore').hidden) {
      prep = preparation(data.people, likeness, () => show(data))
      return
    }
    const duels = isSample($('partySize').value)
    if (duels) for (const p of data.people) p.hp = p.max = 120
    show(data)
    if (duels) requestAnimationFrame(() => results({ steps:samplesFor(data.people,$('partySize').value), changes:[], next:null, result:'in_progress', events:[] }))
    if (first && data.special && [...$('sample').options].some(o=>o.value===requested)) {
      $('sample').value = requested
      requestAnimationFrame(watch)
    }
    first = false
  })
  const results = ({ steps, changes, next, result, events }) => {
    finishOpening()
    const verdict = { ally_win:'味方の勝利', enemy_win:'敵の勝利', draw:'引き分け', in_progress:'解決結果' }
    $('verdict').textContent = '第 ' + round.round + ' ラウンド　' + verdict[result]
    say($('verdict').textContent)
    $('steps').replaceChildren()
    for (const { kind, lines } of steps) {
      const li = document.createElement('li')
      const type = round.special ? kind : { clash:'マッチ', one_sided:'一方攻撃', skip:'不発' }[kind] ?? '処理'
      li.append(text('b', type, kind), text('strong', lines[0] || '行動なし'))
      for (const line of lines.slice(1)) li.append(text('p', line))
      $('steps').append(li)
      say(type + '　' + lines.join('　'))
    }
    for (const event of events) {
      const li = document.createElement('li')
      li.append(text('b','変化'),text('strong',event.line))
      $('steps').append(li)
      say(event.line)
    }
    $('changes').replaceChildren()
    for (const { name, before, after } of changes) {
      if (before[0] <= 0) continue
      const row = document.createElement('tr')
      row.append(text('th', name))
      after.forEach((n,i) => {
        const old = before[i]
        const cell = text('td', n === old ? n : old + ' → ')
        if (n !== old) cell.append(text('b', n, n < old ? 'loss' : 'gain'))
        row.append(cell)
      })
      $('changes').append(row)
    }
    $('continue').textContent = next ? '次のラウンドへ　›' : 'もう一度戦う'
    const proceed = () => next ? show(next) : start()
    $('continue').onclick = () => { $('report').close(); proceed() }
    let over = result !== 'in_progress'
    const report = async () => {
      if (over) {
        await closeBattle(result,people,changes,layout)
        if (!review) return
        over = false
      } else if (next && !review) return proceed()
      $('report').showModal()
      $('continue').focus()
    }
    const play = (changesOnly=false) => animate(people, steps, report,
      {events,next:next?.people ?? [],changesOnly,homeward:!!next && !review,paced:$('pace').value === 'paced'})
    $('replayChanges').hidden = !events.length
    $('replayChanges').onclick = () => { $('report').close(); play(true) }
    $('replay').hidden = !steps.some(step => step.film || step.field)
    $('replay').onclick = () => { $('report').close(); play() }
    play()
    $('report').scrollTop = 0
  }
  $('report').oncancel = e => e.preventDefault()
  $('partySize').onchange = $('restart').onclick = start
  $('fill').onclick = () => {
    if (round.special) {
      fillSpecial(state,allies,owner)
      return render('特殊宣言の見本を補完しました')
    }
    fillRemaining(state)
    say('未宣言の速度を基本技で補完')
    render('基本技で補完しました。速度を押すと再指定できます')
  }
  $('resolve').onclick = () => round.special ? results(resolveSpecial(round,state.saved)) : load('/resolve', { key:round.key, round:round.round, actions:orders(state) }, results)
  start()
}
