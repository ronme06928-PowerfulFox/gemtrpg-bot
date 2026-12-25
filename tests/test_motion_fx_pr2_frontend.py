"""計画52 PR2: 演出の終わりの通知と、生きたチャットログのダイス。"""
from tests.test_motion_fx_frontend import ROOT, PLAYER_SETUP, _run_node


def test_finish_all_only_finishes_the_selected_host_and_notifies_once():
    _run_node(PLAYER_SETUP + r"""
const { Fx, timers, doc } = loadPlayer();
const host = doc.createElement('div'), other = doc.createElement('div');
let done = 0;
const a = Fx.play('float-text', {text:'A'}, {host, onDone: () => done++});
Fx.play('float-text', {text:'B'}, {host, onDone: () => done++});
Fx.play('float-text', {text:'C'}, {host:other, onDone: () => done++});
Fx.finishAll(host);
assert.strictEqual(host.children.length, 0);
assert.strictEqual(other.children.length, 1);
assert.strictEqual(done, 2);
assert.strictEqual(Number(a.fx.el.style.opacity), 0);
Fx.finishAll(host);
timers[0].fn(); timers[1].fn();
assert.strictEqual(done, 2);
timers[2].fn();
assert.strictEqual(done, 3);
""")


def test_chat_dice_only_plays_once_for_a_visible_live_log():
    _run_node(PLAYER_SETUP + r"""
const { Fx, doc } = loadPlayer();
const calls = [];
Fx.play = (...args) => { calls.push(args); };
const log = {type:'dice',message:'2d6 → <strong>7</strong> (3+4)'};
const row = doc.createElement('div');
const totalSlot = doc.createElement('span');
row.appendChild(totalSlot);
row.querySelector = () => totalSlot;
Fx.playChatDice(log,row); // 履歴
assert.strictEqual(calls.length,0);
Fx.markLiveLog(log);
Fx.playChatDice(log,row);
assert.strictEqual(calls.length,1);
assert.strictEqual(calls[0][0],'chat-dice');
assert.strictEqual(calls[0][1].text,'7');
Fx.playChatDice(log,row); // 再描画
assert.strictEqual(calls.length,1);
// 既存の合計値の場所に置き、同じ数字を追記しない。
const existing = doc.createElement('span'); existing.textContent = '8';
existing.className = 'dice-result-total';
const existingRow = doc.createElement('div'); existingRow.appendChild(existing);
existingRow.querySelector = () => existing;
const replace = {type:'dice',message:'2d6 = 8'};
Fx.markLiveLog(replace); Fx.playChatDice(replace,existingRow);
assert.strictEqual(existingRow.children.length,1);
assert.ok(existing.classList.contains('dice-result-total'));
assert.ok(existing.classList.contains('fx-chat-dice-slot'));
calls.pop();
const hidden = {type:'dice',message:'1d6 = 6',secret:true};
Fx.markLiveLog(hidden);
Fx.playChatDice(hidden,row,false);
Fx.playChatDice(hidden,row,true);
assert.strictEqual(calls.length,1);
for (const [message,expected] of [['1d6 = -3','-3'],['2d6 = (4+5) = 9','9'],['1d100 -> 72','72']]) {
  const live = {type:'chat',message}; Fx.markLiveLog(live); Fx.playChatDice(live,row);
  assert.strictEqual(calls.at(-1)[1].text,expected);
}
""")
    main = (ROOT / "static/js/main.js").read_text(encoding="utf-8")
    ui = (ROOT / "static/js/visual/visual_ui.js").read_text(encoding="utf-8")
    assert "Fx.markLiveLog(logData)" in main
    assert "Fx.playChatDice(logData, logLine" in ui
    for face in range(1, 7):
        assert (ROOT / f"static/images/dice/die-{face}.svg").read_bytes() == (
            ROOT / f"typst_manual/動画/01_1ラウンドの流れ/figs/die-{face}.svg"
        ).read_bytes()


def test_dice_total_style_is_shared_by_live_history_and_animated_numbers():
    import re

    chat = (ROOT / "static/css/modules/chat_log.css").read_text(encoding="utf-8")
    fx = (ROOT / "static/css/modules/motion_fx.css").read_text(encoding="utf-8")
    total = re.search(r"(?m)^\.dice-result-total\s*\{([^}]*)\}", chat).group(1)
    assert "font-family: var(--fx-number-font)" in total
    assert "font-weight: 900" in total
    assert "color:" not in total
    slot = re.search(r"(?m)^\.fx-chat-dice-slot\s*\{([^}]*)\}", fx).group(1)
    assert "color:" not in slot
    animated = re.search(r"(?m)^\.fx-chat-total\s*\{([^}]*)\}", fx).group(1)
    assert "font-family: var(--fx-number-font)" in animated
    assert "font-weight: 900" in animated
    assert "color:" not in animated or "color: inherit" in animated


