import records from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}

const art = (category,distance,attribute) => ({category,distance,attribute})
const sword = art('物理','近接','斬撃'), club = art('物理','近接','打撃')
const blade = art('魔法','遠隔','斬撃'), hammer = art('魔法','遠隔','打撃'), arrow = art('物理','遠隔','貫通')

// ［記録, 宣言する側, 何番目の人物か, 技名, 応じる技名, 技の種類, 応じる技の種類］
const lists = {
  // 普段の試遊では出にくい形。
  dice: [
    ['triple_free','ally',0,'三連撃',null,sword], ['clash_longest','ally',1,'五度の競り合い','応じる技',sword,club],
    ['evade_break','enemy',0,'見切られる連撃','二度目で破れる回避',sword], ['guard_lose','enemy',1,'押し切る三連撃','破られる防御',sword],
    ['hard_loser','ally',2,'強硬の三撃','重い一撃',sword,club], ['defeat_midway','ally',0,'倒しきる連撃',null,sword]
  ],
  // 遠隔が動かない組み合わせと、近接だけが走る組み合わせ。
  range: [
    ['triple_free','ally',1,'遠くからの三連撃',null,blade], ['clash_longest','ally',2,'撃ち合い','遠隔どうし',blade,arrow],
    ['guard_lose','enemy',1,'障壁を破る連射','破られる防御',arrow], ['evade_break','ally',1,'避けられる連射','二度目で破れる回避',blade],
    ['clash_basic','ally',2,'迎え撃つ槌','駆け込む一撃',hammer,sword], ['hard_loser','enemy',2,'駆け込む強硬','重い魔法',sword,hammer]
  ]
}

function step(exchange, pair, name, reply, arts, n) {
  const {actor_id:own} = exchange.attacker, foe = Object.keys(exchange.start).find(k => k !== own)
  const rename = k => k === own ? pair[0] : k === foe ? pair[1] : k
  const copy = structuredClone(exchange)
  copy.start = Object.fromEntries(Object.entries(copy.start).map(([k,v]) => [rename(k),v]))
  copy.attacker.actor_id = pair[0]
  if (copy.defender) copy.defender.actor_id = pair[1]
  for (const e of copy.events) if (e.target) e.target = rename(e.target)
  return {kind:reply ? 'clash' : 'one_sided',lines:[name+(reply ? '　対　'+reply : '')],
    film:{pair,exchange:copy,skills:[name,reply],arts,slots:[6-n,reply ? 5-n : null]}}
}

// 威力12の打の次に19の打を続け、通常と強力の絵を並べて見せる。
const double = {attacker:{actor_id:'a',role:'attack',base:8,dice:[6,9],match_power:0},defender:null,
  start:{a:{hp:120,barrier:0},b:{hp:120,barrier:0}},events:[{type:'strike',side:'attacker',dice:[1,2],rolls:[4,7]},
    {type:'blow',die:1,roll:4,power:12},{type:'damage',target:'b',source:'normal',amount:12,absorbed:0,hp_after:108,barrier_after:0},
    {type:'blow',die:2,roll:7,power:19},{type:'damage',target:'b',source:'normal',amount:19,absorbed:0,hp_after:89,barrier_after:0}]}
const kinds = [['物理','近接'],['魔法','遠隔'],['魔法','近接'],['物理','遠隔']]

export function samplesFor(people, id) {
  const row = side => people.filter(p => p.side === side).map(p => p.id)
  if (id === 'arts') return kinds.flatMap(([category,distance],k) => ['斬撃','打撃','貫通'].map((attribute,n) => {
    // 右からの見え方も確かめるため、最後の組は敵が攻める。
    const [own,foe] = k === 3 ? ['enemy','ally'] : ['ally','enemy']
    const pair = [row(own)[distance === '遠隔' ? 1+n%2 : 0],row(foe)[n]]
    return step(double,pair,distance+category+'・'+attribute,null,[art(category,distance,attribute),null],n)
  }))
  return lists[id].map(([record,side,n,name,reply,own,other = null]) => step(records.find(r => r.id === record).steps[0].exchange,
    [row(side)[n],row(side === 'ally' ? 'enemy' : 'ally')[n]],name,reply,[own,other],n))
}
export const isSample = id => id === 'arts' || id in lists
