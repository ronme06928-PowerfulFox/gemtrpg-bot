"""PR60-16: 保存時の下書き作成と、未保存のまま移る操作。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SETUP = r"""
import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
class Element {
 constructor(){this.innerHTML='';this.textContent='';this.hidden=false;this.isConnected=true;this.dataset={};this.nodes=new Map();this.listeners=new Map();this.classList={add(){},remove(){},toggle(){}};}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Element());return this.nodes.get(s);}
 querySelectorAll(){return [];}setAttribute(){}removeAttribute(){}focus(){}focus(){}
 addEventListener(type,fn){this.listeners.set(type,fn);}removeEventListener(type){this.listeners.delete(type);}
}
const events=new Map(),window={Glossary:{parseMarkupToHTML:value=>value},addEventListener:(t,f)=>events.set(t,f),removeEventListener:t=>events.delete(t)};
const context=vm.createContext({window,console,setTimeout,clearTimeout});
context.skillTagNames=JSON.parse(fs.readFileSync('data/skill_tag_names.json','utf8'));
vm.runInContext('const catalogNoCorrectionNotes = '+fs.readFileSync('data/skill_no_correction_notes.json','utf8'),context);
for(const name of ['json','glossary','buff','resources','skill_effects','skill_inputs','editor','review','info','skill_notes','skill_text_help','skill_dice','skill_text','skill','text_tools','power','effect_requests','workspace_parts','workspace'])vm.runInContext(fs.readFileSync(`static/js/master_data/${name}.js`,'utf8'),context);
const tick=()=>new Promise(r=>setTimeout(r,0));
let calls=[],owner='author',status='draft',revision=3,failed=false,closed=0,focused;
const all={glossary:window.CatalogGlossary,buff:window.CatalogBuff,skill:window.CatalogSkill,...window.CatalogResources};
const records=Object.fromEntries(Object.entries(all).map(([kind,model])=>[kind,{entry_id:kind==='skill'?'Ps-01':`${kind}-01`,revision:3,payload:model.defaults()}]));
let savedDraft;
window.CatalogApi={overview:async()=>({counts:{},pending:[]}),user:async()=>({user_id:'author',is_catalog_author:true}),
 list:async kind=>({entries:[records[kind]],drafts:savedDraft?.kind===kind?[savedDraft]:[]}),
 history:async()=>({history:[]}),references:async()=>({references:[],outgoing:[]}),
 effectSchemas:async()=>({effect_types:{},custom_effects:{},common_fields:{}}),
 create:async(kind,target,prefix)=>{calls.push('create');return {id:1,kind,target_id:target||'X-01',id_prefix:prefix,status,created_by:owner,base_revision:revision,payload:records[kind].payload};},
 save:async(id,payload)=>{calls.push('save');if(failed)throw Error('保存失敗');savedDraft={id,kind:activeKind,target_id:records[activeKind].entry_id,status:'draft',created_by:'author',payload,base_revision:3};return savedDraft;}};
let activeKind='glossary';const panel=new Element();const controller=window.mountCatalogWorkspace(panel,{onClose:()=>closed++});
const click=async dataset=>{const control={dataset,disabled:false,isConnected:true,focus(){focused=this;},closest:s=>s==='button'?control:null,hasAttribute:()=>false};panel.listeners.get('click')({target:control});await tick();};
const input=async()=>{panel.listeners.get('input')({target:{id:'cat-json-input',dataset:{},value:JSON.stringify({...records[activeKind].payload,extra:'changed'}),hasAttribute:()=>false}});await tick();};
await tick();
"""


def run_node(script):
    result = subprocess.run(['node', '--input-type=module', '-e', SETUP + script],
                            cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


def test_edit_is_local_for_all_kinds_and_first_save_creates_once():
    run_node(r"""
for(const kind of Object.keys(all)) {
 activeKind=kind;savedDraft=null;calls=[];
 if(kind!=='glossary')await click({kind});
 assert.doesNotMatch(panel.querySelector('.cat-scene').innerHTML,/class="cat-badge" data-status="公開中"/);
 await click({action:'edit'});assert.deepEqual(calls,[]);
 await click({action:'back'});assert.deepEqual(calls,[]);
 await click({action:'edit'});await click({action:'save'});assert.deepEqual(calls,['create','save']);
 await click({action:'save'});assert.deepEqual(calls,['create','save','save']);
 await click({action:'back'});
}
controller.destroy();assert.equal(events.size,0);
""")


def test_catalog_marks_in_browse_filter_edit_and_review():
    run_node(r"""
