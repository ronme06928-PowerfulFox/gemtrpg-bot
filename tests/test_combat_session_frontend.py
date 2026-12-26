"""計画49: 戦闘セッションのフロント表示（ラウンド操作の表示判定と終結後の盤面同期）。"""
import json
import re
import subprocess
from pathlib import Path
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[1]


def _run_node(script):
    subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )


def test_round_controls_follow_combat_phase():
    _run_node(r"""
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
let practice = false;
globalThis.document = { body: { classList: { contains: name => name === 'practice-room' && practice } } };
vm.runInThisContext(fs.readFileSync('./static/js/visual/visual_combat_session.js', 'utf8'));

const cases = [
  [{ play_mode: 'normal', combat_phase: 'ready' }, true, false],
  [{ play_mode: 'normal', combat_phase: 'active' }, true, true],
  [{ play_mode: 'normal' }, true, true],
  [{ play_mode: 'normal', combat_phase: 'active' }, false, false],
];
for (const [state, isGm, expected] of cases) {
  const actual = window.canShowRoundControls(state, isGm);
  if (actual !== expected) {
    throw new Error(`${JSON.stringify(state)} gm=${isGm}: expected ${expected}, got ${actual}`);
  }
}
practice = true;
if (window.canShowRoundControls({ play_mode: 'normal', combat_phase: 'active' }, true)) throw new Error('演習場では出さない');
""")


def test_every_round_control_render_path_uses_combat_phase_rule():
    dock = (ROOT / "static/js/action_dock.js").read_text(encoding="utf-8")
    sidebar = (ROOT / "static/js/visual/visual_ui.js").read_text(encoding="utf-8")

    assert dock.count("window.canShowRoundControls(battleState, isGMUser)") == 1
    assert "const canShowRoundButtons = isGMUser && !isBattleOnlyMode;" not in dock
    assert "window.canShowRoundControls(battleState, isGM)" in sidebar


def test_action_dock_groups_keep_the_same_buttons_and_titles():
    source = (ROOT / "static/4_visual_battle.html").read_text(encoding="utf-8")
    dock = source.split('id="action-dock"', 1)[1].split('id="map-viewport"', 1)[0]
    expected = {
        "戦闘": [
            ("dock-immediate-icon", "即時発動スキル"),
            ("dock-item-icon", "アイテム使用"),
        ],
        "キャラ": [
            ("dock-add-char-icon", "キャラクター追加"),
            ("dock-staging-icon", "未配置キャラクター"),
            ("dock-quick-edit-icon", "簡易ステータス編集"),
        ],
        "参照・設定": [
            ("dock-glossary-icon", "図鑑"),
            ("dock-arrow-toggle-icon", "敵の狙い"),
            ("dock-sound-toggle-icon", "効果音"),
            ("dock-motion-fx-icon", "演出の強さ"),
        ],
    }
    groups = re.findall(r'<div class="dock-group" role="group" aria-label="([^"]+)"[^>]*>(.*?)</div>', dock, re.S)
    assert [label for label, _ in groups] == list(expected)
    for label, contents in groups:
        buttons = ElementTree.fromstring("<group>" + contents + "</group>")
        assert [(button.get("id"), button.get("title")) for button in buttons] == expected[label]
        for button in buttons:
            assert button.tag == "button"
            assert button.find("img").get("src") == f"/static/icons/dock/{button.get('id')}.svg"
            assert button.find("img").get("alt") == ""

    # The exploration-to-battle transition restores the same markup.
    script = (ROOT / "static/js/action_dock.js").read_text(encoding="utf-8")
    assert 'id="dock-immediate-icon"' not in script
    # The legacy duel panel is never opened by the select/resolve flow (REPO-LEGACY-MATCH).
    assert "dock-match-icon" not in script


