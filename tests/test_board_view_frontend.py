"""戦闘の画面の視点・矢印・天幕・配分（計画73 73-4）。"""

from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def run(script):
    result = subprocess.run(["node", "--input-type=module", "-e", "import assert from 'node:assert/strict';\n" + script],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr


def test_view_keeps_the_pointed_place_still_and_never_shows_outside_the_board():
    run(r"""
import { clampView, project, zoomAt } from './static/js/battle/board/camera.js';
const size = { width: 800, height: 600 }, start = { s: 1, x: 0, y: 0 };
const at = (view, x, y) => [(x - view.x) / view.s, (y - view.y) / view.s];

let view = zoomAt(start, 2, 400, 300, size);
assert.deepEqual(view, { s: 2, x: -400, y: -300 });
view = zoomAt(start, 1.5, 600, 100, size);
assert.ok(at(view, 600, 100).every((v, i) => Math.abs(v - [600, 100][i]) < 1e-9), 'ポインターの下は動かない');
assert.equal(zoomAt(start, 100, 0, 0, size).s, 2.5);
assert.deepEqual(zoomAt(view, .01, 0, 0, size), start, '縮めると1倍で全員が収まる');
assert.deepEqual(clampView({ s: 2, x: 999, y: -9999 }, size), { s: 2, x: 0, y: -600 }, '盤面の外は見せない');
assert.deepEqual(clampView({ s: 1, x: -50, y: 50 }, size), start);

// 立ち絵と間隔だけが大きくなり、足元と中心は背景と一緒に動く。
const place = { side: 'ally', post: 0, row: 0, x: 100, y: 200, w: 120, portrait: 100, infoWidth: 112 };
assert.deepEqual(project(place, 1), place);
const near = project(place, 2);
assert.equal(near.portrait, 200);
assert.equal(near.infoWidth, 112);
assert.equal(near.x + near.w / 2, 2 * (place.x + place.w / 2));
assert.equal(near.y + 44 + near.portrait, 2 * (place.y + 44 + place.portrait));
""")


def test_focus_fills_the_open_side_and_matches_people_with_and_without_a_frame():
    run(r"""
import { clampView, FOCUS_INFO, focusView, project } from './static/js/battle/board/camera.js';
import { INFO, SLOT } from './static/js/battle/board/formation.js';
const size = { width: 1400, height: 600 }, side = 640, info = INFO.h * FOCUS_INFO;
for (const x of [60, 1200]) for (const framed of [true, false]) {
  const place = { side: 'ally', post: 0, row: 0, x, y: 200, w: 120, portrait: 110, infoWidth: 112 };
  const view = focusView({ ...place, framed }, size, side), near = project(place, view.s);
  const top = view.y + near.y, bottom = top + SLOT + near.portrait + info;
  assert.ok(Math.abs(view.x + near.x + near.w / 2 - (1400 - side) / 2) < 1);
  assert.ok(Math.abs(top - (600 - bottom)) < 1, '速度・立ち絵・情報のまとまりが上下の中央');
  assert.ok(top >= 7.9 && (!framed || top < 9), '立て札は高さいっぱい');
}
const of = framed => focusView({ x: 0, y: 0, w: 100, portrait: 60, framed }, size, side).s;
assert.ok(of(true) > 4, '人数が多くて小さい駒でも、同じ大きさまで寄る');
assert.ok(Math.abs(of(false) / of(true) - .85) < 1e-9, '枠なしは、札の中の人物と背をそろえる');
assert.equal(focusView({ x: 0, y: 0, w: 600, portrait: 600, framed: true }, size, side).s, 1, '大きなボスは縮めない');
assert.deepEqual(clampView({ s: 9, x: -9999, y: 0 }, { ...size, side, max: 4 }), { s: 4, x: 1400 * -3 - side, y: 0 }, '欄の下まで動ける');
""")


def test_arrow_is_always_an_upward_arc_leaving_and_entering_from_above():
    run(r"""
import { arc, CEILING } from './static/js/battle/board/arc.js';
const at = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d;
const pairs = [[540, 360, 800, 360], [100, 250, 1000, 360], [540, 120, 800, 120], [240, 120, 1000, 250],
  [200, 360, 420, 250], [500, 360, 506, 130], [500, -60, 900, 300]];
for (const [x, y, u, v] of [...pairs, ...pairs.map(([x, y, u, v]) => [u, v, x, y])]) {
  const c = arc([x, y], [u, v], 20), message = [x, y, u, v].join('/');
  const ys = Array.from({ length: 401 }, (_, i) => at(c.sy, c.cy, c.cy, c.ey, i / 400));
  const xs = Array.from({ length: 41 }, (_, i) => at(c.sx, c.ax, c.bx, c.ex, i / 40));
  assert.ok(c.sy < y && c.ey < v && c.cy < Math.min(c.sy, c.ey), message);
  for (let i = 1; i < 400; i++) assert.ok(ys[i - 1] + ys[i + 1] - 2 * ys[i] > 0, message);
  for (let i = 1; i < 41; i++) assert.ok((xs[i] - xs[i - 1]) * (u - x) > 0, message);
  const high = Math.min(c.sy, c.ey);
  const wanted = Math.max(Math.min(CEILING, high - 8), high - 26 - Math.abs(u - x) * .09);
  assert.ok(Math.abs(Math.min(...ys) - wanted) < 1, message);
}
""")


STATE = r"""
globalThis.window = { allSkillData: { heal: { target_scope: 'ally' }, wave: { mass_type: 'mass_individual' } }
};
const { computeArrowGraph } = await import('./static/js/battle/board/arrow_graph.js');
const { pairing } = await import('./static/js/battle/board/pairing.js');
const slot = (slot_id, team, initiative) => ({ slot_id, actor_id: 'p-' + slot_id, team, initiative });
const aim = (skill_id, slot_id) => ({ skill_id, committed: true, target: { type: 'single_slot', slot_id } });
const state = (intents, more = {}) => ({ phase: 'select', characters: [],
  slots: { a: slot('a', 'ally', 4), b: slot('b', 'ally', 4), x: slot('x', 'enemy', 5), y: slot('y', 'enemy', 3) },
  intents, declare: {}, ...more });
const draft = (sourceSlotId, skillId, targetSlotId = null) => ({ declare: { sourceSlotId, editing: true, skillId, targetSlotId } });
"""


def test_canopy_pair_reads_the_same_match_from_both_ends_and_separates_one_sided_aims():
    run(STATE + r"""
const known = state({ a: aim('cut', 'x'), x: aim('bite', 'a'), b: aim('stab', 'y'), y: aim('claw', 'a') });
assert.deepEqual(pairing(known, 'a'), { ally: 'a', enemy: 'x', kind: 'match' });
assert.deepEqual(pairing(known, 'x'), pairing(known, 'a'));
assert.deepEqual(pairing(known, 'b'), { ally: 'b', enemy: 'y', kind: 'single', attacker: 'b' }, '一方攻撃');
assert.deepEqual(pairing(known, 'y'), { ally: 'a', enemy: 'y', kind: 'single', attacker: 'y' }, '敵の狙い');
assert.equal(pairing(known, null), null);

const quiet = state({ y: aim('claw', 'b') });
assert.deepEqual(pairing(quiet, 'b'), { ally: 'b', enemy: 'y', kind: 'single', attacker: 'y' }, '狙われている側からも読める');
assert.equal(pairing(quiet, 'a'), null, '何も決まっていない速度では出さない');
assert.deepEqual(pairing(state({ a: aim('heal', 'b') }), 'a'), { ally: 'a', enemy: null, kind: 'solo' }, '相手のいない技');

// 引き寄せで行き先が変わった敵は、変わった後の相手と組になる。
const pulled = state({ b: aim('stab', 'x'), x: aim('bite', 'a') }, { redirects: [{ from_slot: 'x', old_target_slot: 'a', new_target_slot: 'b' }] });
assert.deepEqual(pairing(pulled, 'x'), { ally: 'b', enemy: 'x', kind: 'match' });
""")


def test_canopy_pair_previews_the_chosen_skill_without_changing_the_state():
    run(STATE + r"""
const intents = { x: aim('bite', 'a'), y: aim('claw', 'b') };
const picking = state(intents, draft('a', 'cut')), before = JSON.stringify(picking);
assert.deepEqual(pairing(picking, 'y'), { ally: 'a', enemy: 'y', kind: 'draft', attacker: 'a' }, '触れた相手を狙った場合');
assert.deepEqual(pairing(picking, null), { ally: 'a', enemy: null, kind: 'solo' });
assert.equal(JSON.stringify(picking), before);
const aimed = state(intents, draft('a', 'cut', 'x'));
assert.deepEqual(pairing(aimed, null), { ally: 'a', enemy: 'x', kind: 'draft', attacker: 'a' });
assert.deepEqual(pairing(aimed, 'b'), { ally: 'b', enemy: 'y', kind: 'single', attacker: 'y' }, '味方に触れたらその味方の組');
assert.deepEqual(pairing(state(intents, draft('a', 'heal')), 'y'), { ally: 'b', enemy: 'y', kind: 'single', attacker: 'y' });
assert.deepEqual(pairing(state(intents, draft('a', 'wave')), null), { ally: 'a', enemy: null, kind: 'solo' });
assert.deepEqual(pairing(state(intents, draft('a', null)), null), null, '技を選ぶ前');

// 引き寄せで別の敵に固定された枠は、触れた敵の狙いだけを出す。
const locked = state({ ...intents, a: aim('cut', 'x') }, draft('a', 'cut', 'x'));
locked.slots.a.locked_target = true;
assert.deepEqual(pairing(locked, 'y'), { ally: 'b', enemy: 'y', kind: 'single', attacker: 'y' });
// 敵を動かすGMも、左が味方・右が敵のまま読む。
assert.deepEqual(pairing(state({ a: aim('cut', 'x') }, draft('y', 'claw')), 'a'), { ally: 'a', enemy: 'y', kind: 'draft', attacker: 'y' });
""")


def test_enemy_arrows_follow_the_three_steps_while_matches_and_allies_always_stay():
    run(STATE + r"""
const { shownArrows } = await import('./static/js/battle/board/arrows.js');
const value = state({ a: aim('cut', 'x'), x: aim('bite', 'a'), b: aim('stab', 'x'), y: aim('claw', 'b') });
const ids = (mode, hover) => shownArrows(value, mode, hover).map(row => `${row.look}:${row.from}>${row.to}`).sort();
assert.deepEqual(ids('off', 'y'), ['ally:b>x', 'match:a>x']);
assert.deepEqual(ids('hover', null), ['ally:b>x', 'match:a>x']);
assert.deepEqual(ids('hover', 'a'), ['ally:b>x', 'match:a>x']);
assert.deepEqual(ids('hover', 'y'), ['ally:b>x', 'enemy:y>b', 'match:a>x']);
assert.deepEqual(ids('hover', 'b'), ids('all', null), '狙われている側に触れても出る');
const editing = { ...value, ...draft('b', 'stab', 'y') };
assert.deepEqual(shownArrows(editing, 'hover', null).filter(row => row.draft).map(row => row.from), ['b']);
assert.deepEqual(shownArrows({ ...value, declare: { sourceSlotId: 'a' } }, 'off', null).filter(row => row.draft), [], '確定済みの枠を選んだだけでは編集中にしない');
assert.deepEqual(shownArrows({ ...value, phase: 'resolve_single' }, 'all', 'y'), [], '解決が始まったら消す');
""")


def test_canopy_shows_cost_effect_and_note_as_plain_labeled_text():
    run(r"""
globalThis.window = {};
const fs = await import('node:fs');
(0, eval)(fs.readFileSync('static/js/common/skill_effect_text.js', 'utf8'));
const { sections } = await import('./static/js/battle/board/canopy.js');
const rows = sections({ コスト: 'MP:3', 発動時効果: '[①的中時]:[[W-01|出血]]を2付与 [使用時]:FPを1得る', 特記: 'なし', チャットパレット: '2+1d8+1d6【A 斬】' });
assert.deepEqual(rows.map(([tag]) => tag), ['消費', '使用時', '①的中時']);
assert.equal(rows[2][1], '[[W-01|出血]]を2付与', '用語は表示の時に変換する');
assert.deepEqual(sections({ 発動時効果: '-', 特記: '' }), [['効果', '追加効果なし']]);
assert.deepEqual(sections(undefined), []);
""")


def test_unread_mark_is_only_for_live_talk_while_the_right_column_is_folded():
    script = r"""
const fs = await import('node:fs'), vm = await import('node:vm');
const classes = new Set(), root = { dataset: {}, classList: { contains: n => classes.has(n),
  toggle: (n, on) => { on ? classes.add(n) : classes.delete(n); return on; } } };
const attributes = {}, button = { dataset: {}, setAttribute: (k, v) => { attributes[k] = v; }, classList: { toggle() {} } };
const context = { console, currentUsername: 'me', currentUserAttribute: 'Player',
  document: { getElementById: id => ({ 'visual-battle-container': root, 'battle-chat-btn': button })[id] || null } };
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync('static/js/visual/visual_layout.js', 'utf8'), context);
context.setBattleView('battle');
context.setupChatDrawer();
assert.equal(root.dataset.view, 'battle');
assert.equal(attributes['aria-expanded'], 'false');
const unread = () => 'unread' in button.dataset;
for (const log of [{ type: 'dice' }, { type: 'system' }, { type: 'chat', secret: true, user: 'gm' }]) {
  context.noticeBattleChat(log);
  assert(!unread(), JSON.stringify(log));
}
context.noticeBattleChat({ type: 'chat', user: 'friend' });
assert(unread());
button.onclick();
assert(!unread(), '開いたら消す');
assert.equal(attributes['aria-expanded'], 'true');
context.noticeBattleChat({ type: 'chat', user: 'friend' });
assert(!unread(), '開いている間は付けない');
button.onclick();
context.setBattleView('exploration');
context.noticeBattleChat({ type: 'chat', user: 'friend' });
assert(!unread(), '探索では右の列が常に出ている');
"""
    run(script)


def test_battle_screen_has_one_stage_with_the_bar_below_and_no_timeline():
    page = (ROOT / "static/4_visual_battle.html").read_text(encoding="utf-8")
    bar = page.split('id="battle-bar"', 1)[1].split('id="exploration-viewport"', 1)[0]
    order = ["map-controls", "zoom-out-btn", "zoom-in-btn", "reset-view-btn", "battle-round", "battle-prep-actions",
             "battle-session-actions", "battle-chat-btn"]
    places = [bar.index(f'id="{name}"') for name in order]
    assert places == sorted(places)
    hand = page.split('id="battle-hand"', 1)[1].split('id="battle-page"', 1)[0]
    for name in ("sr-resolve-confirm-btn", "visual-round-start-btn", "visual-round-end-btn"):
        assert f'id="{name}"' in hand and page.count(f'id="{name}"') == 1, name
    assert "timeline" not in page
    for path in (ROOT / "static/js").rglob("*.js"):
        text = path.read_text(encoding="utf-8")
        if "4_visual" in str(path) or "dist" in path.parts:
            continue
        assert "visual-timeline" not in text and "TimelineComponent" not in text, path
        assert not re.search(r"visualScale|visualOffset|visualMapHandlers|VISUAL_SHOW_ARROWS", text), path
        assert not re.search(r"(mapViewport|expViewport)\.style\.display", text), path


def test_only_unconfirmed_canopy_questions_are_open_to_everyone():
    from events.battle.duel_routes import _is_preview_only
    assert _is_preview_only({"prefix": "declare_canopy_3", "commit": False})
    assert not _is_preview_only({"prefix": "declare_panel_s1"})
    assert not _is_preview_only({"prefix": "declare_canopy_3", "commit": True})
    assert not _is_preview_only({"prefix": "immediate_3"})
