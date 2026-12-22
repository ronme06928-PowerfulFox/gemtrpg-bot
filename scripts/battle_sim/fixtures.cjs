// 計画74 PR74-1：シミュレーターの対決を、アプリの解決記録の形で書き出す。
// node scripts/battle_sim/fixtures.cjs → tests/fixtures/multi_dice/{samples,cases}.json
const fs=require('node:fs')
const path=require('node:path')
require('./engine.js')
const {play,random,states}=globalThis.BattleSim
const root=path.join(__dirname,'../../tests/fixtures/multi_dice')
const file=name=>path.join(root,name+'.json')
const write=list=>'[\n'+list.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n'
const names=Object.keys(states)
const sources={通常:'normal',能力補正:'stat',亀裂:'fissure',荊棘:'thorns',破裂爆発:'rupture',追加:'extra'}

// ---- 条件（英語の項目名）からシミュレーターの設定へ ----
const effect=x=>({type:x.type==='status'?x.name:{extra_damage:'追加',burst_rupture:'破裂爆発',reuse_die:'再使用'}[x.type],
  ...(x.die&&{die:x.die}),...(x.value&&{value:x.value}),...(x.limit&&{limit:x.limit}),...(x.min_fissure&&{fissure:x.min_fissure})})
const skill=s=>({base:s.base,faces:s.dice,cap:s.stat_faces,m:s.match_power,hard:s.hard,curb:s.curb,flat:s.flat,out:s.outgoing,on:s.effects.map(effect)})
const actor=x=>({hp:x.hp,barrier:x.barrier,inc:x.incoming,r:x.reduction,...Object.fromEntries(names.map(n=>[states[n],x.states[n]??0]))})
const snapshot=x=>({hp:x.hp,barrier:x.barrier,states:Object.fromEntries(names.filter(n=>x.states[n]).map(n=>[n,x.states[n]]))})

// ---- ログ1回分を、1段ずつの exchange に直す。state は出来事に合わせて進める ----
function convert(log,ids,state,kind) {
  const side=id=>id==='A'?'attacker':'defender', who=id=>ids[id]
  const winner=x=>({A:'attacker',B:'defender'})[x]??null
  const steps=[]
  let ex, live, waiting, hard, evader, striker
  const put=(type,fields)=>ex.events.push({type,...fields})
  const status=(id,name,value)=>{
    state[who(id)].states[name]=value
    put('status',{target:who(id),name,value_after:value})
  }
  const mask=(xs,s)=>xs.map((x,i)=>live[s].includes(i+1)?x:null)
  const drop=(s,left)=>live[s].splice(left)
  for(const {type,...x} of log) {
    if(type==='対決') {
      ex={attacker:null,defender:null,start:Object.fromEntries(Object.values(ids).map(id=>[id,snapshot(state[id])])),events:[]}
      steps.push({kind,exchange:ex})
      live={}
      waiting=hard=null
    } else if(type==='使用') {
      const s={actor_id:who(x.側),role:x.役割,base:x.基礎,dice:x.面数,stat_faces:x.補正面,match_power:x.マッチ威力,hard:x.強硬,curb:x.牽制,fear:x.戦慄}
      live[side(x.側)]=s.dice.map((_,i)=>i+1)
      if(waiting) put('wait',{side:side(x.側),source:'reserved',slot:waiting,skill:s})
      else ex[side(x.側)]=s
      waiting=null
      if(s.role==='evade') evader=s
    } else if(type==='待機発動') waiting=x.枠
    else if(type==='再回避') {
      // 前の段で割れたダイスは null。面数と番号は最初の技のまま。
      const s={...evader,dice:evader.dice.map((f,i)=>i<x.面数.length?f:null),fear:0}
      live.defender=x.面数.map((_,i)=>i+1)
      put('wait',{side:'defender',source:'again',slot:null,skill:s})
    } else if(type==='衝突結果'&&x.左) {
      const rolls=[mask(x.左,'attacker'),mask(x.右,'defender')]
      put('clash',{rolls,stat:x.能力,power:x.威力,winner:winner(x.勝者),lost:[drop('attacker',x.残[0]),drop('defender',x.残[1])]})
    } else if(type==='防御') {
      state[ids.B].barrier=x.残壁
      put('barrier',{target:ids.B,amount:x.獲得,barrier_after:x.残壁})
    } else if(type==='決着') {
      if(x.勝者 in ids) striker=side(x.勝者)
      put('decision',{winner:winner(x.勝者)})
    }
    else if(type==='強硬攻撃') hard=true
    else if(type==='攻撃') put('strike',{side:striker=side(x.側),dice:x.打,rolls:x.出目,stat:x.能力,hard:!!hard})
    else if(type==='打') put('blow',{die:x.打,roll:x.出目,power:x.P,restored:x.復帰,reused:x.再使用})
    else if(type==='回避判定') put('evade',{rolls:mask(x.出目,'defender'),power:x.回避,evaded:x.回避>=x.P,lost:drop('defender',x.残)})
    else if(sources[type]) {
      const t=state[who(x.対象)]
      t.hp=x.HP
      t.barrier=x.残壁
      put('damage',{target:who(x.対象),source:sources[type],amount:x.算出,absorbed:x.吸収,hp_after:x.HP,barrier_after:x.残壁})
    } else if(type==='付与'||type==='状態') {
      const name=names.find(n=>n in x)
      status(x.対象,name,x[name])
    } else if(type==='精算'&&x.消費) status(x.側,'戦慄',x.戦慄残)
    else if(type==='撃破'&&x.未実行.length) put('stop',{side:striker,unused:x.未実行})
  }
  for(const s of steps) if(kind==='clash'&&!s.exchange.defender) s.kind='one_sided'
  return steps
}

