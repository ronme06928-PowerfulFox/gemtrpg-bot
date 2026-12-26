"""探索の判定の舞台（E02「探索の判定」）。時刻割りと目盛りの計算を確かめる。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SETUP = r"""
const assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync('static/js/exploration/check_stage.js', 'utf8'), {window, Math});
const stage = window.CheckStage, plain = value => JSON.parse(JSON.stringify(value));
"""


def _run(code):
    result = subprocess.run(["node", "-e", SETUP + code], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stderr


def test_dice_stop_in_order_and_ten_dice_do_not_drag():
    _run(r"""
for (let count = 1; count <= 10; count++) {
  const {settle, level, verdict, end} = stage.timeline(count), order = [...settle, level, verdict, end];
  assert.equal(settle.length, count);
  assert(order.every((at, i) => !i || at > order[i - 1]));
  assert(end < 5.1, `${count}個で${end}秒`);
}
""")


def test_gauge_stacks_every_die_and_the_level_up_to_the_total():
    _run(r"""
assert.deepEqual(plain(stage.gaugeParts({dice: [3, 5], skill_level: 2})), [
  {kind: 'die', n: 3, from: 0}, {kind: 'die', n: 5, from: 3}, {kind: 'level', n: 2, from: 8}]);
const result = {dice: [3, 5], skill_level: 2, total: 10, success: true};
const markup = stage.gaugeMarkup({dice_count: 2, difficulty: 9, hidden: false}, 2, result);
assert.equal((markup.match(/class="check-part"/g) || []).length, 3);
assert(markup.includes('check-target'));
""")


def test_players_cannot_guess_a_hidden_target_from_the_gauge():
    _run(r"""
const result = {dice: [3, 5], skill_level: 2, total: 10};
const hidden = stage.gaugeMarkup({dice_count: 2, hidden: true}, 2, result);
const none = stage.gaugeMarkup({dice_count: 2, difficulty: null, hidden: false}, 2, result);
assert.equal(hidden, none);
assert(!hidden.includes('check-target'));
assert.equal(stage.gesture(result, stage.timeline(2).verdict + .2).lift, 0);
""")
