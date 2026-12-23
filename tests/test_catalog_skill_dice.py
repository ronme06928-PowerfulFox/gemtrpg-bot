"""計画74 PR74-6: ダイスを1個ずつ扱う入力、打の指定、強硬、マッチ威力の文章。"""
from tests.test_catalog_skill_editor import run_node as skill
from tests.test_catalog_skill_text import run_node as text


def test_dice_text_and_rows_convert_both_ways():
    skill(r"""
const dice=window.CatalogSkillDice, plain=value=>JSON.parse(JSON.stringify(value));
for(const [value,faces] of [['+0',[]],['+1d3+2d4',[3,4,4]],['+2d0',[0,0]]]){
 assert.deepEqual(plain(dice.parse(value)),faces);assert.equal(dice.compose(dice.parse(value)),value);
}
assert.equal(dice.compose([4,4,3]),'+2d4+1d3');
for(const value of ['+5','-1d6','+1d4+1d{物理補正}','+65d4'])assert.equal(dice.parse(value),null,value);
assert.deepEqual([1,2,20,21].map(dice.mark),['①','②','⑳','21番目']);
""")


def test_dice_actions_move_effect_and_hard_numbers():
    skill(r"""
const plain=value=>JSON.parse(JSON.stringify(value));
const start={...model.defaults(),分類:'物理',ダイス威力:'+1d3+2d4',特記処理:{schema:'skill_json_rule_v2',hard_dice:[1,3],
 effects:[{type:'APPLY_STATE',timing:'HIT',state_name:'出血',value:4,die:3},{type:'APPLY_STATE',timing:'WIN',state_name:'出血',value:1}]}};
start.チャットパレット=model.palette(start,'Ps-90');
const before=JSON.stringify(start), change=(payload,...args)=>model.changeDice(payload,'Ps-90',...args);
let up=change(start,'up',3);
assert.deepEqual(plain([up.ダイス威力,up.特記処理.effects[0].die,up.特記処理.hard_dice]),['+1d3+2d4',2,[1,2]]);
up=change(up,'up',2);
assert.deepEqual(plain([up.ダイス威力,up.特記処理.effects[0].die,up.特記処理.hard_dice]),['+1d4+1d3+1d4',1,[1,2]]);
const removed=change(start,'remove',2);
assert.deepEqual(plain([removed.ダイス威力,removed.特記処理.effects[0].die,removed.特記処理.hard_dice]),['+1d3+1d4',2,[1,2]]);
assert.throws(()=>change(start,'remove',3),/③には効果が付いています/);
const none=change(change(start,'hard',1,false),'hard',3,false);
assert.ok(!('hard_dice' in none.特記処理));
assert.deepEqual(plain(change(none,'hard',2,true).特記処理.hard_dice),[2]);
assert.equal(change(start,'add').ダイス威力,'+1d3+3d4');
assert.equal(change(start,'faces',2,'8').ダイス威力,'+1d3+1d8+1d4');
assert.throws(()=>change(start,'faces',2,''),/0以上の整数/);
const added=change(start,'effect',2);
assert.deepEqual(plain(added.特記処理.effects.at(-1)),{type:'APPLY_STATE',timing:'HIT',target:'target',die:2});
assert.equal(change({...start,ダイス威力:'+64d4'},'faces',1,'4').ダイス威力,'+64d4');
assert.throws(()=>change({...start,ダイス威力:'+64d4'},'add'),/64個まで/);
assert.equal(JSON.stringify(start),before);
// パレットが項目どおりなら一緒に変わる。手書きなら触らない。
assert.equal(change(start,'add').チャットパレット,model.palette(change(start,'add'),'Ps-90'));
assert.equal(change({...start,チャットパレット:'手書き'},'add').チャットパレット,'手書き');
""")


def test_dice_form_shows_rows_hard_and_effects():
    skill(r"""
const payload={...model.defaults(),分類:'物理',ダイス威力:'+1d3+1d4',特記処理:{hard_dice:[2],effects:[{type:'APPLY_STATE',timing:'HIT',target:'target',state_name:'出血',value:4,die:2}]}};
const html=model.form(payload,{},{section:'body'});
assert.equal((html.match(/data-dice-faces=/g)||[]).length,2);assert.equal((html.match(/data-dice-hard=/g)||[]).length,2);
assert.match(html,/data-dice-hard="2" checked/);assert.match(html,/②<\/strong>/);assert.match(html,/出血/);
const guard=model.form({...payload,分類:'防御',特記処理:{},ダイス威力:'+1d6'},{},{section:'body'});
assert.doesNotMatch(guard,/data-dice-hard|この打に効果を追加/);
assert.match(model.form({...payload,ダイス威力:'+0'},{},{section:'body'}),/ダイスなし（1打）/);
assert.match(html,/①の面数に物理補正を加算/);assert.match(guard,/①の面数に生命力÷4を加算/);
assert.match(model.form({...payload,ダイス威力:'+5'},{},{section:'body'}),/data-field="ダイス威力"/);
""")