/** 条件と出目の振り方から、見本1件を作る。roll は面数を受け取って目を返す関数。 */
function build(id,input,roll) {
  const rolls=[], steps=[]
  const state=Object.fromEntries([input.attacker,...input.targets].map(x=>[x.actor_id,{hp:x.hp,barrier:x.barrier,states:{...x.states}}]))
  const mass=input.mode!=='single'
  for(const target of input.targets) {
    const a={...input.attacker,...state[input.attacker.actor_id]}
    if(a.hp<=0) break
    const r=play({a:{...actor(a),...skill(input.skill)},b:{...actor(target),...(target.skill?skill(target.skill):{base:0,faces:[]})},
      mode:target.skill?({attack:'attack',guard:'guard',evade:'evade'})[target.skill.role]:'free',sum:input.mode==='summation',
      ...(input.follow.length&&{follow:input.follow.map(s=>({skill:skill(s)}))}),
      wait:input.reserve.map(w=>({...w,role:w.skill.role,skill:skill(w.skill)}))},f=>{
      const v=roll(f)
      if(!Number.isInteger(v)||v<1||v>f) throw Error(id+'：'+(rolls.length+1)+'個目は1〜'+f)
      rolls.push(v)
      return v
    })
    const ids={A:input.attacker.actor_id,B:target.actor_id}
    steps.push(...convert(r.log,ids,state,mass?'mass_'+input.mode:'clash'))
    // 出来事をたどった値が、シミュレーターの終了時の値と同じか。
    for(const [k,s] of [['A',r.a],['B',r.b]]) {
      const end=state[ids[k]], expected=[s.hp,input.follow.length?s.expired:s.barrier,...names.map(n=>s[states[n]])]
      const got=[end.hp,end.barrier,...names.map(n=>end.states[n]??0)]
      if(JSON.stringify(got)!==JSON.stringify(expected)) throw Error(id+'：記録と計算の終わりが違います '+got+' / '+expected)
    }
  }
  return {id,input,rolls,steps,final:Object.fromEntries(Object.entries(state).map(([k,v])=>[k,snapshot(v)]))}
}