def test_dock_manifest_contains_the_adopted_originals_and_only_dock_icons():
    assets = ROOT / "static/icons"
    prototype = ROOT / "scripts/ui_dock_proto/icons/grid"
    icons = json.loads((assets / "manifest.json").read_text(encoding="utf-8"))["icons"]
    assert len({icon["id"] for icon in icons}) == len(icons) == 19
    assert {icon["role"] for icon in icons} == {"battle", "character", "reference", "navigation", "exploration"}
    originals = {
        "dock-match-icon": "candidates/tokens-spark.svg",
        "dock-settings-icon": "candidates/gear-eight.svg",
    }
    new_icons = {
        "dock-arrow-toggle-icon", "dock-sound-toggle-icon", "dock-motion-fx-icon",
        "sr-resolve-confirm-btn", "dock-to-exploration-btn",
        "dock-background-icon", "dock-exploration-roll-icon", "dock-to-battle-btn",
    }
    for icon in icons:
        assert set(icon) == {"id", "name", "role", "file"}
        assert icon["name"]
        path = assets / icon["file"]
        assert ElementTree.parse(path).getroot().get("viewBox") == "0 0 24 24"
        if icon["id"] not in new_icons:
            assert path.read_bytes() == (prototype / originals.get(icon["id"], path.name)).read_bytes()

    resolve = next(icon for icon in icons if icon["id"] == "sr-resolve-confirm-btn")
    preview = json.loads((ROOT / "scripts/ui_dock_proto/manifest.json").read_text(encoding="utf-8"))
    first, second = preview["resolveStartCandidates"]
    assert ROOT / first["file"] == assets / resolve["file"]
    assert ElementTree.parse(ROOT / second["file"]).getroot().get("viewBox") == "0 0 24 24"


def test_exploration_dock_groups_gm_controls_and_uses_shared_sound_state():
    _run_node(r"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const createElement = tag => ({
  tag, children: [], attributes: {}, style: {},
  getBoundingClientRect: () => ({ right: 40, top: 300 }),
  contains(node) { return node === this || this.children.some(child => child.contains(node)); },
  focus() { focused = this; },
  remove() { body.children = body.children.filter(child => child !== this); },
  append(...children) { this.children.push(...children); },
  appendChild(child) { this.append(child); },
  replaceChildren(...children) { this.children = children; },
  setAttribute(key, value) { this.attributes[key] = value; },
  querySelector(selector) {
    for (const child of this.children) {
      const match = `#${child.id}` === selector ? child : child.querySelector(selector);
      if (match) return match;
    }
    return null;
  },
});
const dock = createElement('div'), body = createElement('body'), pressed = {};
let enabled = true, volume = 0.55, focused = null;
let samples = 0;
const emitted = [];
const context = {
  document: { createElement, body, addEventListener: (name, fn) => { pressed[name] = fn; }, removeEventListener: name => { delete pressed[name]; },
    getElementById: id => id === 'action-dock' ? dock : dock.querySelector(`#${id}`) },
  battleState: { characters: [] },
  currentUserAttribute: 'GM',
  currentRoomName: 'test-room',
  socket: { emit: (...args) => emitted.push(args) },
  openCharLoadModal() {}, toggleStagingAreaOverlay() {}, openRoomEncyclopedia() {}, openExplorationCheckWindow() {},
  SoundFx: {
    getSettings: () => ({ enabled, volume }),
    setEnabled: value => (enabled = value),
    setVolume: value => { volume = value; },
    playDiceRoll: () => { samples++; },
  },
  showAppConfirm: async () => true,
};
context.window = context;
vm.createContext(context);
for (const path of ['action_dock.js', 'exploration/exploration_dock.js']) {
  vm.runInContext(fs.readFileSync(`./static/js/${path}`, 'utf8'), context);
}

context.ExplorationDock.render(dock, true);
const [explore, character, reference, back] = dock.children;
assert.deepEqual([explore, character, reference].map(group => group.attributes['aria-label']),
  ['探索', 'キャラ', '参照・設定']);
