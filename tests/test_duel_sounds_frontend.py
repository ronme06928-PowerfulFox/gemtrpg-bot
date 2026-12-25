"""解決の再生の音（計画73 73-9）。絵と同じ時間割から、出来事1つに1回だけ鳴らす。"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SETUP = r"""
const assert = (await import('node:assert')).default, fs = await import('node:fs');
const { planExchange } = await import('./static/js/battle/duel/exchange_plan.js');
const { restOf } = await import('./static/js/battle/duel/pace.js');
const { LEVEL, soundsOf } = await import('./static/js/battle/duel/sounds.js');
const records = JSON.parse(fs.readFileSync('tests/fixtures/multi_dice/samples.json', 'utf8'));
const plan = (exchange, sides = [0, 1], arts = []) => planExchange({ ...exchange, opening: { start: exchange.start, events: [] } },
  { sides, names: ['攻', '守'], arts, roll: 40, clash: 135, blow: 137, pace: restOf('normal') });
const play = (id, arts) => plan(records.find(r => r.id === id).steps[0].exchange, [0, 1], arts);
const still = { lead: 0, depart: 20, before: [[0, 0]], after: [[0, 0]] };
const listOf = d => soundsOf({ matches: [{ ...still, step: 1, scene: 'duel', play: d }], gems: [] }).get(1);
const named = (d, name) => listOf(d).filter(c => c.name === name);
"""


def _run(code):
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + code], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stderr


def test_every_record_uses_known_sounds_inside_its_own_time():
    _run(r"""
for (const { id, steps } of records) for (const { exchange } of steps) {
  if (!exchange?.events.some(e => ['clash', 'blow'].includes(e.type))) continue;
  for (const sides of [[0, 1], [1, 0]]) {
    const d = plan(exchange, sides), list = listOf(d);
    assert.ok(list.length, id);
    list.forEach((c, i) => {
      assert.ok(c.name in LEVEL && c.at >= d.start && c.at < d.back && c.gain > 0 && Math.abs(c.pan) <= 1, `${id} ${c.name} ${c.at}`);
      assert.ok(!i || list[i - 1].at <= c.at);
    });
  }
}
""")


def test_each_blow_is_heard_once_at_the_frame_it_lands():
    _run(r"""
const three = play('triple_free'), hits = three.beats.map(b => b.hit);
assert.deepEqual(named(three, 'rise').map(c => c.at), hits.map(h => h - 10));
assert.deepEqual(named(three, 'cut').map(c => c.at), hits);
assert.deepEqual(named(three, 'sweep').map(c => c.at), hits.map(h => h + 8));
// 出目が決まる時と、威力へ集まる時は鳴らさない。
assert.deepEqual(listOf(three).filter(c => c.at < hits[0] - 10).map(c => c.name).filter(name => !['roll', 'reroll'].includes(name)), []);
assert.ok(three.total && !listOf(three).some(c => c.at >= three.total.at));   // 合計の数字は、音なしで出す
// 避けた打は、接触の音を出さない。
const evade = play('evade_break');
assert.equal(named(evade, 'evade').length, 1);
assert.equal(named(evade, 'cut').length, evade.beats.length - 1);
// 衝突は回数だけ。決着の溜めに音は足さず、全て割れた時だけ砕ける。
const long = play('clash_longest'), clashes = long.beats.filter(b => b.type === 'clash');
assert.deepEqual(named(long, 'clash').map(c => c.at), clashes.map(b => b.hit));
assert.deepEqual(listOf(long).filter(c => c.at === clashes.at(-1).hit).map(c => c.name).sort(), ['clash', 'shatter']);
assert.deepEqual([named(long, 'shatter').length, named(long, 'chip').length], [1, clashes.length - 1]);
assert.equal(named(play('guard_lose'), 'shatter')[0].at, play('guard_lose').beats[0].hit + 10);
""")


def test_each_kind_of_attack_has_its_own_sound():
    _run(r"""
