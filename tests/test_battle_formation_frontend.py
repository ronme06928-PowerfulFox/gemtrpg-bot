"""戦闘の陣形（計画73 73-2）。どの人数でも、速度・情報・立ち絵が隠れないことを確かめる。"""

from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]

SETUP = r"""
import assert from 'node:assert/strict';
import { formation, parts } from './static/js/battle/board/formation.js';
const boards = [[828, 655], [878, 620], [964, 450], [1220, 510], [1220, 674], [1540, 656], [1860, 828]];
const apart = (a, b, gap = 0) => a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x
  || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;
const each = fn => { for (const [width, height] of boards) for (let a = 0; a <= 10; a++) for (let e = 0; e <= 10; e++) {
  for (const boss of [false, true]) if (a + e && (e || !boss))
    fn({ allies: a, enemies: e, width, height, boss }, [width, height, a, e, boss ? 'ボス' : ''].join('/'));
} };
"""


def run(body):
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + body],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr


def test_every_size_up_to_ten_a_side_fits_without_hiding_numbers():
    run(r"""
each((size, name) => {
  const boxes = formation(size).map(parts);
  assert.equal(boxes.length, size.allies + size.enemies, name);
  boxes.forEach((a, i) => [a.slots, a.info].forEach(r => {
    assert(r.x >= 0 && r.x + r.w <= size.width && r.y >= 60 && r.y + r.h <= size.height, name + ' はみ出し ' + i);
    boxes.forEach((b, j) => { if (i !== j) assert([b.slots, b.info, b.body].every(o => apart(r, o)), `${name} 重なり ${i}-${j}`); });
  }));
});
""")


def test_allies_stand_left_and_the_first_post_is_nearest_to_the_middle():
    run(r"""
each((size, name) => {
  const places = formation(size), middle = p => p.x + p.w / 2;
  const [allies, enemies] = ['ally', 'enemy'].map(side => places.filter(p => p.side === side));
  assert.deepEqual(allies.map(p => p.post), [...allies.keys()], name);
  if (allies.length && enemies.length)
    assert(Math.max(...allies.map(middle)) < Math.min(...enemies.map(middle)), name);
  if (allies.length) assert.equal(middle(allies[0]), Math.max(...allies.map(middle)), name);
  if (enemies.length && !size.boss) assert.equal(middle(enemies[0]), Math.min(...enemies.map(middle)), name);
});
""")


def test_small_parties_keep_the_decided_shapes():
    run(r"""
const rows = (allies, enemies) => formation({ allies, enemies, width: 1540, height: 656 }).map(p => p.row);
assert.deepEqual(rows(3, 3), [0, 1, 0, 0, 1, 0]);
assert.deepEqual(rows(4, 6), [0, 0, 1, 1, 0, 0, 1, 1, 2, 2]);
assert.deepEqual(rows(3, 7), [0, 0, 1, 0, 0, 0, 0, 1, 1, 1]);
assert.deepEqual(formation({ allies: 0, enemies: 0, width: 1540, height: 656 }), []);
const heights = new Set(formation({ allies: 10, enemies: 10, width: 1540, height: 656 }).map(p => p.portrait));
assert.equal(heights.size, 1);
assert([...heights][0] >= 100);
""")


def test_the_boss_frame_stands_out_in_every_size():
    run(r"""
each((size, name) => {
  const places = formation(size), first = places.find(p => p.side === 'enemy');
  assert.deepEqual(places.filter(p => p.boss), size.boss ? [first] : [], name);
  if (!size.boss) return;
  const others = places.filter(p => !p.boss);
  assert.equal(first.post, 0, name);
  assert(others.every(p => first.portrait >= 1.6 * p.portrait && first.infoWidth > p.infoWidth), name);
  assert(others.every(p => p.portrait >= 60 && p.infoWidth >= 56), name + ' ' + JSON.stringify(others[0]));
});
""")