// ---- 名前付きの見本 ----
const use=(base,dice,rest={})=>({role:'attack',base,dice,stat_faces:0,match_power:0,hard:[],curb:false,flat:0,outgoing:[],effects:[],...rest})
const body=(actor_id,rest={})=>({actor_id,hp:120,barrier:0,states:{},incoming:[],reduction:0,...rest})
const on=(die,name,value,rest={})=>({die,type:'status',name,value,...rest})
function sample(id,title,note,s,target,rolls,rest={}) {
  const {actor={},...more}=rest
  let k=0
  const input={mode:'single',attacker:body('a',actor),skill:s,targets:[].concat(target),reserve:[],follow:[],...more}
  const made=build(id,input,()=>rolls[k++])
  if(k!==rolls.length) throw Error(id+'：出目が'+(rolls.length-k)+'個余っています')
  return {id,title,note,...made}
}
const b=(skill,rest)=>({...body('b',rest),skill})
const guard=(base,dice,rest)=>use(base,dice,{role:'guard',...rest}), evade=(base,dice,rest)=>use(base,dice,{role:'evade',...rest})
const single=use(6,[5],{stat_faces:4}), triple=use(1,[3,4,4],{stat_faces:4})

const samples=[
  sample('clash_basic','双撃が単発に競り勝つ','1回目で②を失い、2回目で勝つ。計画74の例。',
    use(3,[4,4],{stat_faces:4,effects:[on(1,'破裂',2)]}),b(single,{barrier:3}),[1,3,2,2,2,4,4,1,1]),
  sample('single_clash','単発どうし','衝突1回で決まり、1打で終わる。いちばん短い段。',single,b(single),[4,2,2,3]),
  sample('clash_longest','三連どうしの最長','衝突5回の後に1打。段の長さの上限を決めるときに使う。',
    triple,b(triple),[3,4,4,2,1,1,1,1, 1,1,1,1,3,4,2, 3,4,2,1,2,1, 1,1,1,3,2, 3,3,1,1]),
  sample('draw','引き分け','同値で双方のダイスが同時に尽き、どちらも攻撃しない。',single,b(single),[3,2,2,3]),
  sample('triple_free','三連の一方攻撃','相手の技がなく、3打すべてと能力補正が入る。5・9・12と5。',use(3,[4,4,4],{stat_faces:5}),b(null),[2,4,3,5]),
  sample('guard_win','防御が勝つ','攻撃を止め、最後の衝突の威力をバリアとして得る。',single,b(guard(6,[5],{stat_faces:4})),[2,1,4,3]),
  sample('guard_lose','防御が負ける','負けてもバリアを得てから、残った打を受ける。',triple,b(guard(6,[5],{stat_faces:4})),[2,3,4,3,1,1]),
  sample('evade_win','回避がすべて避ける','各打で振り直し、残った回避は次の攻撃へ持ち越す。',triple,b(evade(6,[5])),[1,2,3,2,2,4,1]),
  sample('evade_break','回避が途中で尽きる','②で当たって回避が尽き、③は判定なしで通る。',use(3,[4,4,4],{stat_faces:4}),b(evade(6,[5])),[1,4,2,3,5,1]),
  sample('evade_again','再回避','残った回避が、次の攻撃にも続けて反応する。',use(3,[4,4],{stat_faces:4}),b(evade(6,[5])),
    [1,3,2,4,2,2,4,1,5,1],{follow:[use(3,[4,4],{stat_faces:4})]}),
  sample('reserved_guard','待機していた防御','相手を失った防御が、次の一方攻撃で発動する。',use(3,[4,4],{stat_faces:4}),b(null),[2,3,1,4,2,3,1,1,1],
    {reserve:[{slot:2,speed:4,from:0,skill:guard(6,[5],{stat_faces:4})}]}),
  sample('hard_restored','強硬ダイスの復帰','②③を失って勝つ。強硬の③だけが出目0で戻る。',use(3,[4,4,4],{stat_faces:6,hard:[3]}),b(use(9,[0])),[1,1,1,1,1,1,1,2,5]),
  sample('hard_loser','敗者の強硬攻撃','勝者の攻撃の後、負けた側の③だけが反撃する。',use(3,[4,4,4],{stat_faces:6,hard:[3]}),b(use(18,[0])),[2,4,3,5,2,4,5,2,5]),
  sample('hard_evaded','敗者の強硬攻撃と待機','待機の防御は残り、待機の回避だけが反応する。',use(3,[4],{stat_faces:4,hard:[1]}),b(use(9,[5],{stat_faces:4})),[1,2,4,1,3],
    {reserve:[{slot:2,speed:6,from:0,skill:guard(6,[5])},{slot:3,speed:2,from:0,skill:evade(6,[5])}]}),
  sample('curb','牽制','牽制に負けた強硬ダイスは戻らない。',use(9,[5],{stat_faces:4,curb:true}),b(use(3,[4,4],{stat_faces:4,hard:[1,2]})),[5,3,1,1,1,4,1,1,1]),
  sample('reuse','ダイス再使用','②を2回くり返し、出目が積み上がる。5・9・12・13と5。',
    use(3,[4,4],{stat_faces:5,effects:[{die:2,type:'reuse_die',limit:2}]}),b(null),[2,4,5,3,1]),
  sample('fissure','亀裂を付けながらの三連','各打は、当たった時点の亀裂の分だけ追加で痛む。③は別の追加3も入る。',
    use(3,[4,4,4],{effects:[on(1,'亀裂',2),on(2,'亀裂',2),{die:3,type:'extra_damage',value:3}]}),b(null,{states:{亀裂:2}}),[1,2,3]),
  sample('rupture','破裂を付けて起爆','①②で付けた破裂を、同じ技の③で爆発させる。',
    use(3,[4,4,4],{stat_faces:4,effects:[on(1,'破裂',2),on(2,'破裂',2),{die:3,type:'burst_rupture'}]}),b(null),[1,2,3,2]),
  sample('thorns','荊棘と重絡','攻撃する側が1打ごとに自分で傷つく。重絡の回数だけ荊棘が残る。',use(3,[4,4,4],{stat_faces:4}),b(null),[2,1,3,4],{actor:{states:{荊棘:5,重絡:2}}}),
  sample('thorns_defeat','荊棘で倒れて負ける','衝突の自傷で倒れ、相手の勝ちになる。相手の打は出ない。',use(9,[4,4]),b(use(1,[4,4])),[3,3,1,2],{actor:{hp:5,states:{荊棘:5}}}),
  sample('fear_zero','戦慄で0になったダイス','③は面数0でも残り、出目0で攻撃する。',use(3,[4,5,2],{stat_faces:4}),b(null),[2,3,1],{actor:{states:{戦慄:5}}}),
  sample('fear_twice','1段で2つの技を使ったときの戦慄','自分の技と待機の回避の両方が弱まるが、戦慄3は1回分しか減らない。',
    use(3,[4],{hard:[1]}),{...b(use(9,[5])),states:{戦慄:3}},[1,2,1],{reserve:[{slot:2,speed:6,from:0,skill:evade(6,[5])}]}),
  sample('defeat_midway','連撃の途中で倒す','②で倒れ、③と能力補正は出ない。',use(3,[4,4,4],{stat_faces:4}),b(null,{hp:12}),[2,3,4,4]),
  sample('barrier_absorb','バリアが吸いきる','HPが減らなくても的中し、効果は入る。',use(3,[4,4],{stat_faces:4,effects:[on(1,'破裂',2)]}),b(null,{barrier:30}),[2,3,4]),
  sample('mass_individual','広域個別を3人へ','対決・防御・一方攻撃の3段。相手ごとに最初のダイスから振り直す。',use(4,[4,4],{stat_faces:4}),
    [{...body('b'),skill:single},{...body('c'),skill:guard(6,[5],{stat_faces:4})},{...body('d'),skill:null}],
    [2,3,1,1,1, 1,3,2,5,1,2,1,2,2, 4,3,2],{mode:'individual'}),
  sample('mass_summation','広域合算を4人へ','衝突は1回だけ。勝ち・負け・引き分け・回避。受けた側は勝っても反撃しない。',use(6,[4,4],{stat_faces:4}),
    [{...body('b'),skill:triple},{...body('c'),skill:use(9,[9],{stat_faces:4})},{...body('d'),skill:single},{...body('e'),skill:evade(6,[5])}],
    [4,3,2,1,2,3,1, 1,2,1,8,3, 1,2,1,2,2, 2,4,3,4,5],{mode:'summation'}),
]

