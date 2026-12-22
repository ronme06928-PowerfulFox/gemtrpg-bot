"""計画57 PR57-1: 舞台の共通座標、描画、画面への収まり。"""
from tests.test_motion_fx_frontend import ROOT, _run_node


def test_resolve_stage_uses_trace_identity_when_attacker_is_missing_from_live_roster():
    _run_node(r"""
(async()=>{
 const {ResolveFlowPanel}=await import('./static/js/battle/components/ResolveFlowPanel.js');
 const {renderResolveStage}=await import('./static/js/battle/components/resolve_stage.js');
 const {getLayout}=await import('./static/js/battle/components/resolve_stage_layout.js');
 const flow=new ResolveFlowPanel();
 flow._skillById=()=>({'デフォルト名称':'死ね'});
 const state={characters:[{id:'ally',name:'冒険者'}],slots:{attack:{actor_id:'ally'}}};
 const step=flow._normalizeTraceEntry({kind:'mass_individual',attacker_slot_id:'attack',
   attacker_actor_id:'char_s_enemy',defender_actor_id:'ally',outcome_payload:{skill_id:'E-14'},
   actor_visuals:{char_s_enemy:{id:'char_s_enemy',type:'enemy',name:'マンティス・ヨールド',image:'/mantis.png'}}},0,state);
 const html=renderResolveStage(flow,step,state,getLayout(1180));
 assert.match(html,/combatant attacker enemy/);
 assert.match(html,/src="\/mantis.png" alt="マンティス・ヨールド"/);
 assert.match(html,/class="character-name" title="マンティス・ヨールド"/);
})().catch(e=>{console.error(e);process.exitCode=1;});
""")


def test_stage_layout_is_shared_with_preview_and_fits_available_height():
    _run_node(r"""
(async()=>{
 const prod=await import('./static/js/battle/components/resolve_stage_layout.js');
 const preview=await import('./scripts/resolve_preview/layout.mjs');
 assert.strictEqual(prod.getLayout,preview.getLayout);
 for(const width of [1180,660]) {
  const l=prod.getLayout(width);
  const fit=prod.fitStage(l,width,768);
  assert.strictEqual(fit.copyHeight,Math.min(l.copyHeight,768-108-l.cardHeight-14));
  // 高さが足りなくても説明は本文2行の欄を残し、その分だけ縮める。説明の無い段は0のまま。
  const tiny=prod.fitStage(l,width,400);
  assert.strictEqual(tiny.copyHeight,l.minCopyHeight);assert.ok(tiny.scale*tiny.height<=292+1e-9);
  assert.strictEqual(prod.fitStage({...l,copyHeight:0},width,400).copyHeight,0);
  assert.strictEqual(prod.damageCeiling(l,prod.damageBase(l,'attacker'),'dice'),l.damage.height-42-23);
 }
 assert.deepStrictEqual([prod.getLayout(1180).minCopyHeight,prod.getLayout(660).minCopyHeight],[100,128]);
 // 組は実際に出る札の文字（plaqueFont×縮小率）が大きい方（同じなら1180）。少し縮む1180を、縮まない660より小さく見せない。
 const pick=(map,height)=>prod.pickStageLayout(map*0.92,height).width;
 assert.deepStrictEqual([pick(1448,945),pick(1071,730),pick(905,650),pick(644,650),pick(527,650),pick(1340,717),pick(760,900)],
  [1180,1180,1180,660,660,1180,660]);
 const font=(l,map,height)=>l.plaqueFont*prod.fitStage(l,map*0.92,height).scale;
 for(const [map,height] of [[1448,945],[1071,730],[905,650],[644,650],[1340,717]]) {
  const chosen=font(prod.pickStageLayout(map*0.92,height),map,height);
  for(const width of [1180,660]) assert.ok(chosen>=font(prod.getLayout(width),map,height));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
""")


