"""計画74 PR74-13: 効果文を①②ごとに括る表示と、タイミングのボタン。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run_node(script):
    setup = r"""
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const window={},skillTagNames=JSON.parse(fs.readFileSync('data/skill_tag_names.json','utf8'));
const context=vm.createContext({window,console,skillTagNames});
const load=path=>vm.runInContext(fs.readFileSync(path,'utf8'),context);
load('static/js/common/skill_effect_text.js');
const {group,html}=window.SkillEffectText;
const clean=value=>JSON.parse(JSON.stringify(value));
const shape=(text,command)=>{const {common,dice}=clean(group(text,command));
 return [common.map(row=>row.timing+'|'+row.body),dice.map(({die,face,rows})=>[die,face,...rows.map(row=>row.timing+'|'+row.body)])];};
const hit='[[W-20|的中時]]';
"""
    result = subprocess.run(['node', '--input-type=module', '-e', setup + script], cwd=ROOT,
                            capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


def test_unnumbered_hit_is_shown_under_every_die():
    run_node(r"""
assert.deepEqual(shape(`(${hit}):出血2を付与。`,'3+1d6 【Ps-00 1d8斬り】'),[[],[['①','1d6','[[W-20|的中時]]|出血2を付与。']]]);
assert.deepEqual(shape(`(${hit}):出血2を付与。\n(②${hit}):再使用(1回まで)。`,'3+1d4+1d5 【Ps-04 乱斬】'),
 [[],[['①','1d4',`${hit}|出血2を付与。`],['②','1d5',`${hit}|出血2を付与。`,`${hit}|再使用(1回まで)。`]]]);
assert.deepEqual(shape('(的中時):出血2を付与','0+2d3')[1].map(row=>row.slice(0,2)),[['①','1d3'],['②','1d3']]);
// 番号のないダイスだけの技では、書いた番号だけを出す。技ダイスのない技は①。
assert.deepEqual(shape(`(②${hit}):破裂爆発。`,'4+2d4')[1].map(row=>row[0]),['②']);
assert.deepEqual(shape(`(${hit}):荊棘8を付与。`,'0'),[[],[['①','',`${hit}|荊棘8を付与。`]]]);
""")


def test_other_timings_are_ordered_and_text_without_timing_is_kept():
    run_node(r"""
assert.deepEqual(shape(`(${hit}):自分に出血氾濫。([[W-21|マッチ勝利時]]):出血を付与。([[W-19|使用時]]):FP+1。`,'15+1d6'),
 [['[[W-19|使用時]]|FP+1。','[[W-21|マッチ勝利時]]|出血を付与。'],[['①','1d6',`${hit}|自分に出血氾濫。`]]]);
assert.deepEqual(shape('再利用する。\n(マッチ終了時):行動不能になる。','6+1d4'),[['|再利用する。','マッチ終了時|行動不能になる。'],[]]);
assert.deepEqual(shape('(的中時) 亀裂1を付与(最大で3)。','6+1d4'),[[],[['①','1d4','的中時|亀裂1を付与(最大で3)。']]]);
assert.deepEqual(shape('(謎の時):何か。','6+1d4'),[['|(謎の時):何か。'],[]]);
assert.deepEqual(shape(`(②破壊されずに的中時):破裂爆発。(破壊されずに的中時):亀裂1。(牽制成功時):戦慄2。(マッチ敗北時):FP+1。`,'1+2d6'),
 [['牽制成功時|戦慄2。','マッチ敗北時|FP+1。'],[['①','1d6','破壊されずに的中時|亀裂1。'],['②','1d6','破壊されずに的中時|破裂爆発。','破壊されずに的中時|亀裂1。']]]);
assert.equal(html('',{command:'1d4',markupToHtml:String}),'');
""")


def test_all_master_skills_keep_their_text():
    run_node(r"""
const plain=text=>text.replace(/[\s:：()\[\]]/g,'');
const skills=Object.values(JSON.parse(fs.readFileSync('data/cache/skills_cache.json','utf8')));
let hits=0;
for(const skill of skills){
 const text=skill.発動時効果||'',{common,dice}=group(text,skill.チャットパレット);
 for(const row of [...common,...dice.flatMap(item=>item.rows)]) assert.ok(text.includes(row.body),skill.スキルID);
 const shown=new Set([...common,...dice.flatMap(item=>item.rows)].map(row=>row.body));
 let rest=text;for(const body of [...shown].sort((a,b)=>b.length-a.length))rest=rest.split(body).join('');
 assert.match(plain(rest),/^(?:[①-⑳]|W-\d+\||使用時|的中時|マッチ勝利時|マッチ敗北時|マッチ終了時|一方攻撃時|即時発動|戦闘開始時|ラウンド開始時|ラウンド終了時)*$/,skill.スキルID+rest);
 if(text.includes('的中時')){hits++;assert.ok(dice.length,skill.スキルID);}
}
assert.ok(hits>50);
""")


def test_detail_card_uses_rails_and_keeps_glossary_links():
    run_node(r"""