const labels={enemy:'敵専用',known:'図鑑に最初から載せる'};
window.CatalogApi.overview=async()=>({counts:{},pending:[],marks:{kinds:['buff','passive','item'],labels}});
const originList=window.CatalogApi.list;
window.CatalogApi.list=async kind=>kind==='buff'
  ? {entries:[records.buff,{...records.buff,entry_id:'buff-02',payload:{...records.buff.payload,marks:['enemy']}}],drafts:[]}
  : originList(kind);
await controller.refresh();
await click({kind:'buff'});
window.CatalogApi.inspect=async (kind,payload,id)=>({problems:kind==='buff' && id==='buff-01' && payload.marks.includes('known')
  ? [{level:'warning',field:'effect',message:'検査の注意'}] : []});
const output=selector=>panel.querySelector(selector).innerHTML;
const inputControl=(dataset,value,checked)=>panel.listeners.get('input')({target:{dataset,value,checked,hasAttribute:()=>false}});
assert.match(output('.cat-scene'),/data-filter="mark"/);
assert.match(output('#cat-records'),/敵専用/);
inputControl({filter:'mark'},'enemy');
assert.doesNotMatch(output('#cat-records'),/buff-01/);
assert.match(output('#cat-detail'),/敵専用/);
inputControl({filter:'mark'},'');
await click({record:'entry:buff-01'});
activeKind='buff';
await click({action:'edit'});
assert.match(output('#cat-input-content'),/type="checkbox" data-mark="enemy"/);
inputControl({mark:'known'},'known',true);
await new Promise(resolve=>setTimeout(resolve,300));
assert.match(output('#cat-live-problems'),/検査の注意/);
assert.deepEqual(calls,[]);
await click({action:'save'});
assert.deepEqual(Array.from(savedDraft.payload.marks),['known']);
const review=window.CatalogReview.rows(all.buff,{},savedDraft.payload,{marks:labels});
assert.equal(review.find(row=>row.key==='marks').after,'図鑑に最初から載せる');
controller.destroy();
""")


def test_reference_links_follow_deprecated_entries_and_unwind_until_manual_selection():
    run_node(r"""
const detail=panel.querySelector('#cat-detail'), metadata=panel.querySelector('#cat-metadata');
const ref=(kind,path)=>({kind,entry_id:records[kind].entry_id,display_name:kind,path});
records.buff.deprecated=true;
window.CatalogApi.references=async kind=>kind==='skill'
  ? {references:[],outgoing:[ref('buff','effect.buff_id'),ref('buff','effect.buff_name')]}
  : {references:[ref('glossary','long')],outgoing:[]};
await click({kind:'skill'});
assert.match(metadata.innerHTML,/参照している物（1件）/);
assert.match(metadata.innerHTML,/effect\.buff_id.*effect\.buff_name/s);
await click({action:'goto',targetKind:'buff',target:records.buff.entry_id});
assert.equal(controller.kind(),'buff');
assert.match(detail.innerHTML,/data-action="reference-back"/);
assert.match(panel.querySelector('.cat-scene').innerHTML,/data-status="deprecated" class="is-active"/);
await click({action:'goto',targetKind:'glossary',target:records.glossary.entry_id});
assert.equal(controller.kind(),'glossary');
await click({action:'reference-back'});assert.equal(controller.kind(),'buff');
await click({action:'reference-back'});assert.equal(controller.kind(),'skill');
assert.doesNotMatch(detail.innerHTML,/data-action="reference-back"/);
await click({action:'goto',targetKind:'buff',target:records.buff.entry_id});
await click({record:`entry:${records.buff.entry_id}`});
assert.doesNotMatch(detail.innerHTML,/data-action="reference-back"/);
await click({action:'edit'});
await click({action:'goto',targetKind:'glossary',target:records.glossary.entry_id});
assert.equal(controller.kind(),'buff');
assert.match(panel.querySelector('.cat-message').textContent,/編集/);
controller.destroy();
""")


def test_three_choices_beforeunload_and_failed_save_keep_editor():
    run_node(r"""
