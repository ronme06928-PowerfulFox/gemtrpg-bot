from types import SimpleNamespace

from events.battle import resolve_presentation_routes
import pytest

from manager.battle import resolve_presentation
from manager.battle.resolve_presentation import (
    claim_resolve_presentation,
    control_resolve_presentation,
    elapsed_ms,
    ensure_resolve_presentation,
    finalize_resolve_presentation,
    start_resolve_presentation,
)


def _battle_state(trace_count=2):
    return {
        'battle_id': 'battle_r1',
        'round': 3,
        'phase': 'round_end',
        'resolve': {
            'trace': [
                {'step_index': index, 'kind': 'one_sided'}
                for index in range(trace_count)
            ],
        },
    }


@pytest.fixture
def clock(monkeypatch):
    now = SimpleNamespace(ms=1_000_000)
    monkeypatch.setattr(resolve_presentation, '_now_ms', lambda: now.ms)
    return now


def _playing(trace_count=3):
    state = _battle_state(trace_count)
    start_resolve_presentation(state, 'controller', 'Alice')
    return state, finalize_resolve_presentation(state)


def _request(action='next', step=0, revision=2):
    return {'room_id': 'R1', 'battle_id': 'battle_r1', 'round': 3, 'action': action,
            'expected_step_index': step, 'expected_revision': revision}


def _route_context(state, *, user_id='controller', attribute='Player', present=True):
    emitted = []
    presentation_emits = []
    saved = []
    completed = []
    ctx = {
        'request': SimpleNamespace(sid='sid-1'),
        'emit': lambda *args, **kwargs: emitted.append((args, kwargs)),
        'is_sid_in_room': lambda _sid, _room: True,
        'is_user_in_room': lambda candidate, _room: present and candidate == 'controller',
        '_resolve_battle_id_for_room': lambda _room, _data: 'battle_r1',
        'get_or_create_select_resolve_state': lambda _room, battle_id=None: state,
        'ensure_resolve_presentation': ensure_resolve_presentation,
        'get_user_info_from_sid': lambda _sid: {
            'user_id': user_id,
            'username': user_id,
            'attribute': attribute,
        },
        '_emit_resolve_presentation': lambda *args, **kwargs: (
            presentation_emits.append((args, kwargs))
            or {'presentation': dict(ensure_resolve_presentation(state))}
        ),
        'claim_resolve_presentation': claim_resolve_presentation,
        'control_resolve_presentation': control_resolve_presentation,
        'save_specific_room_state': lambda room: saved.append(room),
        'socketio': SimpleNamespace(emit=lambda *args, **kwargs: emitted.append((args, kwargs))),
        '_complete_round_after_resolve': lambda *args: completed.append(args),
        'logger': SimpleNamespace(info=lambda *_args, **_kwargs: None, exception=lambda *_args, **_kwargs: None),
    }
    return ctx, emitted, presentation_emits, saved, completed


def test_clock_starts_when_the_calculation_is_finished(clock):
    state = _battle_state(2)
    presentation = start_resolve_presentation(state, 'controller', 'Alice')
    assert (presentation['status'], presentation['step_started_at'], elapsed_ms(presentation)) == ('playing', None, None)
    assert control_resolve_presentation(state, 'next')[1] is False

    clock.ms += 700
    revision = presentation['revision']
    finalize_resolve_presentation(state)
    assert presentation['step_total'] == 2
    assert presentation['revision'] == revision + 1
    assert elapsed_ms(presentation) == 0
    clock.ms += 300
    assert elapsed_ms(presentation) == 300


def test_next_walks_the_steps_and_completes_once(clock):
    state, presentation = _playing(2)
    clock.ms += 5000
    assert control_resolve_presentation(state, 'next')[1] is True
    assert (presentation['current_step_index'], presentation['status'], elapsed_ms(presentation)) == (1, 'playing', 0)
    assert control_resolve_presentation(state, 'next')[1] is True
    assert presentation['status'] == 'completed'
    assert control_resolve_presentation(state, 'next')[1] is False


def test_pause_keeps_the_elapsed_time_and_resume_continues_from_it(clock):
    state, presentation = _playing()
    clock.ms += 900
    assert control_resolve_presentation(state, 'pause')[1] is True
    assert control_resolve_presentation(state, 'pause')[1] is False
    clock.ms += 60_000
    assert elapsed_ms(presentation) == 900
    assert control_resolve_presentation(state, 'resume')[1] is True
    assert control_resolve_presentation(state, 'resume')[1] is False
    clock.ms += 100
    assert elapsed_ms(presentation) == 1000


def test_prev_rewinds_the_step_first_and_then_goes_back(clock):
    state, presentation = _playing()
    control_resolve_presentation(state, 'next')
    clock.ms += 3000
    control_resolve_presentation(state, 'prev')
    assert (presentation['current_step_index'], elapsed_ms(presentation)) == (1, 0)
    clock.ms += 400
    control_resolve_presentation(state, 'prev')
    assert (presentation['current_step_index'], elapsed_ms(presentation)) == (0, 0)
    control_resolve_presentation(state, 'prev')
    assert presentation['current_step_index'] == 0


