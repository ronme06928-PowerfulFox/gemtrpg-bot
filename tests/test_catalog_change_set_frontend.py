"""変更の取り込みの画面の表示と、管理者だけに出る入口（E02「変更の取り込み」）。"""
from tests.test_catalog_workspace_foundation import run_node

LOAD = "vm.runInContext(fs.readFileSync('static/js/master_data/change_set.js','utf8'),context);\n"


def test_rows_show_only_changed_fields_and_escape_file_text():
    run_node(LOAD + r"""
const {rowHtml,historyHtml}=window.CatalogChangeSet;
const before={name:'元',description:'前',flavor:'同じ'}, after={...before,description:'<img src=x>'};
const row={kind:'buff',entry_id:'Bu-60',operation:'update',name:'<b>',reason:'<i>',revision:4,before,after,deprecated:[false,true]};
let html=rowHtml(row,{models:all,schemas:{},marks:{}});
assert.match(html,/版 4/);assert.match(html,/ファイルの内容/);assert.match(html,/廃止/);
assert.doesNotMatch(html,/<img|<b>|<i>|同じ|変わっていない項目/);
html=rowHtml({...row,operation:'new',before:null,deprecated:[false,false]},{models:all,schemas:{},marks:{}});
assert.match(html,/新規/);assert.doesNotMatch(html,/廃止/);
const button=(label,action,extra,attrs)=>`<button data-action="${action}" ${attrs}>${label}</button>`;
const record={id:7,title:'<b>',entries:[{entry_id:'Bu-60',name:'<b>'}],created_at:'2026-12-22T00:00:00Z',created_by_name:'管理',undone_at:null};
html=historyHtml([record],button);
assert.match(html,/data-change-set="7"/);assert.doesNotMatch(html,/<b>/);
html=historyHtml([{...record,undone_at:'2026-12-22T01:00:00Z'}],button);
assert.match(html,/取り消し済み/);assert.doesNotMatch(html,/data-change-set/);
controller.destroy();
""")


def test_entry_button_is_for_app_admin_only():
    run_node(LOAD + r"""
assert.equal(panel.querySelector('#cat-changes-action').innerHTML,'');
controller.destroy();
window.CatalogApi.user=async()=>({user_id:'admin',is_app_admin:true});
window.CatalogApi.changeSets=async()=>({changes:[]});
const next=new Element(), second=window.mountCatalogWorkspace(next);
await tick();await tick();
assert.match(next.querySelector('#cat-changes-action').innerHTML,/変更を取り込む/);
const control={dataset:{action:'changes'},isConnected:true,closest:s=>s==='button'?control:null,hasAttribute:()=>false};
next.listeners.get('click')({target:control});await tick();await tick();
assert.match(next.querySelector('.cat-scene').innerHTML,/data-change-file/);
assert.match(next.querySelector('.cat-scene').innerHTML,/取り込みの記録/);
second.destroy();
""")