for (const magic of [true, false]) for (const ranged of [true, false]) for (const form of ['slash', 'strike', 'pierce']) {
  const d = play('triple_free', [{ form, magic, ranged }, null]), hit = listOf(d).filter(c => c.at === d.beats[0].hit && !c.pan).map(c => c.name);
  const shot = magic ? { slash: 'blade', strike: 'hammer', pierce: 'needle' }[form] : form;
  assert.ok(hit.includes(ranged ? `${shot}Bolt` : { slash: 'cut', strike: 'blow', pierce: 'thrust' }[form]), `${form} ${hit}`);
  assert.equal(named(d, 'circle').length > 0, ranged && magic);
  // 飛ぶ音は、弾の形ができ始める発射の9コマ前から。
  if (ranged) assert.equal(named(d, `${shot}Fly`)[0].at, d.beats[0].hit - (form === 'strike' ? 30 : 18) - 9);
}
""")


def test_strong_melee_uses_its_own_version_instead_of_a_louder_one():
    _run(r"""
const strong = structuredClone(records.find(r => r.id === 'triple_free').steps[0].exchange);
for (const e of strong.events) if (e.type === 'blow') e.power = 20;
for (const [form, touch] of [['slash', 'cut'], ['strike', 'blow'], ['pierce', 'thrust']]) {
  const d = plan(strong, [0, 1], [{ form, magic: false, ranged: false }, null]);
  assert.deepEqual(named(d, `${touch}Strong`).map(c => c.at), d.beats.map(b => b.hit));
  assert.equal(named(d, `${touch}Strong`)[0].gain, LEVEL[`${touch}Strong`]);
  assert.deepEqual([named(d, touch).length, named(d, 'sweep').length], [0, 0]);   // 解放までを1本にしてある
}
""")


def test_running_up_and_gem_blessings_belong_to_their_own_step():
    _run(r"""
const d = play('clash_basic'), time = { matches: [
  { step: 1, scene: 'duel', play: d, lead: 0, depart: 20, before: [[0, 0]], after: [[300, 0]] },
  { step: 2, scene: 'duel', play: d, lead: 0, depart: 21, before: [[5, 0]], after: [[9, 0]] },
  { step: 3, scene: 'aid', play: {} }],
  gems: [{ step: 0, at: 24, name: '祈り' }, { step: 2, at: 60, side: 0 }] };
const list = soundsOf(time);
assert.equal(list.get(1).filter(c => c.name === 'run').length, 1);
assert.equal(list.get(2).filter(c => c.name === 'run').length, 0);
assert.deepEqual(list.get(0).map(c => [c.at, c.name]), [[28, 'gem-blessing']]);   // 段の中の帯は鳴らさない
assert.ok(!list.get(2).some(c => c.name === 'gem-blessing') && !list.has(3));
""")


def test_repeated_sounds_take_turns_through_the_whole_round():
    _run(r"""
const matches = [1, 2].map(step => ({ ...still, step, scene: 'duel', play: play('clash_longest') }));
const takes = name => [...soundsOf({ matches, gems: [] }).values()].flat().filter(c => c.name === name).map(c => c.take);
const clashes = takes('clash');
assert.ok(clashes.length > 3);
assert.deepEqual(clashes, clashes.map((_, i) => i));   // 段が替わっても続きから数える
""")


def test_every_material_exists_and_is_small():
    source = (ROOT / "static/js/sound_fx.js").read_text(encoding="utf-8")
    levels = (ROOT / "static/js/battle/duel/sounds.js").read_text(encoding="utf-8")
    table = re.search(r"EFFECT_SOURCES = \{(.*?)\n    \}", source, re.S)[1]
    files = {name: re.findall(r"'(/static/audio/[\w-]+\.mp3)'", paths) for name, paths in re.findall(r"'?([\w-]+)'?: \[(.*?)\]", table)}
    level = re.search(r"LEVEL = \{(.*?)\n\};", levels, re.S)[1]
    assert set(files) == set(re.findall(r"'?([\w-]+)'?: [\d.]+", level))   # 大きさを決めた名前は、全て素材を持つ
    assert {name: len(paths) for name, paths in files.items() if len(paths) > 1} == {"clash": 3}   # 何度も鳴る音
    readme = (ROOT / "static/audio/README.txt").read_text(encoding="utf-8")
    for name, path in [(name, path) for name, paths in files.items() for path in paths]:
        assert (ROOT / path.lstrip("/")).stat().st_size < 60_000, name
        assert path.rsplit("/", 1)[1] in readme, name
