"""計画74 PR74-7: 解決パネルが `exchange` を時刻から表示へ直す。見本は tests/fixtures/multi_dice。"""
from tests.test_motion_fx_frontend import _run_node

SETUP = r"""
(async()=>{
const x=await import('./static/js/battle/components/resolve_exchange.js');
const {resolveStageTiming,beatAt}=await import('./static/js/battle/components/resolve_stage_timing.js');
const samples=Object.fromEntries(JSON.parse(fs.readFileSync('tests/fixtures/multi_dice/samples.json','utf8')).map(s=>[s.id,s]));
const names={attacker:'甲',defender:'乙'};
const step=(id,n=0)=>{const s=samples[id].steps[n],e=s.exchange;
  return {kind:s.kind,exchange:e,attackerActorId:e.attacker.actor_id,
    defenderActorId:Object.keys(e.start).find(key=>key!==e.attacker.actor_id)};};
const view=(s,beat,progress=1)=>x.exchangeAt(s,beat,progress,names);
const last=s=>x.exchangeBeats(s).length;
"""
END = "})().catch(e=>{console.error(e);process.exitCode=1;});"


def _check(body):
    _run_node(SETUP + body + END)


def test_beats_follow_every_clash_and_blow():
    _check(r"""
const rows=id=>resolveStageTiming(step(id)).map(row=>[row.stage,row.ms]);
assert.deepStrictEqual(rows('single_clash'),[['names',500],['power',1200],['attack',700],['outcome',2200]]);
assert.deepStrictEqual(rows('triple_free'),[['names',500],['power',1200],['attack',700],['attack',500],['attack',500],['outcome',2200]]);
assert.strictEqual(rows('clash_longest').reduce((sum,row)=>sum+row[1],0),7800);
assert.deepStrictEqual(rows('guard_win').map(r=>r[0]),['names','power','outcome']);      // 打がない
assert.deepStrictEqual(rows('draw').map(r=>r[0]),['names','power','attack','outcome']);  // 打ち合いだけ残す
// 境界の時刻はちょうど次の区切りに入る。
const s=step('triple_free');
assert.deepStrictEqual([0,499,500,1699,1700,2400,2900,3400,99999].map(ms=>beatAt(s,ms).index),[-1,-1,0,0,1,2,3,4,4]);
assert.strictEqual(beatAt(s,1100).progress,0.5);
""")


def test_the_same_time_always_gives_the_same_view_and_ends_at_the_recorded_values():
    _check(r"""
for(const [id,sample] of Object.entries(samples)) sample.steps.forEach((_,n)=>{
  const s=step(id,n),all=Array.from({length:last(s)+2},(_,i)=>i-1);
  const forward=all.map(beat=>JSON.stringify(view(s,beat)));
  // 途中参加・早送り・巻き戻しに相当する順でも変わらない。
  assert.deepStrictEqual([...all].reverse().map(beat=>JSON.stringify(view(s,beat))).reverse(),forward,id);
  for(const [side,key] of [['attacker',s.attackerActorId],['defender',s.defenderActorId]]) {
    const start=s.exchange.start[key],end=view(s,last(s))[side];
    assert.deepStrictEqual([view(s,-1)[side].hp,view(s,-1)[side].barrier],[start.hp,start.barrier]);
    const values=s.exchange.events.filter(e=>e.target===key&&'hp_after' in e);
    assert.strictEqual(end.hp,values.at(-1)?.hp_after??start.hp);
    if(n===sample.steps.length-1&&sample.steps.length===1) assert.deepStrictEqual([end.hp,end.barrier],[sample.final[key].hp,sample.final[key].barrier]);
  }
});
""")


