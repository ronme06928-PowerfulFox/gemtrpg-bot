"""戦闘の音の試聴ページ（E01 §8.8）。記録・案の選び方・サーバーの代わりを確かめる。"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LISTEN = ROOT / "scripts/sound_lab/listen"

SETUP = r"""
const assert = (await import('node:assert')).default, fs = await import('node:fs');
const { Choice, LIVE, MUTE } = await import('./scripts/sound_lab/listen/plans.js');
const { Director } = await import('./scripts/sound_lab/listen/director.js');
const round = JSON.parse(fs.readFileSync('scripts/sound_lab/listen/rounds/duels.json', 'utf8'));
"""


def _run(code):
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + code], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stderr


def test_a_plan_replaces_only_the_sounds_it_has():
    _run(r"""
const choice = new Choice({ A: { cut: '/a/cut' , set: '/a/set' }, B: { set: '/b/set' } }, { cut: '/live/cut' });
const names = ['cut', 'set', 'total'];
assert.deepEqual(choice.table(names), { cut: '/live/cut' });
assert.equal(choice.of('set'), MUTE);
choice.all('A'); assert.deepEqual(choice.table(names), { cut: '/a/cut', set: '/a/set' });
choice.all('B'); assert.deepEqual(choice.table(names), { cut: '/live/cut', set: '/b/set' });
choice.one('cut', 'A'); choice.one('set', MUTE); assert.deepEqual(choice.table(names), { cut: '/a/cut' });
choice.all('B'); assert.equal(choice.of('cut'), LIVE);   // 全部を選び直すと、音ごとの選び方は消える
assert.deepEqual([choice.options('set'), choice.options('total')], [['A', 'B', MUTE], [MUTE]]);
""")


def test_a_listening_turn_changes_only_its_own_sounds():
    _run(r"""
const choice = new Choice({ A: { cut: ['/a/cut'], set: ['/a/set', '/a/set-2'], total: ['/a/total'] } }, { cut: ['/live/cut'] });
const names = ['cut', 'set', 'total'];
choice.all('A'); choice.turn = ['set'];
assert.deepEqual(choice.table(names), { cut: ['/live/cut'], set: ['/a/set', '/a/set-2'] });
choice.one('total', 'A'); assert.deepEqual(choice.table(names).total, ['/a/total']);   // 音ごとの選び方が優先
choice.turn = null; assert.deepEqual(choice.table(names).cut, ['/a/cut']);
""")


def test_numbered_files_are_the_takes_of_one_sound(tmp_path):
    for name in ("set.wav", "set-2.wav", "set-3.wav", "gem-blessing.mp3", "memo.txt"):
        (tmp_path / "案").mkdir(exist_ok=True)
        (tmp_path / "案" / name).write_bytes(b"")
    code = r"""
import sys
from pathlib import Path
sys.path.insert(0, "scripts/sound_lab/listen")
import serve
serve.PLANS = Path(sys.argv[1])
found = serve.plans()["案"]
assert {name: [url.split("?")[0].rsplit("/", 1)[1] for url in urls] for name, urls in found.items()} == {
    "gem-blessing": ["gem-blessing.mp3"], "set": ["set.wav", "set-2.wav", "set-3.wav"]}, found
"""
    result = subprocess.run([sys.executable, "-X", "utf8", "-c", code, str(tmp_path)], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr


def test_the_page_receives_the_same_messages_as_the_room():
    _run(r"""
let now = 0; const sent = [];
const d = new Director({ send: (name, data) => sent.push([name, data]), user: 'me', now: () => now });
const last = () => sent.at(-1)[1].presentation;
const press = action => d.control({ action, expected_revision: last().revision });
d.openRound(round); d.begin(round); d.resolve(round);
assert.deepEqual(sent.map(([name]) => name.replace('battle_', '')), ['round_started', 'phase_changed', 'resolve_presentation_updated',
  'resolve_trace_appended', 'state_updated', 'resolve_presentation_updated']);
assert.equal(sent[2][1].presentation.elapsed_ms, null);
const steps = d.steps, hidden = round.after.resolveTrace.filter(row => row.kind === 'fizzle');
assert.ok(hidden.length && !hidden.some(row => steps.includes(row.step_index)));
assert.deepEqual([last().current_step_index, last().elapsed_ms, last().controller_user_id], [steps[0], 0, 'me']);
now = 500; press('pause'); now = 900; assert.deepEqual([last().elapsed_ms, !!last().paused_at], [500, true]);
press('next'); assert.deepEqual([last().current_step_index, last().elapsed_ms, !!last().paused_at], [steps[1], 0, true]);
press('resume'); now += 2000; press('prev'); assert.equal(last().current_step_index, steps[1]);   // 進んでいたら、同じ件の頭へ
now += 100; press('prev'); assert.equal(last().current_step_index, steps[0]);
d.control({ action: 'next', expected_revision: 1 }); assert.equal(last().current_step_index, steps[0]);   // 古い合図は無視
d.loop = true; now += 5000; press('next'); assert.deepEqual([last().current_step_index, last().elapsed_ms], [steps[0], 0]);
d.jump(steps.at(-1)); d.loop = false; press('next');
assert.equal(sent.at(-1)[0], 'battle_round_finished'); assert.equal(sent.at(-2)[1].presentation.status, 'completed');
d.begin(round); d.resolve(round); press('skip'); assert.deepEqual([last().skipped, last().current_step_index], [true, steps.at(-1)]);
d.loop = true; press('next'); assert.equal(sent.at(-1)[0], 'battle_round_finished');
""")


def test_recorded_rounds_cover_the_battle():
    seen = set()
    for path in LISTEN.glob("rounds/*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        assert path.stat().st_size < 200_000 and data["title"]
        assert data["before"]["phase"] == "select" and data["before"]["round"] == data["after"]["round"] == 1
        for row in data["after"]["resolveTrace"]:
            seen.add(row["kind"])
            events = (row.get("exchange") or {}).get("events", [])
            seen |= {event["type"] for event in events} | {"KO" for event in events if event.get("hp_after") == 0}
            seen |= {"all absorbed" for event in events if 0 < event.get("amount", 0) == event.get("absorbed")}
            if [event["type"] for event in events][:3] == ["clash", "clash", "decision"]:
                seen.add("decision after two clashes")
    assert {"clash", "one_sided", "mass_individual", "mass_summation", "gem_blessing_prelude", "blow", "evade", "KO", "decision after two clashes", "all absorbed"} <= seen


def test_only_the_needed_places_are_served():
    code = r"""
import sys
sys.path.insert(0, "scripts/sound_lab/listen")
from serve import HERE, PLANS, ROOT, Handler
where = lambda path: Handler.translate_path(None, path)
assert where("/") == str(HERE) and where("/static/js/sound_fx.js?v=1") == str(ROOT / "static/js/sound_fx.js")
assert where("/plans/%E6%A1%88/set.wav") == str(PLANS / "案/set.wav")
for path in ("/static/../app.py", "/%2e%2e/%2e%2e/%2e%2e/app.py", "/static/C:/Windows/win.ini", "/plans/..%5C..%5Cagent_db/gemtrpg.db"):
    assert where(path) == str(HERE / "none"), path
"""
    result = subprocess.run([sys.executable, "-X", "utf8", "-c", code], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