def test_moving_while_paused_stays_paused_at_the_head_of_the_step(clock):
    state, presentation = _playing()
    clock.ms += 2000
    control_resolve_presentation(state, 'pause')
    clock.ms += 5000
    for action, step in (('next', 1), ('next', 2), ('prev', 1)):
        control_resolve_presentation(state, action)
        clock.ms += 1000
        assert (presentation['current_step_index'], elapsed_ms(presentation)) == (step, 0)
        assert presentation['paused_at']


def test_skip_goes_home_first_and_completes_the_second_time(clock):
    state, presentation = _playing()
    control_resolve_presentation(state, 'pause')
    control_resolve_presentation(state, 'skip')
    assert (presentation['status'], presentation['current_step_index'], presentation['skipped'], presentation['paused_at']) == (
        'playing', 2, True, None)
    control_resolve_presentation(state, 'prev')
    assert (presentation['current_step_index'], presentation['skipped']) == (2, False)
    control_resolve_presentation(state, 'skip')
    control_resolve_presentation(state, 'skip')
    assert presentation['status'] == 'completed'


def test_unknown_action_changes_nothing():
    state, presentation = _playing()
    before = dict(presentation)
    assert control_resolve_presentation(state, 'finish') == (before, False)


def test_internal_steps_and_fizzles_are_not_staged():
    state = _battle_state(0)
    state['resolve']['trace'] = [
        {'kind': 'redirect'},
        {'step_index': 1, 'kind': 'clash'},
        {'step_index': 2, 'kind': 'redirect'},
        {'step_index': 3, 'kind': 'fizzle', 'notes': 'no_intent'},
        {'step_index': 4, 'kind': 'fizzle', 'notes': 'target_dead'},
        {'step_index': 5, 'kind': 'one_sided'},
    ]
    start_resolve_presentation(state, 'controller', 'Alice')
    presentation = finalize_resolve_presentation(state)
    assert (presentation['step_total'], presentation['current_step_index']) == (2, 1)
    control_resolve_presentation(state, 'next')
    assert presentation['current_step_index'] == 5


def test_only_fizzles_complete_without_a_stage():
    state = _battle_state(0)
    state['resolve']['trace'] = [{'step_index': 0, 'kind': 'fizzle', 'notes': 'target_dead'}]
    start_resolve_presentation(state, 'controller', 'Alice')
    assert finalize_resolve_presentation(state)['status'] == 'completed'


@pytest.mark.parametrize('action', ['pause', 'resume', 'prev', 'next', 'skip'])
def test_control_rejects_non_controller_and_returns_latest_state(action):
    state, presentation = _playing()
    if action == 'resume':
        control_resolve_presentation(state, 'pause')
    before = dict(presentation)
    ctx, _emitted, presentation_emits, saved, completed = _route_context(state, user_id='other')

    resolve_presentation_routes.handle_control(_request(action, revision=before['revision']), ctx)

    assert presentation == before
    assert [kwargs for _args, kwargs in presentation_emits] == [{'to': 'sid-1'}]
    assert saved == completed == []


def test_same_request_twice_is_applied_once():
    state, presentation = _playing()
    ctx, _emitted, presentation_emits, saved, _completed = _route_context(state)

    resolve_presentation_routes.handle_control(_request(), ctx)
    resolve_presentation_routes.handle_control(_request(), ctx)

    assert (presentation['current_step_index'], presentation['revision']) == (1, 3)
    assert saved == ['R1']
    assert [kwargs for _args, kwargs in presentation_emits] == [{}, {'to': 'sid-1'}]


def test_last_step_completion_runs_round_transition_once():
    state, presentation = _playing(1)
    ctx, _emitted, _presentation_emits, saved, completed = _route_context(state)

    resolve_presentation_routes.handle_control(_request(), ctx)
    resolve_presentation_routes.handle_control(_request(), ctx)

    assert presentation['status'] == 'completed'
    assert saved == ['R1']
    assert completed == [('R1', 'controller', 3)]


def test_claim_keeps_the_position_and_the_pause(clock):
    state, presentation = _playing()
    clock.ms += 900
    control_resolve_presentation(state, 'pause')
    clock.ms += 900
    claim_resolve_presentation(state, 'gm-user', 'Bob')
    assert (presentation['controller_username'], elapsed_ms(presentation)) == ('Bob', 900)
    assert presentation['paused_at']


def test_normal_room_player_cannot_claim_but_gm_can_take_over():
    state = _battle_state()
    start_resolve_presentation(state, 'controller', 'Alice')
    finalize_resolve_presentation(state)
    player_ctx, _emitted, _presentation_emits, player_saved, _completed = _route_context(
        state,
        user_id='other',
        present=False,
    )
    resolve_presentation_routes.handle_claim({'room_id': 'R1'}, player_ctx)
    assert ensure_resolve_presentation(state)['controller_user_id'] == 'controller'
    assert player_saved == []

    gm_ctx, _emitted, _presentation_emits, gm_saved, _completed = _route_context(
        state,
        user_id='gm-user',
        attribute='GM',
        present=True,
    )
    resolve_presentation_routes.handle_claim({'room_id': 'R1'}, gm_ctx)
    assert ensure_resolve_presentation(state)['controller_user_id'] == 'gm-user'
    assert gm_saved == ['R1']
