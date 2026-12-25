"""戦闘準備の操作の、画面側の決まり（計画73 73-3）。"""

from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def test_only_a_normal_room_in_preparation_can_be_arranged_and_pieces_are_picked_in_order():
    script = r"""
import assert from 'node:assert/strict';
import { canPrepare, choose } from './static/js/battle/board/prep.js';

assert(canPrepare({ combat_phase: 'ready', play_mode: 'normal' }, false));
assert(!canPrepare({ combat_phase: 'ready', play_mode: 'normal' }, true), '演習場');
assert(!canPrepare({ combat_phase: 'ready', play_mode: 'hollow' }, false));
assert(!canPrepare({ combat_phase: 'active' }, false));
assert(!canPrepare(null, false));

const [mine, friend, other, foe] = [['mine', 'ally'], ['friend', 'ally'], ['other', 'ally'], ['foe', 'enemy']]
  .map(([id, type]) => ({ id, type }));
const own = char => char.id === 'mine', gm = () => true;
assert.deepEqual(choose(null, mine, own), { selected: 'mine' });
assert.deepEqual(choose(null, friend, own), { selected: null });
assert.deepEqual(choose(mine, mine, own), { selected: null });
assert.deepEqual(choose(mine, friend, own), { selected: null, swap: ['mine', 'friend'] });
assert.deepEqual(choose(mine, foe, own), { selected: 'mine' }, '別の陣営は相手にならない');
assert.deepEqual(choose(mine, foe, gm), { selected: 'foe' }, 'GMは選び直せる');
assert.deepEqual(choose(friend, other, gm), { selected: null, swap: ['friend', 'other'] });
"""
    result = subprocess.run(["node", "--input-type=module", "-e", script],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr


def test_encounter_lineup_edits_keep_the_boss_in_front_and_never_touch_the_source():
    script = r"""
import assert from 'node:assert/strict';
import { add, crown, MAX, patternOf, profileOf, remove, spread, swap, sync, toLineup, toSeats } from './static/js/battle/prep/lineup.js';

const source = [{ unit_id: 'king', pattern_id: null, profile: null }, { unit_id: 'wolf', pattern_id: 'rage', profile: null },
  { unit_id: 'wolf', pattern_id: null, profile: null }];
const before = structuredClone(source);
const open = boss => ({ seats: toSeats(source), boss });
const ids = lineup => lineup.seats.map(seat => seat.unit_id + (seat.pattern_id ?? ''));

let line = open(true);
assert.deepEqual(toLineup(line.seats), source);
swap(line, line.seats[0].key, line.seats[1].key);
assert.deepEqual(ids(line), ['wolfrage', 'king', 'wolf']);
assert(line.boss, '先頭に来た敵がボスになる');

line = open(false);
crown(line, line.seats[2].key);
assert.deepEqual(ids(line), ['wolf', 'wolfrage', 'king']);
assert(line.boss);
crown(line, line.seats[0].key);
assert(!line.boss);

line = open(true);
remove(line, line.seats[1].key);
assert(line.boss);
remove(line, line.seats[0].key);
assert(!line.boss, 'ボスを外したら枠も外す');

line = open(false);
add(line, 'wolf');
assert.deepEqual(ids(line), ['king', 'wolfrage', 'wolf', 'wolf']);
add(line, 'imp');
assert.equal(ids(line).at(-1), 'imp');
while (line.seats.length < MAX) add(line, 'imp');
assert.equal(add(line, 'imp'), false);
assert.equal(line.seats.length, 10);

const calm = { loops: { calm: {} } }, rage = { loops: { rage: {} } }, own = { loops: { own: {} } };
const wolf = { patterns: [{ id: 'calm', profile: calm }, { id: 'rage', profile: rage }], default_pattern_id: 'calm' };
line = open(false);
assert.equal(patternOf(line.seats[2], wolf).id, 'calm');
assert.equal(profileOf(line.seats[1], wolf), rage);
line.seats[1].profile = own;
spread(line, line.seats[1].key);
assert.deepEqual(line.seats[2].profile, own);
assert.notEqual(line.seats[2].profile, own, '別の写しを持つ');
assert.equal(line.seats[0].profile, null);
assert.equal(profileOf({ pattern_id: null, profile: null }, {}), null, '行動チャートのないユニット');
assert.deepEqual(source, before);

// 保存の返事。同じ顔ぶれなら駒と選択を保ち、変わっていれば作り直す。
line = open(false);
const keys = line.seats.map(seat => seat.key);
const saved = toLineup(line.seats).map(row => ({ ...row, profile: calm }));
assert.deepEqual(sync(line.seats, saved).map(seat => [seat.key, seat.profile]), keys.map(key => [key, calm]));
assert(!keys.includes(sync(line.seats, saved.slice(1))[0].key));
"""
    result = subprocess.run(["node", "--input-type=module", "-e", script],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
