import { samples, sequence } from './exchange.mjs'
// 第33回。対象選択と演出のための固定例。戦闘ルールの計算には使わない。
const examples = [
  ['rain','紅晶の雨','広域個別','all','炎',6,12,3,0,'敵ごとに威力を振り、炎の結晶を降らせる。'],
  ['heal','若葉の雫','回復','ally','葉',7,11,2,0,'味方1人のHPを回復する。'],
  ['rest','月の呼吸','瞑想','self','月',4,8,0,1,'自分のMPを回復する。'],
  ['sum','蒼天の槍','広域合算','all','剣',9,18,4,0,'応戦した相手ごとに1回だけ威力を比べる。負けた側はすべてのダイスを破壊され、相手が勝っても反撃はない。'],
  ['light','星灯り','照明','none','盾',0,0,0,0,'戦場に光の粒を灯す。対象指定と威力判定は不要。']
]
export function hidePlans(data) {
  data.forecasts = {}
  for (const p of data.people) {
    if (p.side !== 'enemy') continue
    p.locks = {}
    p.skills = []
    p.profile.tags = ['敵対者','技は非公開']
  }
}

export function responseSlot(person,source,plans) {
  return person.slots.filter(id => plans[id]?.target === source)
    .sort((a,b) => person.speeds[b]-person.speeds[a] || a.localeCompare(b))[0]
}

const orderedSlots = allies => [...allies].sort((a,b)=>a.seat-b.seat).flatMap(p=>p.slots)

export function setupSpecial(data) {
  data.special = true
  hidePlans(data)
  const slots = orderedSlots(data.people.filter(p => p.side === 'ally'))
  const replies = [[[0,5],[1,9]],[[0,13],[1,8]],[[1,10],[1,7]]]
  data.people.filter(p => p.side === 'enemy').forEach((p,i) => {
    p.profile.tags = ['敵対者','応戦の見本']
    p.slots.forEach((id,j) => {
      const [index,power] = replies[i][j]
      if (!slots[index]) return
      const skill = {id:'reply'+j,name:j ? '穿つ爪' : '鉄の斬撃',category:'物理',range:'近接',scope:'enemy',
        art:'剣',min:5,max:13,normal:[5,13],effect:'広域への応戦',sections:[['効果','対象の速度に応戦する。']]}
      p.skills.push(skill)
      data.forecasts[id] = {target:slots[index],skill,power}
    })
  })
  for (const p of data.people) {
    if (p.side !== 'ally') continue
    p.locks = {}
    p.hp = Math.max(1,p.max-16)
    p.mp = Math.max(0,p.maxMp-6)
    p.items = 1
    p.salve = 2
    p.skills = examples.map(([id,name,range,scope,art,min,max,cost,fp,effect]) => ({
      id,name,range,scope,art,min,max,cost,fp,effect,category:scope === 'all' ? '魔法' : '補助',
      normal:[min,max],sections:[['効果',effect]],sample:true
    }))
    p.profile.tags = ['味方','特殊宣言の見本']
  }
}

export const supplies = {
  instant: [
    {name:'翠晶の息吹',art:'葉',key:'hp',value:6,cost:2},
    {name:'月影の祈り',art:'月',key:'hp',value:12,cost:4}
  ],
  item: [
    {name:'青晶の小瓶',art:'盾',key:'mp',value:5,stock:'items'},
    {name:'薬草の軟膏',art:'葉',key:'hp',value:8,stock:'salve'}
  ]
}

export function previewNow(p,action,freeMP) {
  const {key,cost,stock,value} = action
  const after = Math.min(p[key]+value,key === 'hp' ? p.max : p.maxMp)
  const reason = cost && p.used ? 'このラウンドは使用済み' : cost && freeMP < cost ? '宣言分を除くとMP不足' :
    stock && !p[stock] ? '残り 0 個' : after === p[key] ? key.toUpperCase()+'は満タン' : ''
  return {reason,after}
}

