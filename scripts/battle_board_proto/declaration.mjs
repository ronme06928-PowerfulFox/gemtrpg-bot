// 人数比較用の見本。スロットIDを速度の表示にも使う。
// side で陣営を決める。art は同梱の立ち絵（1 男冒険者・2 人狼型・3 女冒険者・4 小人型）。
const roster = [
  { name: 'リュカ', side: 'ally', art: 1, slots: ['8','5'], hp: 46, max: 56, mp: 23, fp: 3, states: [['蓄力',3],['出血',2]] },
  { name: '遺跡の番兵', side: 'enemy', art: 2, slots: ['7','3'], hp: 64, max: 80, mp: 18, fp: 2,
    states: [['出血',5],['亀裂',4],['破裂',3],['荊棘',2],['凝魔・血漿',6]] },
  { name: 'ミレイ', side: 'ally', art: 3, slots: ['4','1'], hp: 19, max: 34, mp: 35, fp: 4, states: [['凝魔',4]] },
  { name: '鋼の斥候', side: 'enemy', art: 4, slots: ['6','X'], hp: 38, max: 42, mp: 12, fp: 1, states: [['恐怖',2]] },
  { name:'カイ', side: 'ally', art: 1, slots:['12','9'], hp:33, max:48, mp:20, fp:4, states:[['蓄力',5]] },
  { name:'門衛', side: 'enemy', art: 2, slots:['11','10'], hp:49, max:60, mp:30, fp:2, states:[['荊棘',3]] },
  { name:'セナ', side: 'ally', art: 3, slots:['16','13'], hp:26, max:36, mp:32, fp:3, states:[['凝魔',2],['出血',3]] },
  { name:'追跡兵', side: 'enemy', art: 4, slots:['15','14'], hp:32, max:45, mp:16, fp:2, states:[['亀裂',2]] },
  { name:'ユナ', side: 'ally', art: 3, slots:['20','17'], hp:40, max:40, mp:28, fp:2, states:[] },
  { name:'影の射手', side: 'enemy', art: 4, slots:['19','18'], hp:27, max:38, mp:22, fp:3, states:[['出血',4],['恐怖',1]] },
  { name:'ガルド', side: 'ally', art: 1, slots:['24','21'], hp:61, max:70, mp:14, fp:1,
    states: [['蓄力',2],['亀裂',3],['荊棘',1],['恐怖',1],['出血',6],['破裂',2]] },
  { name:'鉄の大盾', side: 'enemy', art: 2, slots:['23','22'], hp:88, max:96, mp:10, fp:2, states:[['亀裂',1]] }
]
export let people, allies
export const owner = id => people.find(p => p.slots.includes(id))
export const friendly = id => owner(id)?.side === 'ally'
export function statusList(states, limit = 5) {
  const visible = states.length <= limit ? states : states.slice(0,limit-1)
  return { visible, extra: states.length - visible.length }
}
// 味方と敵を交互に並べる。第7回の画面は同数のときの並び順をそのまま使う。
export function setParty(size, enemies = size) {
  const team = (side, count) => roster.filter(p => p.side === side).slice(0, count)
  const a = team('ally', size), e = team('enemy', enemies)
  people = Array.from({ length: Math.max(a.length, e.length) }, (_,i) => [a[i], e[i]]).flat().filter(Boolean)
  allies = people.flatMap(p => p.slots).filter(friendly).sort((a,b) => b-a)
}
setParty(2)
export const scopeName = { enemy: '敵単体', ally: '味方', self: '自身', all: '敵全体', none: '対象なし' }
// 読み比べ用の仮の効果。人物ごとに発動条件と持続期間を変える。
export const traits = [
  {
    passive: [
      ['先陣の心得','ラウンド開始時','自分の最も速い速度が味方全員の中で最大なら、蓄力を2得る。同速でも発動する。'],
      ['逆境の刃','HPが最大値の半分以下の間','単体攻撃の基礎威力が1増える。広域攻撃には適用しない。']
    ],
    buff: [
      ['星の護り','残り 2 ラウンド','次に攻撃で受けるダメージを4軽減する。軽減が発生すると消える。'],
      ['鋭い踏み込み','残り 1 ラウンド','自分から仕掛けたマッチで、最初の攻撃の威力が2増える。']
    ]
  },
  {
    passive: [['門番の誓い','防御でマッチに勝利した時','自分よりHPの低い味方のうち、最もHPが低い1人に障壁を3与える。']],
    buff: [['石の外殻','残り 2 ラウンド','受ける斬撃ダメージを2軽減する。亀裂が5以上になると効果を失う。']]
  },
  {
    passive: [['星読み','味方を回復した時','最初の1回だけ、自分のMPを3回復する。ラウンドが変わると再び発動できる。']],
    buff: [['月明かり','残り 1 ラウンド','味方を対象とする技の回復量が3増える。']]
  },
  {
    passive: [['偵察任務','一方攻撃の命中時','次のラウンドに自分の最も遅い速度を1増やす。']],
    buff: [['追い風','残り 3 ラウンド','回避に成功した時、自分のMPを2回復する。']]
  }
]