def test_effect_card_offers_die_and_limit_only_on_hit():
    skill(r"""
const plain=value=>JSON.parse(JSON.stringify(value));
const hit={type:'APPLY_STATE',timing:'HIT',target:'target',state_name:'出血',value:4,die:2,limit:1};
const html=effects.form(hit,0,schemas,{},3);
assert.match(html,/各打/);assert.match(html,/value="2" selected[^>]*>②/);assert.match(html,/回数の上限/);assert.match(html,/的中時②/);
assert.doesNotMatch(effects.form({...hit,timing:'WIN',die:undefined,limit:undefined},0,schemas,{},3),/回数の上限/);
assert.match(effects.form({...hit,timing:'HIT_UNBROKEN'},0,schemas,{},3),/破壊されずに的中時②[\s\S]*回数の上限/);
assert.equal(effects.setField(hit,'timing','HIT_UNBROKEN').die,2);
const again=effects.form({type:'REUSE_DIE',timing:'HIT',die:1,limit:2},0,schemas,{},2);
assert.equal((again.match(/data-effect-path="die"/g)||[]).length,1);assert.equal((again.match(/data-effect-path="limit"/g)||[]).length,1);
assert.deepEqual(plain(effects.setField(hit,'timing','WIN')),{type:'APPLY_STATE',timing:'WIN',target:'target',state_name:'出血',value:4});
const changed=effects.changeType(hit,'DAMAGE_BONUS',schemas);
assert.equal(changed.die,2);assert.equal(changed.limit,1);
""")


def test_text_reads_and_writes_die_limit_hard_and_match_power():
    text(r"""
const parse=input=>{const made=reader.parse(input);assert.deepEqual(JSON.parse(JSON.stringify(made.errors)),[],JSON.stringify(input));return JSON.parse(JSON.stringify(made.rule));};
const reason=input=>{const made=reader.parse(input);assert.equal(made.rule,null,JSON.stringify(input));return made.errors.map(row=>row.reason).join();};
const bleed={type:'APPLY_STATE',timing:'HIT',target:'target',state_name:'出血',value:4};
assert.deepEqual(parse({trigger:'(②的中時):出血4を付与。(的中時):出血4を付与(1回まで)。'}).effects,[{...bleed,die:2},{...bleed,limit:1}]);
assert.deepEqual(parse({trigger:'（②的中時）：出血4を付与。出血4を付与（3回まで）。'}).effects,[{...bleed,die:2},{...bleed,die:2,limit:3}]);
assert.deepEqual(parse({trigger:'(②的中時):このダイスを再使用(2回まで)。'}).effects.map(({type,die,limit})=>({type,die,limit})),[{type:'REUSE_DIE',die:2,limit:2}]);
assert.deepEqual(parse({trigger:'(②破壊されずに的中時):出血4を付与(1回まで)。(牽制成功時):出血4を付与。'}).effects,
 [{...bleed,timing:'HIT_UNBROKEN',die:2,limit:1},{...bleed,timing:'CURB_SUCCESS'}]);
assert.deepEqual(parse({note:'(強硬スキル:③②)。'}).hard_dice,[2,3]);
assert.equal(parse({note:'対象に亀裂があるなら、このスキルのマッチ威力+2。'}).power_bonus[0].apply_to,'match');
assert.equal(parse({trigger:'(使用時):このラウンドで、自分の使用する攻撃スキルのマッチ威力+2。'}).effects[0].data.apply_to,'match');
assert.match(reason({trigger:'(②勝利時):出血4を付与。'}),/的中時だけ/);
assert.match(reason({trigger:'(勝利時):出血4を付与(1回まで)。'}),/的中時だけ/);
assert.match(reason({trigger:'(的中時):このダイスを再使用。'}),/②的中時/);
assert.match(reason({trigger:'(的中時):FPを2消費し、このスキルを再使用。'}),/コストは付けられません/);
assert.match(reason({note:'(強硬スキル)。'}),/強硬スキル:①/);
assert.ok(reader.parse({note:'対象に亀裂があるなら、このスキルの最終威力+2。'}).errors.length);

const writer=window.CatalogSkillText.createWriter(fixture.references), same=window.CatalogSkillText.sameMeaning;
const rule={schema:'skill_json_rule_v2',hard_dice:[2,3],
 power_bonus:[{operation:'FIXED',value:2,apply_to:'match',condition:{source:'target',param:'亀裂',operator:'GTE',value:1}}],
 effects:[{...bleed,die:2},{...bleed,timing:'HIT_UNBROKEN',die:3},{...bleed,timing:'CURB_SUCCESS'},{...bleed,value:1},{...bleed,value:2,die:2,limit:1},{type:'REUSE_DIE',timing:'HIT',die:3,limit:2},
  {type:'APPLY_BUFF',timing:'PRE_MATCH',target:'self',buff_id:'Bu-32',lasting:1,data:{value:2,apply_to:'match'}}]};
const payload={分類:'物理',コスト:'',発動時効果:'',特記:'',特記処理:rule}, made=writer.write(payload);
assert.equal(made.unknown.length,0,JSON.stringify(made.unknown));
assert.match(made.発動時効果,/\(②.*?的中時.*?\):/);assert.match(made.特記,/:②③\)/);
const back=window.CatalogSkillText.readPayload(reader,payload,made);
assert.equal(back.errors.length,0,JSON.stringify(back.errors));
assert.ok(same(rule,{...back.rule,tags:rule.tags}),JSON.stringify(back.rule));
// 21個目からの打は文にしない。
assert.equal(writer.write({...payload,特記処理:{effects:[{...bleed,die:21}]}}).unknown.length,1);
""")