assert.deepEqual(explore.children.map(button => button.id), ['dock-background-icon', 'dock-exploration-roll-icon']);
assert.deepEqual(character.children.map(button => button.id),
  ['dock-add-char-icon', 'dock-staging-icon', 'dock-quick-edit-icon']);
assert.equal(character.children[0].title, 'キャラクター追加');
assert.deepEqual(reference.children.map(button => button.id), ['dock-glossary-icon', 'dock-sound-toggle-icon']);
assert.equal(back.id, 'dock-to-battle-btn');
for (const button of [...explore.children, ...character.children, ...reference.children, back]) {
  assert.equal(button.tag, 'button');
  assert.equal(button.type, 'button');
  assert(button.innerHTML.includes(`<img class="dock-glyph" src="/static/icons/dock/${button.id}.svg" alt=""`));
}
await back.onclick();
assert.equal(JSON.stringify(emitted), JSON.stringify([['request_change_mode', {room: 'test-room', mode: 'battle'}]]));

const sound = reference.children[1];
assert.equal(sound.attributes['aria-pressed'], 'true');
assert(sound.title.includes('55%'));
sound.onclick();
const [menu] = body.children, [power, slider, amount] = menu.children;
assert.deepEqual([slider.value, amount.textContent, focused], ['55', '55%', slider]);
power.onclick();
assert.equal(sound.attributes['aria-pressed'], 'false');
assert.equal(power.textContent, '切');
assert.equal(sound.style.opacity, undefined);
assert.equal(sound.disabled, undefined);
assert.equal(samples, 0);
context.ExplorationDock.render(dock, true);
assert.equal(dock.querySelector('#dock-sound-toggle-icon'), sound);
assert.equal(sound.attributes['aria-pressed'], 'false');
assert.equal(character.children[2].disabled, true);
context.battleState.characters.push({ id: 'char' });
context.ExplorationDock.render(dock, true);
assert.equal(character.children[2].disabled, false);

context.currentUserAttribute = 'PL';
context.ExplorationDock.render(dock, false);
assert.equal(dock.children.length, 3);
assert.deepEqual(dock.children[0].children.map(button => button.id), ['dock-exploration-roll-icon']);
const playerSound = dock.querySelector('#dock-sound-toggle-icon');
assert.equal(playerSound.attributes['aria-pressed'], 'false');
// 切の時に音量を動かすと入に戻り、離した時に1回だけ鳴る。
slider.value = '30';
slider.oninput();
assert.deepEqual([enabled, volume, samples, amount.textContent], [true, 0.3, 0, '30%']);
slider.onchange();
assert.equal(samples, 1);
// 窓の中を押しても閉じず、外を押すと閉じる。
pressed.pointerdown({ target: slider });
assert.equal(body.children.length, 1);
pressed.pointerdown({ target: dock });
assert.equal(body.children.length, 0);
assert.equal(pressed.pointerdown, undefined);
// 開いたボタンをもう一度押すか Esc で閉じる。Esc は解決のスキップへ伝えない。
playerSound.onclick();
pressed.pointerdown({ target: playerSound });
playerSound.onclick();
assert.equal(body.children.length, 0);
playerSound.onclick();
let stopped = false;
body.children[0].onkeydown({ key: 'Escape', stopPropagation() { stopped = true; } });
assert.deepEqual([stopped, body.children.length, focused], [true, 0, playerSound]);
""")


def test_background_controls_share_the_exploration_dock_glyph():
    html = (ROOT / "static/4_visual_battle.html").read_text(encoding="utf-8")
    for key in ("exp-bg-update-btn", "battle-bg-settings-btn"):
        control = re.search(rf'<button id="{key}"[^>]*>.*?</button>', html, re.S)
        assert '<img class="dock-glyph" src="/static/icons/dock/dock-background-icon.svg" alt=""' in control[0]


def test_resolve_start_is_shown_by_phase_and_permission_and_waits_for_every_declaration():
    page = (ROOT / "static/4_visual_battle.html").read_text(encoding="utf-8")
    button = page.split('id="sr-resolve-confirm-btn"', 1)[1].split("</button>", 1)[0]
    assert "/static/icons/dock/sr-resolve-confirm-btn.svg" in button and "解決開始" in button
    _run_node(r"""