def test_chat_dice_completion_restores_the_history_total_dom():
    _run_node(PLAYER_SETUP + r"""
const {Fx,doc}=loadPlayer();
const slot=doc.createElement('span'); slot.className='dice-result-total'; slot.textContent='17';
// textContentは本物のDOMと同じく子要素を取り除く。
Object.defineProperty(slot,'textContent',{get(){return this.text || '';},set(v){this.text=v;this.children=[];}});
slot.textContent='17';
slot.classList.remove=name=>{slot.className=slot.className.split(' ').filter(c=>c!==name).join(' ');};
const history=snapshot(slot), row=doc.createElement('div'); row.querySelector=()=>slot;
let done; Fx.play=(_name,_params,opts)=>{done=opts.onDone;};
const log={type:'dice',message:'3d6 = 17'};
Fx.markLiveLog(log); Fx.playChatDice(log,row);
assert.ok(slot.classList.contains('fx-chat-dice-slot'));
done(); assert.strictEqual(snapshot(slot),history);
""")
    # 演出後は同じクラス・テキストなので、高さや余白の差を作るCSSも残らない。
    assert ".fx-chat-dice-slot" in (ROOT / "static/css/modules/motion_fx.css").read_text(encoding="utf-8")


def test_dice_candidates_slow_down_stay_in_range_and_seek_without_rotation():
    _run_node(r"""
const Fx=loadShared({}),doc=makeDocument();
const transforms=el=>[el.style.transform,...el.children.flatMap(transforms)].join(' ');
for(const level of ['light','normal','rich']) {
  const root=doc.createElement('div'),fx=Object.create(Fx.get('chat-dice'));
  fx.mount(root,{text:'12',range:{min:5,max:18},level,width:100,height:60});
  const stop=0.6;
  assert.strictEqual(fx.duration,stop+0.4);
  const values=[],times=[];
  let previous;
  for(let i=0;i<stop*1000;i++) {
    fx.render(i/1000);
    const value=Number(fx.number.textContent);
    if(level==='light') assert.strictEqual(value,12);
    else {assert.ok(value>=5&&value<=18);assert.notStrictEqual(value,12);}
    if(value!==previous) {values.push(value);times.push(i/1000);previous=value;}
    assert.ok(!transforms(root).includes('rotate'));
  }
  if(level!=='light') {
    assert.ok(times.length>4);
    const gaps=times.slice(1).map((t,i)=>t-times[i]);
    for(let i=1;i<gaps.length;i++) assert.ok(gaps[i]>=gaps[i-1]-0.002);
    assert.ok(gaps.at(-1)>gaps[0]*2);
  }
  fx.render(stop);assert.strictEqual(fx.number.textContent,'12');
  const seeks=[0,0.1,stop,0.35,Infinity];
  const looks=seeks.map(t=>{fx.render(t);return snapshot(root);});
  for(const i of [4,1,0,3,2,0]) {fx.render(seeks[i]);assert.strictEqual(snapshot(root),looks[i]);}
}
for(const range of [{min:12,max:12},{min:11,max:12},null]) {
  const fx=Object.create(Fx.get('chat-dice'));fx.mount(doc.createElement('div'),{text:'12',range,level:'normal'});
  fx.render(0.2);assert.notStrictEqual(fx.number.textContent,'12');
  fx.render(1);assert.strictEqual(fx.number.textContent,'12');
}
const negative=Object.create(Fx.get('chat-dice'));
negative.mount(doc.createElement('div'),{text:'-3',level:'normal'});
negative.render(0.2);assert.ok(Number(negative.number.textContent)>=0);
""")


def test_chat_expression_range_is_parsed_in_player():
    _run_node(PLAYER_SETUP+r"""
const {Fx,doc}=loadPlayer();
for(const [formula,min,max] of [['2d6+3',5,15],['2d6+1d4-3',0,13],['1d8-2d4+5',-2,11]]) {
 const range=Fx.chatDiceRange(formula);assert.strictEqual(range.min,min);assert.strictEqual(range.max,max);
}
assert.strictEqual(Fx.chatDiceRange('読めない式'),null);
const slot=doc.createElement('span'),row=doc.createElement('div');row.querySelector=()=>slot;
let params;Fx.play=(_,p)=>{params=p;};
for(const [formula,expected] of [['3+2d6-1d4',{min:1,max:14}],['-2d6+3',{min:-9,max:1}],['2d6*3',null]]) {
 const log={type:'dice',message:formula+' = 8'};Fx.markLiveLog(log);Fx.playChatDice(log,row);
 assert.strictEqual(JSON.stringify(params.range),JSON.stringify(expected));
}
""")