window.Glossary={escapeHtml:text=>String(text).replace(/</g,'&lt;'),parseMarkupToHTML:text=>`<i>${text}</i>`};
load('static/js/legacy_globals.js');
const card=window.formatSkillDetailHTML({発動時効果:`(${hit}):出血2`,チャットパレット:'3+1d6'});
assert.match(card,/class="fx-effect"/);assert.match(card,/class="fx-num"><b>1<\/b><small>1d6<\/small>/);
assert.ok(card.includes(`<i>${hit}</i>`));assert.ok(card.includes('<i>出血2</i>'));
""")


def test_timing_buttons_add_a_line_after_the_current_one():
    run_node(r"""
for(const name of ['json','glossary','info','text_tools','skill_dice'])load(`static/js/master_data/${name}.js`);
const tools=window.CatalogTextTools;
const term=(entry_id,display_name,deprecated=false)=>({entry_id,deprecated,payload:{display_name,category:'タイミング'}});
const entries=[term('W-88','破壊されずに的中時'),term('W-89','牽制成功時'),term('W-20','的中時'),term('W-19','使用時'),term('W-21','マッチ勝利時'),term('W-22','マッチ敗北時',true),term('W-26','ラウンド終了時')];
assert.deepEqual(clean(tools.timingHeads(entries,2,[2],true)).map(row=>row.label),
 ['使用時','マッチ勝利時','牽制成功時','①的中時','②的中時','②破壊されずに的中時']);
assert.deepEqual(clean(tools.timingHeads(entries,1,[0])).map(row=>row.label),['使用時','マッチ勝利時','的中時']);
assert.equal(tools.timingHeads(entries,1,[1])[3].head,'([[W-88|破壊されずに的中時]]):');
assert.deepEqual(clean(tools.timingHeads(entries,1)).map(row=>[row.label,row.head]),
 [['使用時','([[W-19|使用時]]):'],['マッチ勝利時','([[W-21|マッチ勝利時]]):'],['的中時','([[W-20|的中時]]):']]);
assert.deepEqual(clean(tools.timingHeads(entries,2)).slice(2).map(row=>[row.label,row.head]),
 [['①的中時','(①[[W-20|的中時]]):'],['②的中時','(②[[W-20|的中時]]):']]);
assert.deepEqual(clean(tools.insertHead('',0,'(X):')),{value:'(X):',caret:4});
assert.deepEqual(clean(tools.insertHead('一\n二',0,'(X):')),{value:'一\n(X):\n二',caret:6});
assert.deepEqual(clean(tools.insertHead('一\n \n二',2,'(X):')),{value:'一\n(X):\n二',caret:6});
assert.deepEqual(clean(tools.insertHead('一',1,'(X):')),{value:'一\n(X):',caret:6});
""")


def test_only_effect_field_gets_timing_buttons():
    run_node(r"""
for(const name of ['json','glossary','info','text_tools','skill_text_help','skill_notes','skill_dice','skill_text','skill_effects','skill_inputs','editor','skill'])load(`static/js/master_data/${name}.js`);
window.CatalogSkill.configure({effect_types:{},custom_effects:{},common_fields:{}},{});
const payload={...window.CatalogSkill.defaults(),ダイス威力:'+1d4+1d5',特記処理:{hard_dice:[2],tags:['牽制スキル']}};
for(const form of [window.CatalogSkill.form(payload),window.CatalogSkillText.renderForm(payload,'',null,{})]){
 assert.deepEqual([...form.matchAll(/<textarea[^>]*data-catalog-dice="(\d+)" data-catalog-hard="2" data-catalog-curb[^>]*>/g)].map(match=>[match[1],/data-field="発動時効果"/.test(match[0])]),[['2',true]]);
}
""")


def test_declare_tooltip_shows_the_whole_effect_without_links():
    run_node(r"""
globalThis.window=window;
const {declarePanel:panel}=await import('./static/js/battle/components/DeclarePanel.js');
Object.assign(panel,{_skillNameForActor:()=>'仮',_buildQuickPreviewFromSkill:()=>null});
window.allSkillData={'Ps-00':{発動時効果:`(${hit}):${'あ'.repeat(200)}<b>`,チャットパレット:'3+1d6'}};
const card=panel._buildTooltipHtml('Ps-00',{});
assert.match(card,/fx-num"><b>1<\/b>/);assert.ok(card.includes('あ'.repeat(200)+'&lt;b&gt;'));
assert.ok(card.includes('>的中時<'));assert.doesNotMatch(card,/\[\[/);
""")
