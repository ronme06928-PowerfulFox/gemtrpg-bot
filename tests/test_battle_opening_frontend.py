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


def test_speed_circles_are_heard_apart_and_the_last_always():
    _run(r"""
const { landings, heardLandings } = await import('./static/js/battle/board/opening_cues.js');
for (const count of [1, 2, 3, 5, 8, 14, 30]) {
  const times = landings(count), heard = heardLandings(times);
  assert.equal(times.length, count); assert.ok(times.every((t, i) => !i || t >= times[i - 1]) && times.at(-1) <= 1000);
  assert.equal(heard.at(-1).at, times.at(-1)); assert.ok(heard.every(({ at }) => times.includes(at)));
  assert.ok(heard.every(({ at }, i) => !i || at - heard[i - 1].at >= 90) && heard.length <= 7, `${count}`);
  assert.deepEqual(heard.map(({ take }) => take), heard.map((_, i) => Number(i === heard.length - 1)));   // 最後だけ別の種類
}
assert.deepEqual(heardLandings(landings(0)), []);
""")


START = r"""
const heard = [], moves = [], level = { now: 'full' };
const part = id => ({ id, animate(frames, options) {
  const move = { id, frames, options, cancelled: false, cancel() { this.cancelled = true; } }; moves.push(move); return move; } });
const parts = Object.fromEntries(['game-map', 'battle-hand', 'battle-canopy', 'map-arrow-layer'].map(id => [id, part(id)]));
globalThis.document = { getElementById: id => parts[id] ?? null };
globalThis.getComputedStyle = () => ({ scale: '1.02' });
globalThis.window = { Fx: { getLevel: () => level.now }, SoundFx: { playNamed: name => heard.push(name) } };
const { eventBus: bus } = await import('./static/js/battle/core/EventBus.js');
const { store } = await import('./static/js/battle/core/BattleStore.js');
const { initializeResolveStart } = await import('./static/js/battle/board/resolve_start.js');
initializeResolveStart();
const press = () => bus.emit('battle:resolve:start:requested', {}), told = to => bus.emit('battle:phase:will-change', { to });
const ids = () => moves.map(move => move.id).sort();
"""


def test_pressing_start_answers_at_once_and_only_once():
    _run(START + r"""
press(); assert.deepEqual(heard, ['resolve']);
assert.deepEqual(ids(), ['battle-canopy', 'battle-hand', 'game-map', 'map-arrow-layer']);
assert.ok(moves.filter(move => move.id !== 'game-map').every(move => move.frames.every(frame => frame.visibility === 'visible')));   // CSS が隠しても、消えるまで見せる
told('resolve_mass'); told('resolve_single'); assert.equal(heard.length, 1); assert.equal(moves.length, 4);   // 後から届く知らせでやり直さない
bus.emit('battle:resolve:flow:opened');
const push = moves.find(move => move.id === 'game-map'), back = moves.at(-1);
assert.ok(push.cancelled); assert.deepEqual(back.frames, [{ scale: '1.02' }, { scale: 1 }]); assert.ok(back.options.duration <= 120);
bus.emit('battle:resolve:flow:completed'); told('resolve_mass'); assert.equal(heard.length, 2);   // 次のラウンドはまた鳴る
""")


def test_others_hear_the_start_when_the_server_tells_them():
    _run(START + r"""
told('round_end'); assert.deepEqual(heard, []);
told('resolve_mass'); assert.deepEqual([heard, moves.length], [['resolve'], 4]);
""")


def test_a_refused_start_returns_to_the_declaration():
    _run(START + r"""
for (const lost of ['battle:error', 'battle:connection:lost', 'battle:room:changed']) {
  moves.length = heard.length = 0; press(); bus.emit(lost);
  assert.ok(moves.length === 4 && moves.every(move => move.cancelled), lost);
}
press(); assert.equal(heard.length, 2);
""")


def test_light_motion_and_exploration():
    _run(START + r"""
level.now = 'light'; press(); assert.deepEqual([heard, moves], [['resolve'], []]);   // 軽めは音だけ
bus.emit('battle:resolve:flow:opened'); bus.emit('battle:resolve:flow:completed');
assert.deepEqual(moves, []);
store.setState({ mode: 'exploration' }); told('resolve_mass'); assert.equal(heard.length, 1);   // 探索の画面では流さない
""")


def test_each_moment_is_heard_once_with_its_picture():
    source = (ROOT / "static/js/battle/board/opening.js").read_text(encoding="utf-8")
    for head, name in ((r"nameRound\(round\)", "round"), (r"enter\(\)", "enter")):
        body = re.search(rf"function {head} \{{(.*?)\n\}}", source, re.S)[1]
        assert body.count(f"sound('{name}')") == 1 and body.index("sound(") < body.index("if (light()) return")   # 軽めでも鳴らす
    assert "playNamed" not in source   # 鳴らし方は sounds.js の sound に1つだけ
    _run("const { LEVEL } = await import('./static/js/battle/duel/sounds.js'); for (const name of ['round', 'speed', 'resolve', 'enter', 'ready', 'victory', 'defeat']) assert.ok(LEVEL[name] > 0);")
    _run(r"""
const { LEVEL, sound } = await import('./static/js/battle/duel/sounds.js');
globalThis.window = {}; sound('ready');   // 音の仕組みがまだ無くても止まらない
const heard = []; window.SoundFx = { playNamed: (name, at, how) => heard.push([name, how]) };
sound('ready'); assert.deepEqual(heard, [['ready', { gain: LEVEL.ready }]]);
sound('speed', { take: 1 }); assert.deepEqual(heard[1], ['speed', { gain: LEVEL.speed, take: 1 }]);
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