await click({action:'edit'});await click({section:'json'});await input();
let prevented=false;events.get('beforeunload')({preventDefault(){prevented=true;}});assert.equal(prevented,true);
await click({action:'back'});assert.match(panel.querySelector('.cat-leave-overlay').innerHTML,/下書きを保存して移る/);
await click({leave:'cancel'});assert.equal(focused.dataset.action,'back');assert.deepEqual(calls,[]);assert.match(panel.querySelector('.cat-scene').innerHTML,/cat-editor/);
await click({action:'back'});await click({leave:'discard'});assert.deepEqual(calls,[]);assert.doesNotMatch(panel.querySelector('.cat-scene').innerHTML,/cat-editor/);
await click({action:'edit'});await click({section:'json'});await input();
failed=true;await click({action:'back'});await click({leave:'save'});
assert.deepEqual(calls,['create','save']);assert.match(panel.querySelector('.cat-scene').innerHTML,/cat-editor/);
assert.match(panel.querySelector('.cat-message').textContent,/保存失敗/);
failed=false;await click({action:'close'});await click({leave:'save'});assert.equal(closed,1);
assert.deepEqual(calls,['create','save','save']);controller.destroy();
""")


def test_concurrent_foreign_or_pending_draft_is_not_overwritten():
    run_node(r"""
for(const conflict of ['foreign','pending','new-revision']) {
 owner=conflict==='foreign'?'other':'author';status=conflict==='pending'?'pending':'draft';calls=[];
 revision=conflict==='new-revision'?4:3;
 await click({action:'edit'});await click({action:'save'});assert.deepEqual(calls,['create']);
 assert.match(panel.querySelector('.cat-scene').innerHTML,/cat-editor/);
 await click({action:'back'});
}
savedDraft={id:2,kind:'glossary',target_id:records.glossary.entry_id,status:'pending',created_by:'other',payload:records.glossary.payload,base_revision:3};
await controller.refresh();calls=[];await click({action:'edit'});
assert.deepEqual(calls,[]);assert.doesNotMatch(panel.querySelector('.cat-scene').innerHTML,/cat-editor/);
assert.match(panel.querySelector('.cat-scene').innerHTML,/data-status="pending" class="is-active"/);
controller.destroy();
""")


def test_invalid_skill_field_still_counts_as_unsaved_input():
    run_node(r"""
activeKind='skill';await click({kind:'skill'});await click({action:'edit'});
panel.listeners.get('input')({target:{dataset:{ruleField:'power_bonus',valueType:'json'},value:'{',tagName:'INPUT',hasAttribute:()=>false}});
assert.equal(panel.querySelector('#cat-dirty-badge').hidden,false);
await click({action:'back'});assert.equal(panel.querySelector('.cat-leave-overlay').hidden,false);
await click({leave:'save'});assert.deepEqual(calls,[]);assert.match(panel.querySelector('.cat-scene').innerHTML,/cat-editor/);
controller.destroy();
""")


def test_known_mark_field_only_for_hidden_entries():
    run_node(r"""
const labels={enemy:'敵専用',known:'図鑑に最初から載せる'};
window.CatalogApi.overview=async()=>({counts:{},pending:[],marks:{kinds:['buff','passive','item','skill'],labels}});
await controller.refresh();
activeKind='buff';
await click({kind:'buff'});
await click({action:'edit'});
assert.doesNotMatch(panel.querySelector('#cat-input-content').innerHTML,/data-mark="known"/);
records.buff.payload.marks=['enemy'];
await click({action:'back'});
await click({action:'edit'});
assert.match(panel.querySelector('#cat-input-content').innerHTML,/data-mark="known"/);
await click({action:'back'});
activeKind='skill';
await click({kind:'skill'});
await click({action:'edit'});
assert.doesNotMatch(panel.querySelector('#cat-input-content').innerHTML,/data-mark="known"/);
await click({action:'back'});
records.skill.entry_id='E-01';
await controller.refresh();
await click({skillCategory:'E'});
await click({action:'edit'});
assert.match(panel.querySelector('#cat-input-content').innerHTML,/data-mark="known"/);
controller.destroy();
""")
