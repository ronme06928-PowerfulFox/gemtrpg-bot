from tests.test_motion_fx_frontend import _run_node, PLAYER_SETUP


def test_pr5_pure_render_light_and_cleanup():
    _run_node(r"""
const doc=makeDocument(), context={console}; const Fx=loadShared(context);
for(const mode of ['full','band'])for(const level of ['light','normal','rich']){
  const root=doc.createElement('div'), effect=Object.create(Fx.get('gem-blessing'));
  effect.mount(root,{mode,level,width:600,height:400,actorName:'長い名前'.repeat(50),skillName:'長い技'.repeat(80)});
  effect.render(.9);const expected=snapshot(root);effect.render(.2);effect.render(1.1);effect.render(.9);
  assert.equal(snapshot(root),expected); assert(effect.fit>=.55); if(mode==='full')assert(effect.nameFit>=.55);
  if(level==='light')assert(!root.children.some(c=>c.tagName==='canvas'));
  effect.render(Infinity);assert.equal(root.style.visibility,'hidden');
}
const title=doc.createElement('div');title.style.translate='2px 3px';title.style.filter='contrast(1.1)';
for(const level of ['light','normal']){
  const effect=Object.create(Fx.get('combat-conclusion')),root=doc.createElement('div');
  effect.mount(root,{outcome:'defeat',level,titleEl:title,card:{x:0,y:0,w:500,h:200},titleBox:{x:0,y:0,w:0,h:0}});
  effect.render(3.9);assert(title.style.filter.includes('0.68'));assert.equal(title.style.translate,level==='light'?'2px 3px':'0 8px');
  effect.render(.5);effect.render(3.9);effect.render(Infinity);assert.equal(title.style.translate,'2px 3px');assert.equal(title.style.filter,'contrast(1.1)');
}
""")


def test_pr5_conclusion_seek_and_player_finish_restore_original_styles():
    _run_node(PLAYER_SETUP + r"""
const {Fx,doc}=loadPlayer(),host=doc.createElement('div'),title=doc.createElement('div');
title.style.translate='1px 2px';title.style.filter='sepia(.2)';
for(const outcome of ['victory','defeat']){
 const item=Fx.play('combat-conclusion',{outcome,titleEl:title,text:'VICTORY',font:'40px serif',card:{x:0,y:0,w:500,h:200},titleBox:{x:100,y:50,w:300,h:50}},{host});
 item.fx.render(.4);const shot=snapshot(item.root);item.fx.render(1.3);item.fx.render(Infinity);item.fx.render(.4);assert.equal(snapshot(item.root),shot);
 Fx.finishAll(host);assert.equal(host.children.length,0);assert.equal(title.style.translate,'1px 2px');assert.equal(title.style.filter,'sepia(.2)');
}
const gem=Fx.play('gem-blessing',{mode:'full',width:600,height:400,actorName:'A',skillName:'B',image:'portrait.png'},{host});
gem.fx.render(.8);Fx.finishAll(host);assert.equal(host.children.length,0);assert.equal(gem.fx.cv.c.width,0);
""")