const moonText = [
  ['使用時','相手の出血が5以上なら、威力を2増加する。この判定では出血を消費しない。相手の出血が10以上の場合、さらに自分の蓄力を最大3消費し、消費した分だけ威力を増加する。'],
  ['マッチ勝利時','相手に亀裂を2付与する。自分の残りHPが最大HPの半分以下なら、最もHPの低い味方1人に障壁を4与える。同じHPの味方が複数いる場合は、そのうち1人を選ぶ。'],
  ['命中時','相手に出血を3付与する。使用時に蓄力を消費していた場合、その消費量に応じて追加で出血を付与する。この追加分は、最初の威力の判定には含めない。'],
  ['再使用','この攻撃で相手を戦闘不能にした時、MPを3支払うと別の敵1人に対してもう一度攻撃する。再使用では威力の上限が4下がり、マッチ勝利時の効果は発動しない。'],
  ['制限','再使用は1ラウンドに1回まで。攻撃できる敵がいない場合や、追加のMPを支払えない場合は再使用しない。']
]
const templates = [
  ['横振り','物理','近接','斬撃','enemy',8,14,2,'命中時に出血を5付与','剣'],
  ['月影斬り','魔法','遠隔','斬撃','enemy',9,16,5,moonText,'月',2],
  ['切り返し','防御','近接','','enemy',6,12,3,'マッチ勝利時に蓄力を2獲得','盾'],
  ['星の護り','補助','','','ally',5,9,4,'味方に障壁を与える','盾'],
  ['紅蓮の波','魔法','広域-個別','打撃','all',7,11,8,'敵全体に攻撃し、破裂を2付与','炎',3],
  ['深呼吸','補助','','','self',3,6,0,'自身のMPを回復','葉'],
  ['一閃','物理','近接','貫通','enemy',10,17,0,'命中時に亀裂を3付与','剣',4],
  ['癒しの光','補助','','','ally',7,13,6,'味方のHPを回復','葉'],
  ['極星の剣','物理','近接','斬撃','enemy',18,28,30,'大きな一撃を放つ','双剣'],
  ['影渡り','回避','近接','','enemy',6,12,3,'回避成功時にMPを2回復','月']
]
export function skills(count) {
  return Array.from({ length: count }, (_, i) => {
    const [title,category,range,attribute,scope,min,max,cost,text,art,fp = 0] = templates[i % templates.length]
    const sections = Array.isArray(text) ? text : [['効果',text]]
    const effect = sections.flat().join('　')
    const name = i < templates.length ? title : title + ' ' + (i + 1)
    return { id: 'S-' + String(i+1).padStart(3,'0'), name, category, range, attribute, scope, min, max, cost, effect, sections, art, fp }
  })
}
export function accepts(source, target, skill) {
  if (!owner(target)) return false
  if (lockedBy(source) && lockedBy(source) !== target) return false
  if (!skill) return true
  if (skill.scope === 'none') return false
  if (skill.scope === 'self') return target === source
  return skill.scope === 'ally' ? friendly(target) : !friendly(target)
}
export function findSkills(list, query, source, target) {
  const key = query.trim().toLowerCase()
  return list.filter(s => (!target || accepts(source,target,s)) &&
    (s.name + s.id + s.effect + scopeName[s.scope] + s.category + s.range + s.attribute).toLowerCase().includes(key))
}
const blank = () => ({ skill: null, target: null })

