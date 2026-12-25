"""解決の再生（計画73 73-7・73-8）。時間割は記録だけから決まり、進行は配られた状態に合わせる。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

TIMELINE = r"""
const assert = (await import('node:assert')).default, fs = await import('node:fs');
const { buildTimeline, fellAt } = await import('./static/js/battle/duel/timeline.js');
const { frameAt } = await import('./static/js/battle/duel/frame.js');
const { artOf } = await import('./static/js/battle/duel/pace.js');
const { lengthMs } = await import('./static/js/battle/duel/clock.js');
const { formation } = await import('./static/js/battle/board/formation.js');
const samples = JSON.parse(fs.readFileSync('tests/fixtures/multi_dice/samples.json', 'utf8'));
const looks = [['斬撃', '物理', '近接'], ['打撃', '魔法', '遠隔'], ['貫通', '物理', '遠隔'], ['貫通', '魔法', '近接']]
  .map(([属性, 分類, 距離]) => artOf({ 属性, 分類, 距離 }));
// 見本の対決（広域を除く）を1ラウンドとして並べる。人物は味方と敵が1人ずつ。
const steps = samples.filter(s => !s.id.startsWith('mass')).flatMap(s => s.steps.map(step => ({ ...step, sample: s })));
const seats = (width, height, count = 3) => formation({ allies: count, enemies: count, width, height })
  .map(p => [600 + (p.x + p.w / 2 - width / 2) * .9, p.y + p.portrait, p.portrait * 1.1]);
const lanes = seats(1280, 480), all = lanes.length;
const roundOf = (list, homes, art = 0) => {
  const people = Array.from({ length: all }, (_, key) => ({ id: `p${key}`, name: `人${key}`, side: key < all / 2 ? 'ally' : 'enemy', max: 120, hp: 120 }));
  const bouts = list.map(({ exchange }, n) => {
    const me = exchange.attacker.actor_id, foe = Object.keys(exchange.start).find(id => id !== me);
    const pair = n % 2 ? [n % 3, 3 + (n + 1) % 3] : [3 + n % 3, (n + 2) % 3];
    const own = Object.fromEntries([[me, `p${pair[0]}`], [foe, `p${pair[1]}`]]);
    const text = JSON.stringify(exchange).replace(/"(actor_id|target)":"([^"]+)"/g, (all, key, id) => `"${key}":"${own[id] ?? id}"`);
    const renamed = JSON.parse(text);
    renamed.start = Object.fromEntries(Object.entries(exchange.start).map(([id, v]) => [own[id], v]));
    renamed.opening = { start: renamed.start, events: [] };
    return { step: 10 + n, scene: 'duel', exchange: renamed, pair, slots: [1, 2], names: ['甲', '乙'], arts: [looks[(n + art) % 4], looks[(n + art + 1) % 4]], order: [n + 1, list.length], nameOf: () => '待機' };
  });
  return { people, time: buildTimeline(bouts, people, homes, lanes) };
};
"""

FLOW = r"""
const assert = (await import('node:assert')).default;
let clock = 0, timers = [], frames = [];
globalThis.setTimeout = (run, wait) => { const t = { run, at: clock + wait }; timers.push(t); return t; };
globalThis.clearTimeout = t => { timers = timers.filter(row => row !== t); };
globalThis.requestAnimationFrame = run => { frames.push(run); return frames.length; };
globalThis.cancelAnimationFrame = () => { frames = []; };
globalThis.window = {};
globalThis.document = { addEventListener: (_, press) => { globalThis.press = press; }, querySelector: () => null };
console.error = () => {};
const { ResolveFlow } = await import('./static/js/battle/duel/flow.js');
// 6・7は対決、8は支援、9は対決。5は不発なので数えない。
const start = { a: { hp: 100 }, b: { hp: 100 } };
const duel = (i, target, after, extra) => ({ step_index: i, kind: 'clash', exchange: { attacker: { actor_id: 'a' }, defender: {}, start, opening: { start, events: [] },
  events: [{ type: 'blow' }, { type: 'damage', target, amount: 10, absorbed: 0, hp_after: after }] }, ...extra });
const trace = [{ step_index: 5, kind: 'fizzle' }, duel(6, 'b', 90), duel(7, 'a', 90),
  { step_index: 8, kind: 'one_sided', exchange: { attacker: { actor_id: 'c' }, start: { c: { hp: 50 } }, opening: { start: { c: { hp: 50 } }, events: [] }, events: [{ type: 'heal', target: 'a', amount: 5, hp_after: 95 }] }, actor_visuals: { c: { id: 'c' } } }, duel(9, 'b', 80)];
