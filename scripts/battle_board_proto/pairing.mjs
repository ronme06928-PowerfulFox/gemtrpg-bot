import { forecasts, friendly, lockedBy, owner, predict } from './declaration.mjs'
import { orders } from './play.mjs'

export function powerChange(range, normal) {
  if (!range) return ''
  const low = range[0] - normal[0], high = range[1] - normal[1]
  if (low >= 0 && high >= 0 && (low || high)) return 'up'
  if (low <= 0 && high <= 0 && (low || high)) return 'down'
  return ''
}

// 触れた宣言を優先。手札に戻ったら操作中の速度と対象に戻す。
export function pairing(state, slot, from, preview) {
  let source = from || state.source
  const action = id => id === state.source ? state.draft : state.saved.get(id)
  const matches = predict(state)
  if (!from && slot) {
    if (friendly(slot)) source = slot
    else if (!state.draft.skill || state.draft === state.saved.get(source)) {
      source = [...matches.keys()].find(id => action(id)?.target === slot) ||
        (action(source)?.target === slot ? source : null) ||
        [...state.saved.keys()].find(id => action(id)?.target === slot) || forecasts[slot]?.target
    }
  }
  if (!friendly(source)) return null
  const self = action(source)
  const target = slot && !friendly(slot) ? slot : self?.target || lockedBy(source)
  const enemy = forecasts[target]
  if (!enemy || !owner(target) || (lockedBy(source) && lockedBy(source) !== target)) return null
  const incoming = !from && slot === target && self?.target !== target &&
    (!self?.skill || self === state.saved.get(source)) && lockedBy(source) !== target
  const chosen = incoming ? null : source === state.source && preview ? preview : self?.skill
  const saved = self && self === state.saved.get(source)
  const projected = !saved || self.target !== target || (preview && preview !== self.skill)
  const match = incoming ? undefined : (projected ? predict(state,source,target) : matches).get(source)
  const opponentTarget = match ? source :
    [...matches.keys()].find(id => action(id)?.target === target) || enemy.target
  return { source,target,enemy,chosen,match,incoming,opponentTarget }
}

