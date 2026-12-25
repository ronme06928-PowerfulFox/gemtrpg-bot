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
      assert.ok(c.name in LEVEL && c.at >= d.start && c.at < d.back && c.gain > 0 && c.rate > 0 && Math.abs(c.pan) <= 1, `${id} ${c.name} ${c.at}`);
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
const up = named(three, 'gather').map(c => c.rate);
assert.ok(up[0] < up[1] && up[1] < up[2]);
assert.equal(named(three, 'total')[0].at, three.total.at);
// 避けた打は、接触の音を出さない。
const evade = play('evade_break');
assert.equal(named(evade, 'evade').length, 1);
assert.equal(named(evade, 'cut').length, evade.beats.length - 1);
// 衝突は回数だけ。決着だけ押し合い、全て割れた時だけ砕ける。
const long = play('clash_longest'), clashes = long.beats.filter(b => b.type === 'clash');
assert.deepEqual(named(long, 'clash').map(c => c.at), clashes.map(b => b.hit));
assert.deepEqual(named(long, 'press').map(c => c.at), [clashes.at(-1).hit]);
assert.deepEqual([named(long, 'shatter').length, named(long, 'chip').length], [1, clashes.length - 1]);
assert.equal(named(play('guard_lose'), 'shatter')[0].at, play('guard_lose').beats[0].hit + 10);
""")


def test_each_kind_of_attack_has_its_own_sound():
    _run(r"""
for (const magic of [true, false]) for (const ranged of [true, false]) for (const form of ['slash', 'strike', 'pierce']) {
  const d = play('triple_free', [{ form, magic, ranged }, null]), hit = listOf(d).filter(c => c.at === d.beats[0].hit && !c.pan).map(c => c.name);
  assert.ok(hit.includes(ranged ? `${form}Bolt` : { slash: 'cut', strike: 'blow', pierce: 'thrust' }[form]), `${form} ${hit}`);
  assert.equal(named(d, 'circle').length > 0, ranged && magic);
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


def test_every_material_exists_and_is_small():
    source = (ROOT / "static/js/sound_fx.js").read_text(encoding="utf-8")
    levels = (ROOT / "static/js/battle/duel/sounds.js").read_text(encoding="utf-8")
    table = re.search(r"EFFECT_SOURCES = Object\.freeze\(\{(.*?)\}\)", source, re.S)[1]
    files = dict(re.findall(r"'?([\w-]+)'?: '(/static/audio/[\w-]+\.mp3)'", table))
    assert {"roll", "reroll", "rise", "cut", "sweep", "swing", "blow", "rush", "thrust", "gem-blessing"} == set(files)
    readme = (ROOT / "static/audio/README.txt").read_text(encoding="utf-8")
    for name, path in files.items():
        assert (ROOT / path.lstrip("/")).stat().st_size < 60_000, name
        assert path.rsplit("/", 1)[1] in readme, name
        assert name in levels, name