const RANGES = { 6: [0, 60], 7: [60, 120], 8: [120, 180], 9: [180, 300] }, REFORM = 260;
function screen({ userId = 'gm', isGm = userId === 'gm', film, present = ['a', 'b'], ready = () => true } = {}) {
  const log = [], sent = [], subs = [], on = {};
  const store = { state: { mode: 'battle', battle_id: 'x', round: 1, room_id: 'r', resolveTrace: [], resolvePresentation: null }, subscribe: f => subs.push(f) };
  const events = { on: (name, f) => { on[name] = f; }, emit: (name, data) => log.push([name.split(':').at(-1), data?.index]) };
  const board = { state: { characters: [...present, 'c'].map(id => ({ id })) }, freeze: () => log.push(['freeze']), rewind: (hp, faces) => log.push(['rewind', hp, Object.keys(faces)]) };
  const reel = { at: null, closed: null, ranges: new Map(Object.entries(RANGES).map(([k, v]) => [Number(k), v])), cues: new Map([[6, [{ at: 9, name: 'roll', gain: .42 }, { at: 30, name: 'cut', gain: 1 }]]]),
    reform: REFORM, stale: () => false, draw(f) { this.at = Math.round(f); }, close(at) { this.closed = at; } };
  const flow = new ResolveFlow({ store, events, board, film: film ?? (steps => { reel.steps = steps; return reel; }),
    socket: { sendResolveFlowControl: p => sent.push([p.action, p.expected_step_index, p.expected_revision]), sendResolveFlowClaim: () => sent.push(['claim']) },
    bar: { show() {}, hide() {} }, user: () => ({ userId, isGm }), ready, now: () => clock });
  flow.initialize();
  const set = patch => { store.state = { ...store.state, ...patch }; subs.forEach(f => f(store.state)); };
  let revision = 0;
  const now = (index, patch = {}) => set({ resolvePresentation: { status: 'playing', current_step_index: index, revision: ++revision, elapsed_ms: 0, paused_at: null,
    skipped: false, controller_user_id: 'gm', ...patch } });
  return { flow, log, sent, reel, set, now, on, begin(patch) { now(0, { elapsed_ms: null }); set({ resolveTrace: trace }); now(6, patch); } };
}
const pass = ms => {
  const end = clock + ms;
  for (;;) {
    const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    clock = next.at; timers = timers.filter(t => t !== next); next.run();
  }
  clock = end;
  const list = frames; frames = []; list.forEach(run => run());
};
"""


def _run(setup, code):
    result = subprocess.run(["node", "--input-type=module", "-e", setup + code], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stderr


def test_same_frame_is_the_same_picture_in_any_order():
    _run(TIMELINE, r"""
for (let art = 0; art < 4; art++) {
  const { time } = roundOf(steps.slice(art * 6, art * 6 + 6), lanes, art), at = [...Array(Math.ceil(time.end / 7))].map((_, i) => i * 7);
  const first = at.map(f => JSON.stringify(frameAt(time, f)));
  at.toReversed().forEach(f => assert.strictEqual(JSON.stringify(frameAt(time, f)), first[f / 7]));
}
""")


def test_step_length_does_not_depend_on_the_screen():
    _run(TIMELINE, r"""
for (let art = 0; art < 4; art++) {
  const [small, large] = [seats(1024, 400), seats(1920, 760)].map(homes => roundOf(steps, homes, art).time);
  assert.deepStrictEqual([...small.ranges], [...large.ranges]);
  assert.strictEqual(small.end, large.end);
  // 段と段の間に、すき間も重なりもない。
  const list = [...small.ranges.values()];
  list.forEach(([from, to], i) => { assert.ok(lengthMs([from, to]) > 1000); assert.strictEqual(from, list[i - 1]?.[1] ?? 0); });
  assert.strictEqual(list.at(-1)[1], small.end);
}
""")


def test_every_sample_ends_with_the_recorded_values():
    _run(TIMELINE, r"""
steps.forEach((step, n) => {
  const { time } = roundOf([step], lanes, n), { exchange } = step;
  const s = frameAt(time, time.matches[0].back), me = exchange.attacker.actor_id;
  const pair = [3, 2]; // roundOf の1件目は、敵が宣言する
  Object.keys(exchange.start).sort((a, b) => (b === me) - (a === me)).forEach((id, i) => {
    const last = exchange.events.findLast(e => e.target === id && 'hp_after' in e)?.hp_after ?? exchange.start[id].hp;
    assert.strictEqual(s.hp[pair[i]], last, step.sample.id);
    const barrier = exchange.events.findLast(e => e.target === id && 'barrier_after' in e)?.barrier_after ?? exchange.start[id].barrier;
    assert.strictEqual(s.play.sides[i ? 0 : 1].barrier, barrier, step.sample.id);
    assert.strictEqual(fellAt(time, pair[i]) !== undefined, last <= 0, step.sample.id);
  });
});
""")


def test_light_effects_keep_the_length_and_the_values():
    _run(TIMELINE, r"""