def test_zero_faces_and_lost_dice_are_told_apart():
    _check(r"""
const zero=view(step('fear_zero'),0).attacker.dice[2];
assert.deepStrictEqual([zero.text,zero.state],['0','live']);
const s=step('clash_basic');
assert.deepStrictEqual(view(s,-1).attacker.dice.map(d=>d.text),['d8','d4']);  // ①は能力補正の分だけ大きい
assert.deepStrictEqual(view(s,0,0.5).attacker.dice.map(d=>d.text),['d8','d4']);  // 振っている間は目を見せない
assert.deepStrictEqual(view(s,0).attacker.dice.map(d=>[d.text,d.state]),[['1','live'],['3','breaking']]);
assert.deepStrictEqual(view(s,1).attacker.dice.map(d=>[d.text,d.state]),[['6','live'],['✕','lost']]);
// 強硬で戻ったダイスは出目0で打つ。
const hard=step('hard_restored'),blows=x.exchangeBeats(hard).map((b,i)=>[b.stage,i]).filter(b=>b[0]==='attack');
const back=view(hard,blows.at(-1)[1]).attacker.dice[2];
assert.deepStrictEqual([back.text,back.state,back.hard,back.active],['0','restored',true,true]);
""")


def test_powers_stay_inside_the_range_shown_next_to_them():
    _check(r"""
const free=view(step('triple_free'),0).attacker;
assert.deepStrictEqual([free.power,free.range],[17,x.exchangeAt(step('triple_free'),0,1,names).attacker.range]);
for(const [id,sample] of Object.entries(samples)) sample.steps.forEach((_,n)=>{
  const s=step(id,n);
  for(let beat=0;beat<=last(s);beat++)for(const side of ['attacker','defender']) {
    const {power,range}=view(s,beat)[side];
    if(range) assert.ok(range.min<=power&&power<=range.max,`${id} ${beat} ${side} ${power} ${JSON.stringify(range)}`);
  }
});
const evade=view(step('evade_win'),1);
assert.ok(Number.isFinite(evade.attacker.power)&&Number.isFinite(evade.defender.power));
""")


def test_every_damage_is_shown_once_and_split_by_source():
    _check(r"""
for(const [id,sample] of Object.entries(samples)) sample.steps.forEach((_,n)=>{
  const s=step(id,n),beats=x.exchangeBeats(s);
  const shown=[...beats.flatMap((_,i)=>x.landedDamage(s,i)),...x.outcomeDamage(s)];
  const sum=rows=>rows.reduce((total,row)=>total+row.amount,0);
  assert.strictEqual(sum(shown),x.damageSummary(s).total,id);
});
const free=x.damageSummary(step('triple_free'));
assert.deepStrictEqual([free.dice,free.effect],[41,0]);
assert.strictEqual(x.landedDamage(step('triple_free'),2)[0].amount,14);         // 最後以外の打
assert.deepStrictEqual(x.outcomeDamage(step('triple_free')).map(r=>r.amount),[17]);
assert.strictEqual(x.damageSummary(step('barrier_absorb')).absorbed>0,true);
assert.ok(x.outcomeDamage(step('rupture')).some(r=>r.status==='破裂'));
""")


def test_captions_and_result_notes_say_what_happened():
    _check(r"""
const s=step('clash_basic');
assert.strictEqual(view(s,0,0.3).caption,'マッチ進行 1回目');
assert.strictEqual(view(s,0).caption,'マッチ進行 1回目　乙の勝ち　甲の②が破壊された');
assert.match(view(s,1).caption,/^マッチ進行 2回目/);
assert.strictEqual(view(s,2).caption,'甲の①　威力9');
assert.strictEqual(view(step('draw'),0).caption,'マッチ進行 1回目　相殺　甲の①・乙の①が破壊された');
assert.match(view(step('evade_break'),1).caption,/^甲の①　威力\d+　→ 回避$/);
assert.match(view(step('evade_break'),2).caption,/回避失敗/);
assert.strictEqual(view(step('reserved_guard'),-1).caption,'防御が反応');
assert.strictEqual(view(step('evade_again',1),-1).caption,'再回避が反応');
const hard=step('hard_loser'),beats=x.exchangeBeats(hard);
assert.ok(view(hard,beats.length-1).caption.startsWith('強硬攻撃　'));
assert.match(x.resultText(step('guard_win'),names).notes,/乙 バリア\+\d+/);
assert.strictEqual(x.resultText(step('triple_free'),names).damage,'総ダメージ 41（ダイス 41 ／ 効果 0）');
assert.match(x.resultText(step('barrier_absorb'),names).notes,/バリアで \d+ 軽減/);
assert.match(x.resultText(step('defeat_midway'),names).notes,/甲の③は不発/);
""")


