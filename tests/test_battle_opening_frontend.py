"""戦闘とラウンドの始まり（計画73 73-9）。題字は、その時を見た人に1回だけ流す。"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SETUP = r"""
const assert = (await import('node:assert')).default;
const { OpeningCues } = await import('./static/js/battle/board/opening_cues.js');
function screen() {
  const shown = [], late = [], held = { now: false };
  const cues = new OpeningCues(name => shown.push(name), { blocked: () => held.now, later: run => late.push(run) });
  const flush = () => late.splice(0).forEach(run => run());
  // 本番と同じく、状態が先に届き、続けてラウンドの知らせが届く。
  return { shown, held, cues, flush,
    state(patch) { cues.follow(patch); flush(); },
    round(n, phase = 'active') { cues.follow({ combat_phase: phase, round: n }); cues.start(n); flush(); } };
}
const READY = { combat_phase: 'ready', round: 0 }, FIGHT = { combat_phase: 'active', round: 0 };
"""


def _run(code):
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + code], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stderr


def test_battle_opens_once_and_every_round_is_named_once():
    _run(r"""
const s = screen(); s.state(READY); s.state(READY); assert.deepEqual(s.shown, []);
s.state(FIGHT); s.state(FIGHT); assert.deepEqual(s.shown, ['enter']);
s.round(1); s.round(1); s.state({ combat_phase: 'active', round: 1 }); s.round(2);
assert.deepEqual(s.shown, ['enter', 1, 2]);
""")


def test_joining_or_reconnecting_shows_nothing():
    _run(r"""
const s = screen(); s.state({ combat_phase: 'active', round: 3 }); s.round(3); assert.deepEqual(s.shown, []);
s.round(4); assert.deepEqual(s.shown, [4]);
// 離れている間に始まった戦闘は、戻った時に流さない。
const away = screen(); away.state(READY); away.cues.reset(); away.state({ combat_phase: 'active', round: 1 }); away.round(1);
assert.deepEqual(away.shown, []);
""")


def test_a_reset_battle_starts_again_from_round_one():
    _run(r"""
const s = screen(); s.state(FIGHT); s.round(1); s.round(2);
s.state({ combat_phase: 'active', round: 0 }); s.round(1); s.round(1);
assert.deepEqual(s.shown, [1, 2, 1]);
""")


def test_a_decided_battle_never_returns_to_the_declaration():
    _run(r"""
const s = screen(); s.state(READY); s.state(FIGHT); s.round(1);
s.held.now = true; s.round(2);          // 次のラウンドを見せる前に
s.state(READY); s.held.now = false;     // 決着した
s.cues.play(); assert.deepEqual(s.shown, ['enter', 1]);
s.state(FIGHT); s.round(1); assert.deepEqual(s.shown, ['enter', 1, 'enter', 1]);   // 次の戦闘は最初から
""")


def test_a_covered_board_waits_and_keeps_the_order():
    _run(r"""
// ホロウは、ラウンドの知らせが状態より先に届き、地図の幕が開くまで盤面が見えない。
const s = screen(); s.state(READY); s.held.now = true;
s.round(1, 'ready'); s.state({ combat_phase: 'ready', round: 1 }); s.state({ combat_phase: 'active', round: 1 });
assert.deepEqual(s.shown, []);
s.held.now = false; s.cues.play(); assert.deepEqual(s.shown, ['enter']);
s.cues.play(); s.cues.play(); assert.deepEqual(s.shown, ['enter', 1]);   // 登場が終わってからラウンド
s.state({ combat_phase: 'active', round: 1 }); assert.deepEqual(s.shown, ['enter', 1]);
// 飛ばした時は、続きも流さない。
const skip = screen(); skip.state(READY); skip.held.now = true; skip.round(1, 'ready'); skip.state({ combat_phase: 'active', round: 1 });
skip.held.now = false; skip.cues.play(); skip.cues.drop(); skip.cues.play(); assert.deepEqual(skip.shown, ['enter']);
""")


def test_each_moment_is_heard_once_with_its_picture():
    source = (ROOT / "static/js/battle/board/opening.js").read_text(encoding="utf-8")
    for head, name in ((r"nameRound\(round\)", "round"), (r"enter\(\)", "enter")):
        body = re.search(rf"function {head} \{{(.*?)\n\}}", source, re.S)[1]
        assert body.count(f"sound('{name}')") == 1 and body.index("sound(") < body.index("if (light()) return")   # 軽めでも鳴らす
    assert "playNamed" not in source   # 鳴らし方は sounds.js の sound に1つだけ
    _run("const { LEVEL } = await import('./static/js/battle/duel/sounds.js'); for (const name of ['round', 'enter', 'ready', 'victory', 'defeat']) assert.ok(LEVEL[name] > 0);")
    _run(r"""
const { LEVEL, sound } = await import('./static/js/battle/duel/sounds.js');
globalThis.window = {}; sound('ready');   // 音の仕組みがまだ無くても止まらない
const heard = []; window.SoundFx = { playNamed: (name, at, how) => heard.push([name, how]) };
sound('ready'); assert.deepEqual(heard, [['ready', { gain: LEVEL.ready }]]);
""")


def test_ready_is_heard_only_when_the_server_says_everyone_has_declared():
    _run(r"""
globalThis.window = {}; globalThis.localStorage = { getItem: () => null };
const { eventBus } = await import('./static/js/battle/core/EventBus.js');
const { socketClient } = await import('./static/js/battle/core/SocketClient.js');
const handlers = {}; window.socket = { on(name, run) { handlers[name] = run; } };
socketClient.initialize();
let heard = 0; eventBus.on('battle:resolve:ready', () => { heard += 1; });
handlers.battle_state_updated({ resolve_ready: true }); assert.equal(heard, 0);   // 部屋に入った時や同期では鳴らさない
handlers.battle_resolve_ready({ ready: true }); assert.equal(heard, 1);
""")


def test_only_a_decided_battle_is_heard():
    _run(r"""
const fs = await import('node:fs'), vm = await import('node:vm');
const part = () => ({ setAttribute() {}, addEventListener() {}, remove() {}, querySelector: part });
const heard = [];
Object.assign(globalThis, { window: globalThis, document: { createElement: part, addEventListener() {}, removeEventListener() {}, body: { appendChild() {} } },
  setTimeout() {}, BattleOpening: { sound: name => heard.push(name) } });
vm.runInThisContext(fs.readFileSync('./static/js/visual/visual_combat_session.js', 'utf8'));
['VICTORY', 'DEFEAT', 'RETREAT', 'INTERRUPTED'].forEach((outcome, id) => showCombatConclusionResult({ id: String(id + 1), outcome }));
showCombatConclusionResult({ id: '1', outcome: 'VICTORY' });   // 同じ知らせがもう一度届いた
assert.deepEqual(heard, ['victory', 'defeat']);
""")