// ---- 種を固定した乱数の対決 ----
function generate(seed) {
  const roll=random(seed)
  const pick=xs=>xs[roll(xs.length)-1], chance=n=>roll(100)<=n, upto=n=>roll(n+1)-1
  const skillOf=role=>{
    const dice=Array.from({length:role==='evade'?pick([1,1,2]):roll(3)},()=>pick([0,1,2,3,4,5,7]))
    const s=use(upto(9),dice,{role,stat_faces:pick([0,4,6]),match_power:chance(20)?pick([-2,2,3]):0})
    if(role!=='attack') return s
    s.hard=chance(30)?dice.map((_,i)=>i+1).filter(()=>chance(50)):[]
    s.curb=chance(15)
    s.flat=chance(15)?pick([-2,2]):0
    s.outgoing=chance(20)?[pick([-25,30,50])]:[]
    const make=()=>({...(chance(60)&&{die:roll(dice.length)}),
      ...pick([{type:'status',name:pick(names),value:roll(3)},{type:'extra_damage',value:roll(3)},{type:'burst_rupture'}]),
      ...(chance(40)&&{limit:roll(2)}),...(chance(15)&&{min_fissure:roll(2)})})
    s.effects=Array.from({length:upto(3)},make)
    if(chance(25)) s.effects.push({type:'reuse_die',die:roll(dice.length),limit:roll(2)})
    return s
  }
  const actorOf=id=>body(id,{hp:pick([5,12,25,120]),barrier:chance(25)?roll(8):0,reduction:chance(15)?roll(3):0,incoming:chance(15)?[pick([-30,20])]:[],
    states:Object.fromEntries(names.filter(()=>chance(20)).map(n=>[n,roll(4)]))})
  const summation=chance(20)
  const role=pick(['attack','attack','guard','evade',null])
  const input={mode:summation?'summation':'single',attacker:actorOf('a'),skill:skillOf('attack'),
    targets:[{...actorOf('b'),skill:role&&skillOf(role)}],
    reserve:Array.from({length:chance(30)?roll(2):0},(_,i)=>({slot:i+2,speed:roll(6),from:0,skill:skillOf(pick(['guard','evade']))})),
    follow:!summation&&chance(35)?Array.from({length:roll(2)},()=>skillOf('attack')):[]}
  return build('case_'+String(seed).padStart(3,'0'),input,roll)
}
// 1374 は打つダイスのない勝者、4671 は1段で2回使う戦慄。1万件の比較で見つかった食い違いを残す。
const cases=[...Array.from({length:240},(_,i)=>i+1),1374,4671].map(generate)

module.exports={samples,cases,write,file}
if(require.main===module) {
  fs.mkdirSync(root,{recursive:true})
  for(const [name,list] of [['samples',samples],['cases',cases]]) {
    fs.writeFileSync(file(name),write(list))
    console.log(file(name)+' に'+list.length+'件を書きました')
  }
}