def test_a_reacting_skill_makes_the_step_two_sided():
    _check(r"""
assert.strictEqual(x.isOneSided(step('triple_free')),true);
assert.strictEqual(x.isOneSided(step('reserved_guard')),false);
assert.strictEqual(x.isOneSided(step('clash_basic')),false);
assert.strictEqual(x.isOneSided({kind:'fizzle'}),true);
assert.strictEqual(x.isOneSided(step('mass_individual',2)),true);
""")


def test_panel_draws_mass_and_waiting_opponents_like_a_normal_match():
    _check(r"""
const {ResolveFlowPanel}=await import('./static/js/battle/components/ResolveFlowPanel.js');
const {renderResolveStage}=await import('./static/js/battle/components/resolve_stage.js');
const {getLayout}=await import('./static/js/battle/components/resolve_stage_layout.js');
const flow=new ResolveFlowPanel();
flow._skillById=id=>id==='X'?null:{'デフォルト名称':'技'+id};
const html=(id,n,extra)=>{
  const raw=samples[id].steps[n],keys=Object.keys(raw.exchange.start);
  const state={characters:keys.map(key=>({id:key,name:'人'+key})),slots:{},intents:{sd:{skill_id:'OLD'}}};
  const s=flow._normalizeTraceEntry({...raw,outcome:'attacker_win',attacker_actor_id:keys[0],defender_actor_id:keys[1],
    defender_slot_id:'sd',outcome_payload:{skill_id:'A'},...extra},0,state);
  return renderResolveStage(flow,s,state,getLayout(1180));
};
const mass=html('mass_summation',0,{defender_skill_id:'D'});
assert.ok(mass.includes('広域-合算')&&mass.includes('技D')&&!mass.includes('防御威力合計')&&!mass.includes('防御側 ·'));
assert.strictEqual((mass.match(/class="dice-row/g)||[]).length,2);
// 待機で反応した技は、宣言していた技ではなく実際に使った技を出す。
const waiting=html('reserved_guard',0,{defender_skill_id:'X',defender_skill_name:'とっさの守り'});
assert.ok(waiting.includes('とっさの守り')&&!waiting.includes('技OLD'));
const free=html('triple_free',0,{});
assert.strictEqual((free.match(/class="skill-plaque/g)||[]).length,1);
""")


def test_each_clash_rolls_and_each_blow_strikes_once():
    from tests.test_motion_fx_pr3_frontend import FLOW_SETUP

    _run_node("(async()=>{" + FLOW_SETUP + r"""
const samples=Object.fromEntries(JSON.parse(fs.readFileSync('tests/fixtures/multi_dice/samples.json','utf8')).map(s=>[s.id,s]));
const {resolveStageTiming}=await import('./static/js/battle/components/resolve_stage_timing.js');
flow._skillById=()=>({'属性':'斬撃'});
const play=(id,outcome='attacker_win')=>{
  const raw=samples[id].steps[0],keys=Object.keys(raw.exchange.start);
  const s={kind:raw.kind,exchange:raw.exchange,outcome,attackerActorId:keys[0],defenderActorId:keys[1],attackerSkillId:'A',defenderSkillId:'D'};
  let at=0;
  return resolveStageTiming(s).map((row,order)=>{
    calls.length=0;flow._activeStep=s;flow._stepStartedAt=Date.now()-at;at+=row.ms;
    playResolveStageFx(flow,{kind:s.kind,outcome,stage:row.stage,order},{characters:[]});
    return calls.map(c=>[...c]);
  });
};
const count=(rows,test)=>rows.flat().filter(c=>test(c[0],c[1])).length;
const longest=play('clash_longest');
assert.strictEqual(count(longest,n=>n==='power-roll'),10);
assert.strictEqual(count(longest,n=>n.startsWith('attack-')),1);
const free=play('triple_free');
assert.strictEqual(count(free,n=>n.startsWith('attack-')),3);
assert.deepStrictEqual(free.map(row=>row.filter(c=>c[0]==='resolve-damage').map(c=>c[1].amount)),[[],[],[],[10],[14],[17]]);
assert.ok(count(play('evade_win','defender_win'),(n,p)=>n.startsWith('attack-')&&p.mode==='draw')===3);
assert.strictEqual(count(play('evade_win','defender_win'),n=>n==='hit-react'),0);
})().catch(e=>{console.error(e);process.exitCode=1;});""")