def test_resolve_panel_picks_the_layout_from_the_map_width():
    source = (ROOT / 'static/js/battle/components/ResolveFlowPanel.js').read_text(encoding='utf-8')
    assert 'pickStageLayout(' in source
    assert '<= 980' not in source


def test_stage_markup_covers_kinds_missing_portraits_and_skill_text():
    _run_node(r"""
(async()=>{
 const {ResolveFlowPanel}=await import('./static/js/battle/components/ResolveFlowPanel.js');
 const {renderResolveStage}=await import('./static/js/battle/components/resolve_stage.js');
 const {getLayout}=await import('./static/js/battle/components/resolve_stage_layout.js');
 const {isOneSided}=await import('./static/js/battle/components/resolve_exchange.js');
 const {exchangeOf}=await import('./scripts/fx_gallery/exchange.mjs');
 const flow=new ResolveFlowPanel();
 flow._skillById=id=>({'デフォルト名称':'技'+id,'属性':'斬撃','コスト':'[[W-01|出血]]3','発動時効果':'  ','特記':'<注記>'});
 const state={characters:[{id:'a',name:'攻撃'},{id:'b',name:'防御',image:'/b.png'}],slots:{}};
 for(const kind of ['clash','one_sided','mass_individual','mass_summation','fizzle']) {
  const step={kind,attackerActorId:'a',defenderActorId:'b',attackerSkillId:'S-1',defenderSkillId:'S-2',outcome:'attacker_win',
   exchange:kind==='fizzle'?null:exchangeOf({actors:['a','b'],powers:kind==='one_sided'?[9,null]:[9,5]})};
  const html=renderResolveStage(flow,step,state,getLayout(1180));
  assert.ok(html.includes('silhouette-initial'));assert.ok(html.includes('/b.png'));
  assert.ok(html.includes('出血3')&&!html.includes('[[W-01|'));
  assert.ok(html.includes('&lt;注記&gt;')&&!html.includes('data-field="発動時効果"'));
  const unarmed=kind!=='fizzle'&&isOneSided(step);
  assert.strictEqual((html.match(/class="skill-plaque/g)||[]).length,unarmed?1:2);
  assert.ok(html.includes(kind==='fizzle'?'不発':unarmed?flow._kindLabel(kind):'VS'));
  for(const old of ['power-detail','resolve-flow-versus','participant-chip','summation-chips']) assert.ok(!html.includes(old));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
""")


def test_nonrolling_defenders_have_only_their_portrait_and_name_except_fizzle():
    _run_node(r"""
(async()=>{
 const {ResolveFlowPanel}=await import('./static/js/battle/components/ResolveFlowPanel.js');
 const {renderResolveStage}=await import('./static/js/battle/components/resolve_stage.js');
 const {getLayout}=await import('./static/js/battle/components/resolve_stage_layout.js');
 const flow=new ResolveFlowPanel();
 flow._skillById=id=>({'デフォルト名称':id,'コスト':id==='S-2'?'DEFENDER_TEXT':'ATTACKER_TEXT'});
 const state={characters:[{id:'a',name:'攻撃'},{id:'d',name:'防御'}],slots:{}};
 const {exchangeOf}=await import('./scripts/fx_gallery/exchange.mjs');
 const free=exchangeOf({powers:[9,null]}),both=exchangeOf();
 const cases=[
  ['one_sided',free,true,'一方攻撃'],
  ['mass_individual',free,true,'広域-個別'],
  ['mass_individual',both,false,'VS'],
  ['mass_summation',both,false,'VS'],
  ['fizzle',null,false,'不発'],
 ];
 for(const width of [1180,660])for(const [kind,exchange,unarmed,central] of cases) {
  const step={kind,exchange,attackerActorId:'a',defenderActorId:'d',attackerSkillId:'S-1',defenderSkillId:'S-2'};
  const html=renderResolveStage(flow,step,state,getLayout(width));
  const defender=html.split('<div class="combatant defender')[1].split('<div class="damage-lane"')[0];
  assert.ok(defender.includes('class="portrait')&&defender.includes('class="character-name"'));
  assert.strictEqual(defender.includes('class="skill-plaque'),!unarmed);
  assert.strictEqual(defender.includes('class="gem '),!unarmed);
  assert.strictEqual(html.includes('<section class="description defender">'),!unarmed);
  assert.strictEqual(html.includes('DEFENDER_TEXT'),!unarmed);
  assert.ok(html.includes(`data-anchor="clash">${central}</div>`));
  if(kind==='fizzle')assert.ok(html.includes(' fizzle"'));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
""")


