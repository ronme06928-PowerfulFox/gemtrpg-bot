import time


VALID_STATUSES = {'idle', 'playing', 'completed'}
# 舞台に出さない段。不発はチャットの記録だけにする。
UNSTAGED_KINDS = {
    'redirect',
    'redirect_cancelled_by_no_redirect',
    'fizzle',
}
REWIND_MS = 1250  # これより進んでいたら、「前へ」は今の段の頭へ戻す


def _safe_int(value, fallback=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return fallback


def _now_ms():
    return int(time.time() * 1000)


def _presentation_step_indexes(battle_state):
    trace = (battle_state.get('resolve') or {}).get('trace', []) if isinstance(battle_state, dict) else []
    if not isinstance(trace, list):
        return []
    indexes = []
    for fallback_index, entry in enumerate(trace):
        if not isinstance(entry, dict):
            continue
        if entry.get('kind') in UNSTAGED_KINDS:
            continue
        indexes.append(max(0, _safe_int(entry.get('step_index'), fallback_index)))
    return indexes


def _coerce_current_step_index(current, step_indexes):
    if not step_indexes:
        return 0
    current_value = max(0, _safe_int(current, step_indexes[0]))
    if current_value in step_indexes:
        return current_value
    return next((index for index in step_indexes if index >= current_value), step_indexes[-1])


def ensure_resolve_presentation(battle_state):
    if not isinstance(battle_state, dict):
        return None
    resolve_ctx = battle_state.setdefault('resolve', {})
    trace = resolve_ctx.get('trace')
    if not isinstance(trace, list):
        trace = []
        resolve_ctx['trace'] = trace

    round_value = _safe_int(battle_state.get('round'), 0)
    step_indexes = _presentation_step_indexes(battle_state)
    raw = resolve_ctx.get('presentation')
    if not isinstance(raw, dict) or _safe_int(raw.get('round'), round_value) != round_value:
        phase = str(battle_state.get('phase') or 'select')
        status = 'completed' if phase == 'round_end' else 'idle'
        raw = {
            'round': round_value,
            'status': status,
            'current_step_index': step_indexes[-1] if step_indexes else 0,
            'step_total': len(step_indexes),
            'revision': 0,
            'controller_user_id': None,
            'controller_username': None,
            'step_started_at': None,
            'paused_at': None,
            'skipped': False,
        }
        resolve_ctx['presentation'] = raw

    status = str(raw.get('status') or 'idle')
    raw['round'] = round_value
    raw['status'] = status if status in VALID_STATUSES else 'idle'
    raw['current_step_index'] = _coerce_current_step_index(raw.get('current_step_index'), step_indexes)
    raw['step_total'] = len(step_indexes)
    raw['revision'] = max(0, _safe_int(raw.get('revision'), 0))
    raw['controller_user_id'] = str(raw.get('controller_user_id') or '').strip() or None
    raw['controller_username'] = str(raw.get('controller_username') or '').strip() or None
    raw['step_started_at'] = _safe_int(raw.get('step_started_at'), 0) or None
    raw['paused_at'] = _safe_int(raw.get('paused_at'), 0) or None
    raw['skipped'] = bool(raw.get('skipped'))
    return raw


def elapsed_ms(presentation):
    """今の段が始まってからの長さ。解決の計算が終わるまでは None。"""
    started_at = presentation.get('step_started_at')
    if not started_at:
        return None
    return max(0, (presentation.get('paused_at') or _now_ms()) - started_at)


def start_resolve_presentation(battle_state, controller_user_id=None, controller_username=None):
    presentation = ensure_resolve_presentation(battle_state)
    if presentation is None:
        return None
    presentation.update({
        'round': _safe_int(battle_state.get('round'), 0),
        'status': 'playing',
        'current_step_index': 0,
        'step_total': 0,
        'revision': presentation.get('revision', 0) + 1,
        'controller_user_id': str(controller_user_id or '').strip() or None,
        'controller_username': str(controller_username or '').strip() or None,
        'step_started_at': None,
        'paused_at': None,
        'skipped': False,
    })
    return presentation


def reset_resolve_presentation(battle_state):
    if not isinstance(battle_state, dict):
        return None
    resolve_ctx = battle_state.setdefault('resolve', {})
    previous = resolve_ctx.get('presentation')
    previous_revision = _safe_int((previous or {}).get('revision'), 0) if isinstance(previous, dict) else 0
    presentation = {
        'round': _safe_int(battle_state.get('round'), 0),
        'status': 'idle',
        'current_step_index': 0,
        'step_total': 0,
        'revision': previous_revision + 1,
        'controller_user_id': None,
        'controller_username': None,
        'step_started_at': None,
        'paused_at': None,
        'skipped': False,
    }
    resolve_ctx['presentation'] = presentation
    return presentation


def finalize_resolve_presentation(battle_state):
    presentation = ensure_resolve_presentation(battle_state)
    if presentation is None:
        return None
    step_indexes = _presentation_step_indexes(battle_state)
    presentation['step_total'] = len(step_indexes)
    if not step_indexes:
        presentation['status'] = 'completed'
        presentation['current_step_index'] = 0
    else:
        presentation['status'] = 'playing'
        presentation['current_step_index'] = _coerce_current_step_index(
            presentation.get('current_step_index'),
            step_indexes,
        )
        presentation['step_started_at'] = _now_ms()
    presentation['revision'] += 1
    return presentation


def claim_resolve_presentation(battle_state, user_id, username):
    presentation = ensure_resolve_presentation(battle_state)
    if presentation is None:
        return None
    presentation['controller_user_id'] = str(user_id or '').strip() or None
    presentation['controller_username'] = str(username or '').strip() or None
    presentation['revision'] = presentation.get('revision', 0) + 1
    return presentation


def control_resolve_presentation(battle_state, action):
    """進行役の操作を1つ反映し、(presentation, 変わったか) を返す。"""
    presentation = ensure_resolve_presentation(battle_state)
    if presentation is None or presentation['status'] != 'playing' or not presentation['step_started_at']:
        return presentation, False
    now = _now_ms()
    steps = _presentation_step_indexes(battle_state)
    position = steps.index(presentation['current_step_index'])
    paused = presentation['paused_at']

    if action == 'pause' and not paused:
        presentation['paused_at'] = now
    elif action == 'resume' and paused:
        presentation['step_started_at'] += now - paused
        presentation['paused_at'] = None
    elif action in ('prev', 'next', 'skip'):
        done = position == len(steps) - 1 if action == 'next' else presentation['skipped']
        if action != 'prev' and done:
            presentation.update({'status': 'completed', 'paused_at': None})
        else:
            if action == 'next':
                position += 1
            elif action == 'skip':
                position = len(steps) - 1
            elif not presentation['skipped'] and elapsed_ms(presentation) <= REWIND_MS:
                position = max(0, position - 1)
            presentation.update({
                'current_step_index': steps[position],
                'step_started_at': now,
                'paused_at': now if paused and action != 'skip' else None,
                'skipped': action == 'skip',
            })
    else:
        return presentation, False
    presentation['revision'] += 1
    return presentation, True