const { time } = roundOf(steps.slice(0, 5), lanes);
for (let f = 0; f <= time.end; f += 11) {
  const [full, calm] = [false, true].map(value => frameAt(time, f, { calm: value }));
  assert.deepStrictEqual(calm.hp, full.hp);
  assert.strictEqual(calm.index, full.index);
}
""")


def test_controller_plays_every_step_in_order_and_sends_each_advance_once():
    _run(FLOW, r"""
const gm = screen(); gm.begin();
assert.deepStrictEqual(gm.log.slice(0, 2), [['freeze'], ['rewind', { a: 100, b: 100, c: 50 }, ['c']]]);
assert.deepStrictEqual(gm.reel.steps.map(d => [d.index, d.order]), [[6, [1, 4]], [7, [2, 4]], [8, [3, 4]], [9, [4, 4]]]);
pass(500); assert.strictEqual(gm.reel.at, 30); assert.deepStrictEqual(gm.sent, []);
pass(500); assert.deepStrictEqual(gm.sent, [['next', 6, 2]]); assert.strictEqual(gm.reel.at, 60);
pass(2000); assert.strictEqual(gm.sent.length, 1); assert.strictEqual(gm.reel.at, 60);   // 合図が返るまで最後の姿で待つ
pass(600); assert.strictEqual(gm.sent.length, 2);   // 反応がなければ送り直す
gm.now(7); pass(100); assert.strictEqual(gm.reel.at, 66);
gm.now(8); pass(500); assert.strictEqual(gm.reel.at, 150);
gm.now(9); pass(100); assert.strictEqual(gm.reel.at, 186);
gm.now(9, { status: 'completed' });
assert.strictEqual(gm.reel.closed, false); assert.ok(!gm.flow.playing);
gm.set({ phase: 'round_end' });
assert.strictEqual(gm.log.filter(row => row[0] === 'completed').length, 1);
assert.deepStrictEqual(gm.log.filter(row => row[0] === 'step').map(row => row[1]), [6, 7, 8, 9]);
""")


def test_viewers_follow_and_never_send():
    _run(FLOW, r"""
const guest = screen({ userId: 'p' }); guest.begin(); pass(9000);
globalThis.press({ key: 'ArrowRight', target: {}, preventDefault() { throw Error('進行役ではない'); } });
guest.flow.claim();
assert.deepStrictEqual(guest.sent, []); assert.strictEqual(guest.reel.at, 60);
// 進行役を引き継ぐと、残りの時間から送り始める。
const helper = screen({ userId: 'gm2', isGm: true }); helper.begin(); pass(300);
helper.flow.claim(); assert.deepStrictEqual(helper.sent, [['claim']]);
helper.now(6, { controller_user_id: 'gm2', elapsed_ms: 300 }); pass(690); assert.strictEqual(helper.sent.length, 1);
pass(20); assert.deepStrictEqual(helper.sent.at(-1), ['next', 6, 3]);
""")


def test_late_and_returning_viewers_join_at_the_shared_time():
    _run(FLOW, r"""
const late = screen({ userId: 'p' });
late.set({ resolveTrace: trace }); late.now(7, { elapsed_ms: 400 }); pass(100);
assert.strictEqual(late.reel.at, 90); assert.deepStrictEqual(late.log.slice(0, 2).map(row => row[0]), ['freeze', 'rewind']);
// 同じ状態がもう一度届いても、時計を戻さない。
late.set({ resolvePresentation: { ...late.flow.store.state.resolvePresentation, elapsed_ms: 0 } }); pass(100); assert.strictEqual(late.reel.at, 96);
// 盤面の部品より先に状態が届いたら、部品がそろうまで待ち、届いた時刻から数えた所へ入る。
let board = false; const early = screen({ userId: 'p', ready: () => board });
early.set({ resolveTrace: trace }); early.now(7, { elapsed_ms: 400 }); pass(300); assert.deepStrictEqual(early.log, []);
board = true; early.flow.sync(early.flow.store.state); pass(0); assert.ok(early.flow.playing); assert.strictEqual(early.reel.at, 102);
// 切れたら片付け、手元に残った古い状態では始めない。つながり直したら続きから始める。
late.on['battle:connection:lost'](); assert.strictEqual(late.reel.closed, true); assert.ok(!late.flow.playing);
late.set({ phase: 'resolve_single' }); assert.ok(!late.flow.playing);
late.set({ resolvePresentation: { ...late.flow.store.state.resolvePresentation, elapsed_ms: 900 } }); pass(0);
assert.ok(late.flow.playing); assert.strictEqual(late.reel.at, 114);
// 終わったラウンドを開いた人には、何も見せない。
const after = screen(); after.set({ resolveTrace: trace }); after.now(9, { status: 'completed' });
assert.deepStrictEqual(after.log, []);
""")


def test_pause_back_and_skip_follow_the_shared_state():
    _run(FLOW, r"""