// 敵はすべて攻撃を確定済み。敵自身より速い味方を狙う見本なので、
// ここでは味方の宣言によって敵の対象が変わる場合だけを再現する。
const examples = skills(3)
export const forecasts = {
  7: { target:'8', skill:examples[1] },
  6: { target:'8', skill:examples[0] },
  3: { target:'4', skill:examples[0] },
  11: { target:'12', skill:examples[0] },
  10: { target:'12', skill:examples[1] },
  15: { target:'16', skill:examples[1] },
  14: { target:'16', skill:examples[0] },
  19: { target:'20', skill:examples[1] },
  18: { target:'4', skill:examples[0] },
  23: { target:'24', skill:examples[0] },
  22: { target:'12', skill:examples[2] }
}
export const enemyPlans = Object.fromEntries(Object.entries(forecasts).map(([id,a]) => [id,a.target]))
export const initiative = id => owner(id)?.speeds?.[id] ?? id
export const lockedBy = id => owner(id)?.locks?.[id]

export function installRound(round) {
  people = round.people
  allies = people.filter(p => p.side === 'ally').flatMap(p => p.slots)
    .sort((a,b) => initiative(b) - initiative(a))
  for (const id of Object.keys(forecasts)) {
    delete forecasts[id]
    delete enemyPlans[id]
  }
  for (const [id, plan] of Object.entries(round.forecasts)) {
    forecasts[id] = plan
    enemyPlans[id] = plan.target
  }
}
const price = (skill,key) => (key === 'fp' ? skill?.fp : skill?.cost) ?? 0

export function predict(state, source = state.source, hover = null) {
  const actions = new Map(state.saved)
  const draft = source === state.source ? state.draft : actions.get(source)
  const candidate = hover ? { target: accepts(source, hover) ? hover : null } : draft
  if (candidate && candidate !== actions.get(source)) {
    actions.delete(source)
    actions.set(source, candidate)
  }
  const targets = { ...enemyPlans }
  const singles = [...actions].filter(([, {skill, target}]) =>
    enemyPlans[target] && (!skill || skill.scope === 'enemy'))
  for (const [id, {target}] of singles) {
    if (actions.get(enemyPlans[target])?.skill?.scope === 'all') continue
    if (Number(initiative(id)) > Number(initiative(target))) targets[target] = id
  }
  const matches = new Map()
  for (const [id, {target}] of singles) {
    if (targets[target] === id) matches.set(id, enemyPlans[target] === id ? '相互指定' : '引き寄せ')
  }
  return matches
}

export function editor() {
  return {
    source: '8', saved: new Map(), draft: blank(),
    select(source) {
      if (!friendly(source)) return
      this.source = source
      this.draft = this.saved.get(source) || blank()
    },
    aim(target) {
      let { skill } = this.draft
      if (!accepts(this.source, target, skill) || ['all','self','none'].includes(skill?.scope)) skill = null
      this.draft = { target, skill }
    },
    pick(skill) {
      let { target } = this.draft
      if (lockedBy(this.source)) target = lockedBy(this.source)
      if (skill.scope === 'self') target = this.source
      else if (['all','none'].includes(skill.scope) || !accepts(this.source,target,skill)) target = null
      this.draft = { skill, target }
    },
    nextSlot() {
      return allies.find(id => !this.saved.has(id))
    },
    available(person = owner(this.source),key = 'mp') {
      let left = person[key]
      for (const [id, action] of this.saved) {
        if (id !== this.source && owner(id) === person) left -= price(action.skill,key)
      }
      return left
    },
    estimate(person,key,preview) {
      const choice = person === owner(this.source) ? preview ?? this.draft.skill : null
      return { current: person[key], after: this.available(person,key) - price(choice,key) }
    },
    shortage(skill) {
      return ['mp','fp'].filter(key => this.estimate(owner(this.source),key,skill).after < 0)
        .map(key => key.toUpperCase() + '不足').join('・')
    },
    autoReady() {
      return this.ready() && (this.draft.skill.sample ||
        (!this.saved.has(this.source) && ['enemy','ally'].includes(this.draft.skill.scope)))
    },
    ready() {
      const { target, skill } = this.draft
      return !!skill && !this.shortage(skill) &&
        (['all','none'].includes(skill.scope) || accepts(this.source, target, skill))
    },
    commit() {
      if (!this.ready()) return
      this.saved.delete(this.source)
      this.saved.set(this.source, this.draft)
    },
    undo() {
      this.saved.delete(this.source)
      this.draft = blank()
    }
  }
}
