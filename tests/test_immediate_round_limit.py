from copy import deepcopy
from pathlib import Path
import subprocess
from types import SimpleNamespace

from manager.battle import common_manager, duel_solver
from tests.test_select_resolve_smoke import _base_state, _make_actor, _state_value
from tests.test_cost_payment_order import _skill, _update_stat


def _setup(monkeypatch):
    actor = _make_actor('A1', 'ally')
    actor['states'] = [{'name': 'FP', 'value': 20}]
    actor['flags'] = {'other_flag': True}
    state = _base_state([actor])
    state['play_mode'] = 'normal'
    state['is_round_ended'] = False
    skill = _skill('INSTANT', 0, fp=2, mp=3)
    skill['tags'] = ['即時発動']
    emitted = []
    snapshots = []
    monkeypatch.setattr(duel_solver, 'all_skill_data', {'INSTANT': skill})
    monkeypatch.setattr(duel_solver, 'get_room_state', lambda _room: state)
    monkeypatch.setattr(duel_solver, '_update_char_stat', _update_stat)
    monkeypatch.setattr(duel_solver, 'broadcast_log', lambda *a, **k: None)
    monkeypatch.setattr(duel_solver, 'broadcast_state_update', lambda *a: snapshots.append(deepcopy(state)))
    monkeypatch.setattr(duel_solver, 'save_specific_room_state', lambda *a: None)
    monkeypatch.setattr(duel_solver, 'socketio', SimpleNamespace(emit=lambda *a, **k: emitted.append((a, k))))
    monkeypatch.setattr(common_manager, 'get_room_state', lambda _room: state)
    monkeypatch.setattr(common_manager, 'save_specific_room_state', lambda *a: None)
    monkeypatch.setattr(common_manager, 'broadcast_log', lambda *a, **k: None)
    monkeypatch.setattr(common_manager, 'broadcast_state_update', lambda *a: snapshots.append(deepcopy(state)))
    monkeypatch.setattr(common_manager, 'emit_select_resolve_events', lambda *a, **k: None)
    monkeypatch.setattr(common_manager, 'emit', lambda *a, **k: emitted.append(a))
    monkeypatch.setattr(common_manager, '_safe_emit', lambda *a, **k: emitted.append(a))
    from manager import room_manager
    monkeypatch.setattr(room_manager, 'save_specific_room_state', lambda *a: None)
    # 単独実行でも本物のルーム読み込みへ進まないよう、ルーム側のログも止める。
    monkeypatch.setattr(room_manager, 'broadcast_log', lambda *a, **k: None)
    return state, actor, emitted, snapshots


def _use():
    duel_solver.handle_skill_declaration('room_t', {
        'actor_id': 'A1', 'target_id': 'A1', 'skill_id': 'INSTANT',
        'commit': True, 'prefix': 'immediate',
    }, 'tester', sid='sid_requester')


def test_second_immediate_in_same_round_is_rejected_without_payment(monkeypatch):
    state, actor, emitted, _snapshots = _setup(monkeypatch)
    _use()
    assert actor['flags']['immediate_action_used'] is True
    assert actor['mp'] == 47
    _use()
    assert actor['mp'] == 47
    assert _state_value(actor, 'FP') == 18
    assert state['timeline'] == []  # immediate never consumes an ordinary slot
    rejections = [(args, kwargs) for args, kwargs in emitted if '1ラウンドに1回' in str(args)]
    assert rejections
    # The rejection is shown only to the requester, not broadcast to the room.
    assert all(kwargs.get('to') == 'sid_requester' for _args, kwargs in rejections)


def test_new_round_allows_immediate_again_and_broadcasts_unset_flag(monkeypatch):
    state, actor, _emitted, snapshots = _setup(monkeypatch)
    _use()
    state['timeline'] = [{'id': 'A', 'char_id': actor['id'], 'acted': True}]
    assert common_manager.process_full_round_end('room_t', 'tester') is True
    assert common_manager.process_round_start('room_t', 'tester') is True
    assert state['round'] == 2
    assert not actor['flags'].get('immediate_action_used')
    assert actor['flags']['other_flag'] is True
    assert not snapshots[-1]['characters'][0]['flags'].get('immediate_action_used')
    _use()
    assert actor['mp'] == 44
    assert _state_value(actor, 'FP') == 16


def test_rejected_round_start_does_not_restore_immediate(monkeypatch):
    _state, actor, _emitted, _snapshots = _setup(monkeypatch)
    _use()
    assert common_manager.process_round_start('room_t', 'tester') is False
    assert actor['flags']['immediate_action_used'] is True