import assert from 'node:assert/strict';
import { actionDock } from './static/js/battle/components/ActionDock.js';
const button = {};
globalThis.document = { getElementById: id => id === 'sr-resolve-confirm-btn' ? button : null };
globalThis.window = { HollowParty: { canProgress: () => true } };
const draw = state => { actionDock._renderResolveStart(state); return [button.hidden, button.disabled]; };
const state = { play_mode: 'normal', phase: 'select', slots: { a: {} }, intents: {} };
assert.deepEqual(draw(state), [false, true]);
state.intents.a = { committed: true };
assert.deepEqual(draw(state), [false, false]);
assert.equal(draw({ ...state, combat_phase: 'ready' })[0], true);
assert.equal(draw({ ...state, phase: 'round_end' })[0], true);
assert.equal(draw({ ...state, mode: 'exploration' })[0], true);
actionDock._resolveStartPending = true;
assert.deepEqual(draw({ ...state, play_mode: 'hollow' }), [false, true]);
window.HollowParty.canProgress = () => false;
assert.equal(draw({ ...state, play_mode: 'hollow' })[0], true);
""")


def test_exploration_switch_uses_a_map_button_and_keeps_the_gm_confirmation():
    _run_node(r"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
let button;
const sent = [];
const dock = { classList: { contains: () => false }, appendChild: element => { button = element; } };
const window = { canShowRoundControls: () => false, currentUserRole: 'Player', showAppConfirm: async () => false };
const context = {
  window,
  battleState: { mode: 'battle', characters: [] },
  currentRoomName: 'room',
  document: {
    getElementById: id => id === 'action-dock' ? dock : null,
    createElement: tag => ({ tag }), querySelector: () => null,
  },
  socket: { emit: (...args) => sent.push(args) },
};
vm.runInNewContext(fs.readFileSync('./static/js/action_dock.js', 'utf8'), context);
context.updateActionDock();
assert.equal(button, undefined);
window.currentUserRole = 'GM';
context.updateActionDock();
assert.equal(button.tag, 'button');
assert.equal(button.type, 'button');
assert.equal(button.title, '探索パートへ切替');
assert.match(button.innerHTML, /class="dock-glyph" src="\/static\/icons\/dock\/dock-to-exploration-btn.svg" alt=""/);
await button.onclick();
assert.equal(sent.length, 0);
window.showAppConfirm = async () => true;
await button.onclick();
assert.equal(JSON.stringify(sent), JSON.stringify([['request_change_mode', { room: 'room', mode: 'exploration' }]]));
""")