const gm = screen(), key = name => globalThis.press({ key: name, target: {}, preventDefault() {} });
gm.begin(); pass(200); key(' '); assert.deepStrictEqual(gm.sent.at(-1), ['pause', 6, 2]);
gm.now(6, { paused_at: 1, elapsed_ms: 250 }); pass(5000);
assert.strictEqual(gm.reel.at, 15); assert.strictEqual(gm.sent.length, 1);   // 止めている間は送らない
key(' '); assert.strictEqual(gm.sent.at(-1)[0], 'resume');
gm.now(7); pass(100); key('ArrowLeft'); assert.deepStrictEqual(gm.sent.at(-1), ['prev', 7, 4]);
gm.now(6); pass(100); assert.strictEqual(gm.reel.at, 6);
key('Escape'); assert.strictEqual(gm.sent.at(-1)[0], 'skip');
gm.now(9, { skipped: true }); pass(0); assert.strictEqual(gm.reel.at, REFORM);
pass(700); assert.deepStrictEqual(gm.sent.at(-1), ['next', 9, 6]);   // 駒が帰ったら終える
const typing = { key: ' ', target: { closest: () => ({}) }, preventDefault() { throw Error('入力中'); } };
globalThis.press(typing);
""")


def test_round_one_of_the_next_combat_plays_again():
    # 次の戦闘は、同じ battle_id のまま Round 1 から始まる。
    _run(FLOW, r"""
const gm = screen(), count = name => gm.log.filter(row => row[0] === name).length;
for (const played of [1, 2]) {
  gm.begin(); assert.ok(gm.flow.playing);
  gm.now(9, { status: 'completed' });
  assert.deepStrictEqual([count('freeze'), count('completed')], [played, played]);
  gm.set({ round: 0 }); gm.set({ round: 1, resolvePresentation: { status: 'idle' }, resolveTrace: [] });
}
""")


def test_a_broken_picture_does_not_stop_the_round():
    _run(FLOW, r"""
const none = screen({ film: () => { throw Error('作れない'); } }); none.begin(); pass(1400);
assert.deepStrictEqual(none.sent, []); pass(200); assert.deepStrictEqual(none.sent, [['next', 6, 2]]);
const half = screen(); half.begin(); half.reel.draw = () => { throw Error('描けない'); };
pass(100); assert.strictEqual(half.reel.closed, true); pass(1500); assert.deepStrictEqual(half.sent, [['next', 6, 2]]);
half.now(9); pass(1600); half.now(9, { status: 'completed' }); assert.ok(!half.flow.playing);
""")


def test_sounds_follow_the_shared_time_and_are_not_repeated():
    _run(FLOW, r"""
const heard = [];
let stops = 0;
window.SoundFx = { playNamed: (name, at, { gain }) => heard.push([name, gain]), stopNamed: () => { stops += 1; } };
const step = ms => { for (let n = 0; n < ms; n += 50) pass(50); };
const gm = screen(); gm.begin(); step(1000); assert.deepStrictEqual(heard, [['roll', .42], ['cut', 1]]);
assert.strictEqual(stops, 0);
gm.now(7); assert.strictEqual(stops, 0, '最後まで見せた段の余韻は切らない');
step(200); gm.now(6); assert.strictEqual(stops, 1, '途中で移ったら止める');
step(200); assert.deepStrictEqual(heard.map(row => row[0]), ['roll', 'cut', 'roll']);   // 前へ戻れば、もう一度鳴る
gm.now(6, { elapsed_ms: 200, paused_at: 1 }); assert.strictEqual(stops, 2, '止めている間は鳴らさない');
const late = screen({ userId: 'p' }); late.set({ resolveTrace: trace }); late.now(6, { elapsed_ms: 900 }); step(100);
assert.strictEqual(heard.length, 3);   // 過ぎた音は鳴らさない
late.on['battle:connection:lost'](); assert.strictEqual(stops, 3);
""")