// 一度に現在の手札・書庫だけを問い合わせる。同じ組の札を行き来しても再計算しない。
export function comparison(state, describe) {
  const box = document.createElement('section')
  box.id = 'pairReadout'
  box.setAttribute('aria-label','速度ごとの技と戦況予測')
  box.hidden = true
  document.getElementById('board').append(box)
  let session, current, previous, timer
  function highlight() {
    const pair = current?.pair
    for (const slot of document.querySelectorAll('#units .slot')) {
      slot.classList.toggle('inspected', !!pair && [pair.source,pair.target].includes(slot.dataset.slot))
    }
    for (const line of document.querySelectorAll('#paths [data-from]')) {
      const { from,to } = line.dataset
      line.classList.toggle('inspected', !!pair && (pair.incoming ?
        from === pair.target && to === pair.source : from === pair.source && to === pair.target))
    }
  }
  const cards = () => [...document.querySelectorAll('.fan .mini, #library:not([hidden]) .mini')]
  function showPower(el, range, normal) {
    if (!el) return
    const text = range ? range.join('–') : current.pending ? '…' : '―'
    if (el.textContent !== text) {
      if (range && el.closest('.page-power')) {
        const dash = document.createElement('small')
        dash.textContent = '–'
        el.replaceChildren(String(range[0]),dash,String(range[1]))
      } else el.textContent = text
    }
    el.dataset.change = powerChange(range,normal)
  }
  function side(slot, skill, range) {
    const el = document.createElement('div')
    el.className = 'pair-skill'
    const who = document.createElement('small')
    who.textContent = describe(slot)
    const name = document.createElement('b')
    name.textContent = skill?.name || '技を選択'
    const power = document.createElement('strong')
    if (skill) showPower(power,range,skill.normal)
    else power.textContent = '―'
    el.append(who,name,power)
    return el
  }
  function grade(el,row) {
    el.textContent = row.advantage
    el.dataset.grade = row.advantage
  }
  function paint() {
    if (!current) return
    const { pair,rows,failed,pending,powers,opponent } = current
    const active = pair?.source === state.source && !pair?.incoming
    document.querySelector('.fan')?.setAttribute('aria-busy',String(!!(active && pending)))
    const updatePower = el => {
      const skill = owner(state.source)?.skills.find(s => s.id === el.dataset.power)
      if (skill) showPower(el,active ? powers[skill.id] : [skill.min,skill.max],skill.normal)
    }
    for (const el of document.querySelectorAll('.fan [data-power], #library:not([hidden]) [data-power], #zoom:not([hidden]) [data-power]')) updatePower(el)
    for (const card of cards()) {
      const row = active && pair.match && !card.matches('[aria-disabled=true]') && rows[card.dataset.skill]
      const old = card.querySelector('.odds')
      if (!row) { old?.remove(); continue }
      const chip = old || document.createElement('span')
      chip.className = 'odds'
      grade(chip,row)
      if (!old) card.append(chip)
    }
    box.hidden = !pair
    if (!pair) return
    const { source,target,chosen,enemy,match,incoming,opponentTarget } = pair
    const row = match && chosen && rows[chosen.id]
    const own = chosen && powers[chosen.id]
    if (chosen) showPower(document.querySelector('#sideAlly .page-power strong'),own,chosen.normal)
    showPower(document.querySelector('#sideFoe .page-power strong'),opponent,enemy.skill.normal)
    const center = document.createElement('div')
    const title = document.createElement('small'), result = document.createElement('b')
    center.dataset.kind = match ? 'match' : 'single'
    const mode = match === '引き寄せ' ? '引き寄せ' : 'マッチ'
    title.textContent = match ? mode + ' ・ 戦況予測' : incoming ? '敵の狙い' : '一方攻撃の見込み'
    if (row) {
      grade(result,row)
      if (row.has_excluded_effects) title.textContent = mode + '・一部効果を除く'
    } else {
      result.textContent = !match ? '敵 → '+owner(opponentTarget).name :
        !chosen ? '札で比較' : failed ? '取得失敗' : pending ? '計算中' : '予測対象外'
    }
    center.append(title,result)
    box.replaceChildren(side(source,chosen,own),center,side(target,enemy.skill,opponent))
  }
  async function request(batch,body) {
    try {
      while (batch.queue.size) {
        const candidates = [...batch.queue].slice(0,25)
        const res = await fetch('/odds',{ method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({ ...body,candidates }) })
        if (!res.ok) throw Error('予測を取得できません')
        const { odds,powers,opponent } = await res.json()
        if (current !== batch) return
        Object.assign(batch.powers,powers)
        batch.opponent = opponent
        for (const id of candidates) {
          batch.rows[id] = odds[id] ?? null
          batch.queue.delete(id)
        }
        paint()
      }
    } catch {
      batch.failed = true
    } finally {
      batch.pending = false
      if (batch === current) paint()
    }
  }
  function update(slot,from,preview) {
    if (!session) return
    const pair = pairing(state,slot,from,preview)
    const body = pair && { ...session,source:pair.source,target:pair.target,
      opponentTarget:pair.opponentTarget, actions:orders(state).filter(a => a.slot !== pair.source) }
    const key = JSON.stringify([body,pair?.match])
    if (key !== current?.key) {
      clearTimeout(timer)
      const cached = previous?.key === key ? previous : null
      previous = current
      current = { key,rows:cached?.rows ?? {},powers:cached?.powers ?? {},
        opponent:cached?.opponent,queue:new Set() }
    }
    current.pair = pair
    if (pair && !current.failed) {
      const add = id => { if (id && !(id in current.rows)) current.queue.add(id) }
      add(pair.chosen?.id)
      if (!pair.incoming && pair.source === state.source) for (const card of cards()) add(card.dataset.skill)
      if (!current.opponent && !current.queue.size) add(owner(pair.source).skills[0].id)
      if (current.queue.size && !current.pending) {
        current.pending = true
        const batch = current
        timer = setTimeout(() => request(batch,body),65)
      }
    }
    highlight()
    paint()
    return pair
  }
  function stop() {
    clearTimeout(timer)
    session = current = previous = null
    box.hidden = true
    highlight()
  }
  return { update, highlight, paint, stop, start(data) { session = { key:data.key,round:data.round } } }
}