def test_action_dock_and_immediate_row_reenable_from_updated_character_state():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function element(tag) {
  return {
    tag, children: [], style: {}, dataset: {},
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    appendChild(child) { this.children.push(child); },
  };
}
const icon = element('div');
global.document = {
  getElementById: id => id === 'dock-immediate-icon' ? icon : null,
  createElement: element,
};
global.window = { allSkillData: { INSTANT: { tags: ['即時発動'] } }, canShowRoundControls: () => false };
global.currentUsername = 'tester';
global.currentUserId = 'u1';
global.battleState = { mode: 'battle', characters: [] };
vm.runInThisContext('const skillTagNames = ' + fs.readFileSync('data/skill_tag_names.json', 'utf8'));
vm.runInThisContext(fs.readFileSync('static/js/action_dock.js', 'utf8'));
isCurrentUserGM = () => false;
const char = { id: 'A1', name: 'A1', owner: 'tester', x: 0, y: 0, hp: 100, commands: '【INSTANT instant】', flags: { immediate_action_used: true } };
battleState.characters = [{ ...char, x: -1 }];
updateActionDock();
assert.equal(icon.disabled, true, 'unplaced characters cannot use the window');
assert.equal(icon.dataset.used, 'false');
battleState.characters = [char];
updateActionDock();
assert.equal(icon.disabled, false, 'the used window can be reviewed');
assert.equal(icon.dataset.used, 'true');
let row = createImmediateCharRow(char);
assert.ok(row.children.find(child => child.tag === 'button').disabled);
// Apply the next-round server character snapshot and refresh the existing icon.
battleState = { mode: 'battle', characters: [{ ...char, flags: {} }] };
updateActionDock();
assert.equal(icon.disabled, false);
assert.equal(icon.dataset.used, 'false');
row = createImmediateCharRow(battleState.characters[0]);
assert.ok(!row.children.find(child => child.tag === 'button').disabled);
battleState.combat_phase = 'ready';
updateActionDock();
assert.equal(icon.disabled, true, 'the combat server rejects immediate skills during preparation');
assert.equal(icon.dataset.used, 'false');
"""
    result = subprocess.run(
        ['node', '-e', script], cwd=Path(__file__).resolve().parents[1],
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def _use_gem():
    duel_solver.handle_skill_declaration('room_t', {
        'actor_id': 'A1', 'target_id': 'A1', 'skill_id': 'GEM',
        'commit': True, 'prefix': 'immediate',
    }, 'tester', sid='sid_requester')


def _add_gem_skill(monkeypatch):
    gem = _skill('GEM', 0, fp=1, mp=1)
    gem['tags'] = ['即時発動', '宝石の加護']
    catalog = dict(duel_solver.all_skill_data)
    catalog['GEM'] = gem
    monkeypatch.setattr(duel_solver, 'all_skill_data', catalog)


def test_gem_skill_is_limited_to_once_per_battle_even_in_a_new_round(monkeypatch):
    state, actor, emitted, _snapshots = _setup(monkeypatch)
    _add_gem_skill(monkeypatch)
    _use_gem()
    assert actor['used_gem_protect_this_battle'] is True
    assert actor['mp'] == 49
    state['timeline'] = [{'id': 'A', 'char_id': actor['id'], 'acted': True}]
    assert common_manager.process_full_round_end('room_t', 'tester') is True
    assert common_manager.process_round_start('room_t', 'tester') is True
    _use_gem()
    # The stricter once-per-battle limit still applies after the round limit resets.
    assert actor['mp'] == 49
    assert _state_value(actor, 'FP') == 19
    rejections = [(args, kwargs) for args, kwargs in emitted if '1回の戦闘で1回' in str(args)]
    assert rejections and all(kwargs.get('to') == 'sid_requester' for _args, kwargs in rejections)
    # An ordinary instant skill is still available once in the new round.
    _use()
    assert actor['mp'] == 46


def test_new_battle_allows_gem_skill_again(monkeypatch):
    from manager.battle import combat_session
    _state, actor, _emitted, _snapshots = _setup(monkeypatch)
    _add_gem_skill(monkeypatch)
    _use_gem()
    combat_session.clear_combat_transients(_state)
    assert actor['used_gem_protect_this_battle'] is False
    assert common_manager.process_round_start('room_t', 'tester') is True
    _use_gem()
    assert actor['mp'] == 48


def test_action_dock_hides_gem_skill_used_in_this_battle():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function element(tag) {
  return {
    tag, children: [], style: {}, dataset: {},
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    appendChild(child) { this.children.push(child); },
  };
}
const icon = element('div');
global.document = {
  getElementById: id => id === 'dock-immediate-icon' ? icon : null,
  createElement: element,
};
global.window = { allSkillData: {
  GEM: { tags: ['即時発動', '宝石の加護'] },
  INSTANT: { tags: ['即時発動'] },
}, canShowRoundControls: () => false };
global.currentUsername = 'tester';
global.currentUserId = 'u1';
global.battleState = { mode: 'battle', characters: [] };
vm.runInThisContext('const skillTagNames = ' + fs.readFileSync('data/skill_tag_names.json', 'utf8'));
vm.runInThisContext(fs.readFileSync('static/js/action_dock.js', 'utf8'));
isCurrentUserGM = () => false;
const gemOnly = { id: 'A1', name: 'A1', owner: 'tester', x: 0, y: 0, hp: 100, commands: '【GEM gem】', flags: {}, used_gem_protect_this_battle: true };
battleState.characters = [gemOnly];
updateActionDock();
assert.equal(icon.dataset.used, 'true', 'only a used gem skill remains');
assert.equal(icon.disabled, false);
assert.equal(createImmediateCharRow(gemOnly).children.find(child => child.tag === 'button').disabled, true);
const both = { ...gemOnly, commands: '【GEM gem】【INSTANT instant】' };
battleState.characters = [both];
updateActionDock();
assert.equal(icon.dataset.used, 'false');
assert.equal(icon.disabled, false);
const row = createImmediateCharRow(both);
const select = row.children.find(child => child.tag === 'select');
const values = select.children.map(option => option.value);
assert.ok(values.includes('INSTANT'));
assert.ok(!values.includes('GEM'));
"""
    result = subprocess.run(
        ['node', '-e', script], cwd=Path(__file__).resolve().parents[1],
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_immediate_window_shows_selected_skill_detail_and_keeps_it_on_refresh():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function element(tag) {
  return {
    tag, children: [], style: {}, dataset: {}, className: '', innerHTML: '', hidden: false, value: '',
    get options() { return this.children; },
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    appendChild(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    querySelector(selector) {
      for (const child of this.children) {
        if (selector === child.tag || selector === '.' + child.className) return child;
        const found = child.querySelector?.(selector);
        if (found) return found;
      }
      return null;
    },
  };
}
const list = element('div');
global.document = {
  getElementById: id => id === 'immediate-skill-list' ? list : null,
  createElement: element,
};
global.window = {
  allSkillData: { INSTANT: { tags: ['即時発動'], 'チャットパレット': '【INSTANT 元の名前】', '効果': '自分のFPを2回復' } },
  formatSkillDetailHTML: skill => `<card>${skill['チャットパレット']}|${skill['効果']}</card>`,
};
global.currentUsername = 'tester';
global.currentUserId = 'u1';
vm.runInThisContext('const skillTagNames = ' + fs.readFileSync('data/skill_tag_names.json', 'utf8'));
vm.runInThisContext(fs.readFileSync('static/js/action_dock.js', 'utf8'));
const char = { id: 'A1', name: 'A1', owner: 'tester', x: 0, y: 0, hp: 100, commands: '【INSTANT 自分の名前】', flags: {} };
global.battleState = { mode: 'battle', characters: [char] };

refreshImmediateSkillList();
let row = list.children[0];
let select = row.querySelector('select');
let detail = row.querySelector('.immediate-skill-detail');
assert.equal(detail.hidden, true, 'nothing is selected yet');
assert.equal(detail.innerHTML, '');

select.value = 'INSTANT';
select.onchange();
assert.equal(detail.hidden, false);
assert.equal(detail.innerHTML, '<card>【INSTANT 自分の名前】|自分のFPを2回復</card>');

select.value = '';
select.onchange();
assert.equal(detail.hidden, true, 'clearing the selection hides the detail');

select.value = 'INSTANT';
select.onchange();
// A state update that rebuilds the rows keeps the chosen skill and its detail.
battleState = { mode: 'battle', characters: [{ ...char, name: 'A1改' }] };
refreshImmediateSkillList();
row = list.children[0];
assert.equal(row.querySelector('select').value, 'INSTANT');
detail = row.querySelector('.immediate-skill-detail');
assert.equal(detail.hidden, false);
assert.match(detail.innerHTML, /自分のFPを2回復/);
"""
    result = subprocess.run(
        ['node', '-e', script], cwd=Path(__file__).resolve().parents[1],
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