export function useNow(p,kind,freeMP,index=0) {
  const action = supplies[kind][index]
  const {reason,after} = previewNow(p,action,freeMP)
  if (reason) return false
  if (action.cost) {
    p.used = true
    p.mp -= action.cost
  } else p[action.stock]--
  p[action.key] = after
  return true
}

export function fillSpecial(state,allies,owner) {
  const ids = ['rain','sum','heal','rest','light','heal']
  const ordered = orderedSlots(new Set(allies.map(owner)))
  ordered.forEach((slot,i) => {
    if (state.saved.has(slot)) return
    const p = owner(slot)
    const skill = p.skills.find(s => s.id === ids[i%ids.length])
    const target = skill.scope === 'self' ? slot : skill.scope === 'ally' ?
      allies.find(id => owner(id) !== p) : null
    state.saved.set(slot,{skill,target})
  })
  state.select(state.source)
}

export function sumField(p,q,slot,forecasts) {
  const response = responseSlot(q,slot,forecasts)
  const exchange = samples.mass_summation[response ? q.seat : 3]
  return {source:p.id,target:q.id,name:'蒼天の槍',exchange,
    counter:response ? forecasts[response].skill?.name : '回避',speed:p.speeds[slot],
    counterSpeed:q.speeds[response]}
}

const stats = p => [p.hp,p.mp,p.fp]
export function resolveSpecial(data,saved) {
  const people = structuredClone(data.people)
  const actor = slot => people.find(p => p.slots.includes(slot))
  const priority = ([slot,{skill}]) => (skill.scope === 'all' ? 100 : 0)+actor(slot).speeds[slot]
  const steps = [...saved].sort((a,b) => priority(b)-priority(a)).flatMap(([slot,{skill:s,target}]) => {
    const p = actor(slot), hits = [], lines = [p.name+'　'+s.name]
    p.mp -= s.cost
    p.fp -= s.fp
    const field = {source:p.id,name:s.name,kind:s.id,hits}
    const foes = people.filter(q => q.side === 'enemy' && q.hp > 0)
    function apply(q,key,n,label) {
      const before = q[key]
      q[key] = Math.max(0,Math.min(before+n,key === 'hp' ? q.max : q.maxMp))
      const value = q[key]-before
      const text = label+(value < 0 ? ' −' : ' ＋')+Math.abs(value)
      hits.push({id:q.id,text})
      lines.push(q.name+'　'+text)
    }
    if (s.id === 'sum') return foes.map(q => {
      const field = sumField(p,q,slot,data.forecasts)
      const duel = field.exchange.events.find(e=>e.type==='clash')
      const log = [p.name+'　'+s.name+' → '+q.name]
      if (duel) log.push('マッチ　'+duel.power.join(' 対 ')+'　'+
        (duel.winner === 'attacker' ? '突破' : duel.winner ? '阻止' : '引き分け'))
      else log.push('一方攻撃　回避が反応')
      for (const {blow,damage} of sequence(field.exchange).beats) if (damage) {
        const loss = damage.amount-damage.absorbed
        q.hp = Math.max(0,q.hp-loss)
        log.push('第'+blow.die+'打　HP −'+loss)
      }
      return {kind:s.range,lines:log,field}
    })
    if (s.scope === 'all') {
      field.contests = foes.map((q,i) => {
        const id = responseSlot(q,slot,data.forecasts)
        return {id:q.id,attack:[8,11,7][i],reply:data.forecasts[id]?.power ?? null}
      })
      field.contests.forEach(({attack,reply},i) => {
        const q = foes[i]
        lines.push(q.name+'　'+(reply == null ? '一方攻撃 '+attack : 'マッチ '+attack+' 対 '+reply))
        if (reply == null || attack > reply) apply(q,'hp',-attack,'HP')
        else if (attack < reply) apply(p,'hp',-reply,'HP')
      })
    } else if (s.scope === 'ally') apply(actor(target),'hp',9,'HP')
    else if (s.scope === 'self') apply(p,'mp',6,'MP')
    return {kind:s.range,field,lines}
  })
  const changes = people.map((p,i) => ({name:p.name,before:stats(data.people[i]),after:stats(p)}))
  return {steps,changes,events:[],result:'in_progress'}
}