def test_stage_fx_use_the_design_coordinates_of_their_side():
    _run_node(r"""
(async()=>{
 const {getLayout,stageFxPlacement,damageBase,damageCeiling}=await import('./static/js/battle/components/resolve_stage_layout.js');
 for(const width of [1180,660])for(const side of ['attacker','defender']) {
  const layout=getLayout(width),place=(name,kind)=>stageFxPlacement(layout,name,side,kind);
  const damage=place('resolve-damage','dice');
  assert.deepStrictEqual([damage.anchor,damage.left,damage.top],['damage:'+side,layout.damage.width/2,layout.damage.height-42]);
  assert.strictEqual(damage.ceiling,damageCeiling(layout,damageBase(layout,side),'dice'));
  const ko=place('ko-shatter');
  assert.deepStrictEqual([ko.width,ko.height,ko.classes],[width/2,layout.arenaHeight,'half-ko '+side]);
  assert.strictEqual(place('power-roll').anchor,'power:'+side);
  const band=place('effect-band');
  assert.deepStrictEqual([band.left,band.top,band.width],[side==='attacker'?0:layout.band.width,layout.band.height,layout.band.width*2]);
  const shade=place('clash-shade');
  assert.deepStrictEqual([shade.left,shade.width,shade.height],[width*(side==='attacker'?0.25:0.75),width/2,layout.arenaHeight]);
  // 攻撃は受けた側の立ち絵の胸（上から45%）が命中の点。引き分けだけ舞台の中央。打撃だけは上から70%（腰）。
  const portraitX=layout.portraitInset+layout.portraitWidth/2;
  for(const name of ['attack-slash','attack-strike','attack-pierce','attack-flash']) {
   const hit=place(name,'hit'),below=name==='attack-strike'?0.3:0.55;
   assert.deepStrictEqual([hit.anchor,hit.left,hit.top,hit.width,hit.height],['arena',side==='attacker'?portraitX:width-portraitX,layout.arenaHeight-layout.portraitBottom-layout.portraitHeight*below,layout.portraitWidth*1.5,layout.portraitHeight]);
   const draw=place(name,'draw');
   assert.deepStrictEqual([draw.left,draw.top],[width/2,layout.arenaHeight*0.48]);
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
""")


def test_fit_names_shrinks_to_eighty_percent_then_leaves_css_ellipsis():
    _run_node(r"""
(async()=>{
 const {fitNames}=await import('./static/js/battle/components/resolve_stage.js');
 const titles=[100,120,200].map(scrollWidth=>({scrollWidth,clientWidth:100,style:{}}));
 global.getComputedStyle=()=>({fontSize:'30px'});
 fitNames({querySelectorAll:()=>titles});
 assert.deepStrictEqual(titles.map(t=>t.style.fontSize),['','25px','24px']);
 const css=fs.readFileSync('static/css/modules/visual_battle.css','utf8');
 assert.ok(/\.skill-name \{[^}]*text-overflow: ellipsis/.test(css));
 assert.ok(/\.narrow \.description-tabs \{ display: flex;/.test(css));
 assert.ok(css.includes('.skill-copy { flex: 1; min-height: 0; overflow-y: auto;'));
 assert.ok(!css.includes('.resolve-flow-versus'));
})().catch(e=>{console.error(e);process.exitCode=1;});
""")
