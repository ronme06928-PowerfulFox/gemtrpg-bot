import time

from extensions import socketio as _default_socketio
from manager.battle.exchange_log import step_log
from manager.logs import setup_logger
from manager.room_manager import broadcast_log as _default_broadcast_log, get_room_state as _default_get_room_state

logger = setup_logger(__name__)
socketio = _default_socketio
get_room_state = _default_get_room_state
broadcast_log = _default_broadcast_log


def _apply_step_end_timing_from_trace(_room, _battle_state, _trace_entry):
    return 0


def _resolve_server_ts():
    return int(time.time())


def _safe_int(value, default=0):
    try:
        return int(value)
    except Exception:
        return default

def _log_battle_emit(event_name, room_id, battle_id, payload):
    payload = payload or {}
    def _len_or_na(key, default_container):
        if key not in payload:
            return "n/a"
        value = payload.get(key, default_container) or default_container
        try:
            return str(len(value))
        except Exception:
            return "n/a"

    timeline_len = _len_or_na('timeline', [])
    slots_len = _len_or_na('slots', {})
    intents_len = _len_or_na('intents', {})
    trace_len = _len_or_na('trace', [])
    phase = payload.get('phase') or payload.get('to') or payload.get('from')
    logger.info(
        "[EMIT] %s room=%s battle=%s phase=%s timeline=%s slots=%s intents=%s trace=%s",
        event_name, room_id, battle_id, phase, timeline_len, slots_len, intents_len, trace_len
    )


def _emit_battle_trace(room, battle_id, battle_state, trace_entry):
    log = step_log(trace_entry, get_room_state(room) or {})
    if log:
        message, detail = log
        broadcast_log(room, message, 'match', resolve_step_index=trace_entry['step_index'], resolve_trace_detail=detail)

    payload = {
        'room_id': room,
        'battle_id': battle_id,
        'round': battle_state.get('round', 0),
        'phase': battle_state.get('phase', 'resolve_mass'),
        'trace': [trace_entry],
    }
    _log_battle_emit('battle_resolve_trace_appended', room, battle_id, payload)
    socketio.emit('battle_resolve_trace_appended', payload, to=room)


def _append_trace(
    room,
    battle_id,
    battle_state,
    kind,
    attacker_slot,
    defender_slot=None,
    target_actor_id=None,
    notes=None,
    outcome='no_effect',
    cost=None,
    extra_fields=None
):
    from manager.battle.effect_presentation import end_step_effects
    trace = battle_state.get('resolve', {}).get('trace', [])
    step_index = len(trace)
    step_total = _safe_int(battle_state.get('resolve', {}).get('step_total'), 0)
    if step_total <= step_index:
        step_total = step_index + 1
        battle_state.setdefault('resolve', {})['step_total'] = step_total

    slots = battle_state.get('slots', {}) if isinstance(battle_state, dict) else {}
    attacker_slot_id = str(attacker_slot) if attacker_slot else None
    defender_slot_id = str(defender_slot) if defender_slot else None
    attacker_actor_id = (slots.get(attacker_slot_id, {}) or {}).get('actor_id') if attacker_slot_id else None
    defender_actor_id = (slots.get(defender_slot_id, {}) or {}).get('actor_id') if defender_slot_id else None
    if not defender_actor_id and target_actor_id:
        defender_actor_id = target_actor_id

    entry = {
        'step': step_index + 1,
        'step_index': step_index,
        'step_total': step_total,
        'timestamp': _resolve_server_ts(),
        'kind': kind,
        'phase': battle_state.get('phase', 'resolve_mass'),
        'attacker_slot_id': attacker_slot_id,
        'defender_slot_id': defender_slot_id,
        'attacker_actor_id': attacker_actor_id,
        'defender_actor_id': defender_actor_id,
        'attacker_slot': attacker_slot,
        'defender_slot': defender_slot,
        'target_actor_id': target_actor_id,
        'outcome': outcome,
        'cost': cost or {'mp': 0, 'hp': 0},
        'notes': notes
    }
    if extra_fields:
        entry.update(extra_fields)
    if kind != 'gem_blessing_prelude':
        actor_ids = [attacker_actor_id, defender_actor_id]
        chars = (get_room_state(room) or {}).get('characters', []) if any(actor_ids) else []
        exchange = entry.get('exchange') or {'opening': {'events': ()}, 'events': ()}
        shown = {*actor_ids, *(event.get('target') for event in (*exchange['opening']['events'], *exchange['events']))}
        posts = battle_state['resolve'].get('posts', {})
        entry['actor_visuals'] = {
            str(char['id']): {'id': char['id'], 'name': char.get('name'), 'type': char.get('type'),
                             'image': char.get('imageOriginal') or char.get('image'),
                             'post': posts.get(char['id'], char.get('post')), 'maxHp': char.get('maxHp')}
            for char in chars if char.get('id') and char['id'] in shown
        }
    # 送信後の処理（RESOLVE_STEP_ENDなど）は段の外。
    end_step_effects()
    from manager.battle.gem_blessing_presentation import take_resolve_gem_users
    gem_users = take_resolve_gem_users(battle_state, entry)
    if gem_users:
        entry['gem_blessing_users'] = gem_users
    trace.append(entry)
    battle_state['resolve']['trace'] = trace
    logger.info("[resolve_trace] kind=%s attacker_slot=%s", kind, attacker_slot)
    _emit_battle_trace(room, battle_id, battle_state, entry)
    try:
        _apply_step_end_timing_from_trace(room, battle_state, entry)
    except Exception as e:
        logger.warning(
            "[timing_effect] RESOLVE_STEP_END failed kind=%s attacker_slot=%s error=%s",
            kind,
            attacker_slot,
            e
        )
    return entry