def test_dock_reflects_window_visibility_and_keeps_the_used_seal_separate():
    _run_node(r"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const icon = { dataset: { used: 'true' }, setAttribute(key, value) { this[key] = value; } };
const book = { open: true };
const entries = new Map([['.encyclopedia-room', book]]);
const context = { window: {}, document: { querySelector: selector => entries.get(selector) } };
vm.runInNewContext(fs.readFileSync('./static/js/action_dock.js', 'utf8'), context);
context.syncDockWindow(icon, '.encyclopedia-room');
assert.equal(icon.dataset.windowState, 'open');
assert.equal(icon['aria-expanded'], 'true');
assert.equal(icon.dataset.used, 'true');
book.open = false;
context.syncDockWindow(icon, '.encyclopedia-room');
assert.equal(icon.dataset.windowState, 'closed');
assert.equal(icon['aria-expanded'], 'false');
entries.clear();
context.syncDockWindow(icon, '.encyclopedia-room');
assert.equal(icon.dataset.windowState, 'closed');
""")


def test_store_clears_previous_round_slots_when_round_changes():
    _run_node(r"""
import { store } from './static/js/battle/core/BattleStore.js';

const base = { room_id: 'R', battle_id: 'battle_R', phase: 'round_end' };
store.applyBattleState({ ...base, round: 1, slots: { s1: { actor_id: 'a' } }, timeline: ['s1'] });

store.applyBattleState({ ...base, round: 1, slots: {}, timeline: [] });
if (Object.keys(store.state.slots).length !== 1 || store.state.timeline.length !== 1) {
  throw new Error('a transient empty snapshot in the same round must keep the slots');
}

store.applyBattleState({ ...base, round: 0, slots: {}, timeline: [] });
if (Object.keys(store.state.slots).length !== 0 || store.state.timeline.length !== 0) {
  throw new Error('slots from a previous round must be cleared after the round changes');
}
""")


def test_store_clears_board_when_room_state_announces_round_change_first():
    # 戦闘終結時の実際の到着順: ルーム状態(setState)が先に Round 0 を伝え、
    # その後に空のスロット情報(applyBattleState)が届く。
    _run_node(r"""
import { store } from './static/js/battle/core/BattleStore.js';

const base = { room_id: 'R', battle_id: 'battle_R', phase: 'round_end' };
store.applyBattleState({ ...base, round: 1, slots: { s1: { actor_id: 'a' } }, timeline: ['s1'], intents: { s1: { skill_id: 'E-00' } } });

store.setState({ round: 0, phase: 'round_end', timeline: [] });
store.applyBattleState({ ...base, round: 0, slots: {}, timeline: [] });

const st = store.state;
if (Object.keys(st.slots).length !== 0 || st.timeline.length !== 0 || Object.keys(st.intents || {}).length !== 0) {
  throw new Error(`previous round board survived: ${JSON.stringify({ slots: st.slots, timeline: st.timeline, intents: st.intents })}`);
}
""")


def test_store_keeps_new_round_slots_in_either_arrival_order():
    _run_node(r"""
import { store } from './static/js/battle/core/BattleStore.js';

const base = { room_id: 'R', battle_id: 'battle_R' };
const newRound = { ...base, round: 2, phase: 'select', slots: { s2: { actor_id: 'a' } }, timeline: ['s2'] };

store.applyBattleState({ ...base, round: 1, phase: 'round_end', slots: { s1: { actor_id: 'a' } }, timeline: ['s1'] });
store.setState({ round: 2, phase: 'select' });
store.applyBattleState(newRound);
if (JSON.stringify(Object.keys(store.state.slots)) !== '["s2"]') throw new Error('room state first: ' + JSON.stringify(store.state.slots));

store.applyBattleState({ ...newRound, round: 3, slots: { s3: { actor_id: 'a' } }, timeline: ['s3'] });
store.setState({ round: 3, phase: 'select' });
if (JSON.stringify(Object.keys(store.state.slots)) !== '["s3"]') throw new Error('slots first: ' + JSON.stringify(store.state.slots));
""")


def test_dock_icon_faces_stand_out_from_the_button_ground():
    # UI foundation plan 7.5: the shadow face used to match the button ground (1.1:1).
    old_faces = {"#27384a", "#638298", "#5ba5aa", "#aa7153", "#9a79b4"}
    for path in (ROOT / "static/icons/dock").glob("*.svg"):
        colors = set(re.findall(r"#[0-9a-fA-F]{6}", path.read_text(encoding="utf-8").lower()))
        assert not colors & old_faces, path.name
    css = (ROOT / "static/css/modules/action_dock.css").read_text(encoding="utf-8")
    assert "background: #151823;" in css
    assert "#292e43" not in css
    heading = re.search(r".dock-heading-icon {([^}]*)}", css).group(1)
    assert "background: #151823;" in heading
