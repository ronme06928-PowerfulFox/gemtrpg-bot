from functools import wraps

from flask import request
from flask_socketio import emit
from extensions import socketio
from manager.room_manager import (
    get_room_state, save_specific_room_state, broadcast_state_update,
    broadcast_log, emit_by_role, flush_room_state_now, get_user_info_from_sid, is_authorized_for_character,
)
from manager.battle.common_manager import _get_round_transition_lock
from manager.room_access import is_sid_in_room, sid_has_room_role, GM_ROLES
import logging
from manager import exploration_check as checks

logger = logging.getLogger(__name__)


def _in_turn(handler):
    """同じルームの判定に関わる操作を、配り終えるまで1つずつ行う（E02「探索の判定」）。"""
    @wraps(handler)
    def run(data):
        with _get_round_transition_lock(data.get('room')):
            return handler(data)
    return run


@socketio.on('request_change_mode')
@_in_turn
def handle_change_mode(data):
    room_name = data.get('room')
    new_mode = data.get('mode')  # 'battle' or 'exploration'

    if not room_name or not new_mode:
        return
    if not sid_has_room_role(request.sid, room_name, GM_ROLES):
        emit('error', {'message': 'GM only'}, to=request.sid)
        return

    state = get_room_state(room_name)
    if not state:
        return

    # モード更新
    print(f"[Exploration] Changing mode to {new_mode} for room {room_name}")
    state['mode'] = new_mode

    cancelled = new_mode != 'exploration' and state.pop(checks.FIELD, None)

    # 状態保存と通知
    save_specific_room_state(room_name)
    broadcast_state_update(room_name)
    if cancelled:
        broadcast_log(room_name, "判定依頼を取り消しました。", 'system')

    mode_label = "探索パート" if new_mode == 'exploration' else "戦闘パート"
    broadcast_log(room_name, f"シーンを【{mode_label}】に切り替えました。", 'system')
    flush_room_state_now(room_name)


@socketio.on('request_update_exploration_bg')
def handle_update_exploration_bg(data):
    room_name = data.get('room')
    image_url = data.get('image_url')

    if not room_name:
        return
    if not sid_has_room_role(request.sid, room_name, GM_ROLES):
        emit('error', {'message': 'GM only'}, to=request.sid)
        return

    state = get_room_state(room_name)
    if not state: return

    if 'exploration' not in state:
        state['exploration'] = {'tachie_locations': {}}

    state['exploration']['backgroundImage'] = image_url

    save_specific_room_state(room_name)
    broadcast_state_update(room_name)
    broadcast_log(room_name, "探索背景を変更しました。", 'system')


@socketio.on('request_place_tachies')
def handle_place_tachies(data):
    """まだ位置のない人物にだけ、初期位置を付ける（E02「探索の立ち絵の位置」）。"""
    room_name = data.get('room')
    if not room_name:
        return
    if not is_sid_in_room(request.sid, room_name):
        emit('error', {'message': 'Not in this room'}, to=request.sid)
        return
    placed = get_room_state(room_name)['exploration'].setdefault('tachie_locations', {})
    missing = {char_id: loc for char_id, loc in data['locations'].items() if char_id not in placed}
    # 送り直しと、GMと持ち主の重なりでは配信しない。配信すると、受けた画面がまた送り直して増え続ける。
    if not missing:
        return
    placed.update(missing)
    save_specific_room_state(room_name)
    broadcast_state_update(room_name)


@socketio.on('request_update_tachie_location')
def handle_update_tachie_location(data):
    room_name = data.get('room')
    char_id = data.get('char_id')
    x = data.get('x')
    y = data.get('y')
    scale = data.get('scale', 1.0)
    ts = data.get('ts')

    if not room_name:
        return
    if not is_sid_in_room(request.sid, room_name):
        emit('error', {'message': 'Not in this room'}, to=request.sid)
        return

    state = get_room_state(room_name)
    if not state: return

    if 'exploration' not in state:
        state['exploration'] = {'backgroundImage': None, 'tachie_locations': {}}

    # 位置情報を更新
    # 削除フラグがあれば削除
    if data.get('remove'):
        if char_id in state['exploration']['tachie_locations']:
            del state['exploration']['tachie_locations'][char_id]
    else:
        # ★ Server-Side Sync Check
        current_loc = state['exploration']['tachie_locations'].get(char_id, {})
        current_ts = current_loc.get('last_move_ts', 0)

        if ts is not None and current_ts is not None:
            if ts < current_ts:
                print(f"[Sync] Ignored old exploration move: Req({ts}) < Cur({current_ts})")
                return

        state['exploration']['tachie_locations'][char_id] = {
            'x': x,
            'y': y,
            'scale': scale,
            'last_move_ts': ts
        }

    save_specific_room_state(room_name)
    broadcast_state_update(room_name)


def _deny(message):
    emit('character_operation_denied', {'message': message}, to=request.sid)


def _can_roll(room_name, char):
    """持ち主かGMだけが振れる。持ち主は、名前ではなくIDで見分ける。"""
    user = get_user_info_from_sid(request.sid)
    if user.get('attribute') != 'GM' and char.get('owner_id'):
        return char['owner_id'] == user.get('user_id')
    return is_authorized_for_character(
        room_name, char['id'], user.get('username'), user.get('attribute'), user_id=user.get('user_id') or '')


def _roll(room_name, check, char):
    """1人分を振り、舞台の再生とログを届ける。"""
    message, fields = checks.roll_for(check, char)
    emit_by_role(room_name, 'exploration_check_rolled',
                 {'check': checks.public_check(check), 'char_id': char['id']},
                 {'check': check, 'char_id': char['id']})
    broadcast_log(room_name, message, 'dice_roll', **fields)


@socketio.on('request_exploration_check')
@_in_turn
def handle_exploration_check(data):
    room_name = data.get('room')
    if not room_name:
        return
    if not sid_has_room_role(request.sid, room_name, GM_ROLES):
        emit('error', {'message': 'GM only'}, to=request.sid)
        return
    state = get_room_state(room_name)
    before = state.get(checks.FIELD)
    if before and not checks.is_finished(state, before):
        return _deny('前の判定依頼が残っています。')
    try:
        check = checks.new_check(state, data)
    except ValueError as error:
        return _deny(str(error))
    state[checks.FIELD] = check
    message, fields = checks.request_log(state, check)
    broadcast_log(room_name, message, 'system', **fields)
    broadcast_state_update(room_name)


@socketio.on('request_exploration_check_roll')
@_in_turn
def handle_exploration_check_roll(data):
    room_name, char_id = data.get('room'), data.get('char_id')
    if not room_name:
        return
    if not is_sid_in_room(request.sid, room_name):
        emit('error', {'message': 'Not in this room'}, to=request.sid)
        return
    state = get_room_state(room_name)
    check = state.get(checks.FIELD)
    # 二度押しと、行き違いで届いた返事は無視する。
    if (not check or check['id'] != data.get('check_id')
            or char_id not in check['char_ids'] or char_id in check['results']):
        return
    char = checks.find_character(state, char_id)
    if char is None:
        return
    if not _can_roll(room_name, char):
        return _deny('このキャラクターを操作する権限がありません。')
    _roll(room_name, check, char)
    if checks.is_finished(state, check):
        del state[checks.FIELD]
    save_specific_room_state(room_name)
    broadcast_state_update(room_name)


@socketio.on('request_exploration_check_cancel')
@_in_turn
def handle_exploration_check_cancel(data):
    room_name = data.get('room')
    if not room_name:
        return
    if not sid_has_room_role(request.sid, room_name, GM_ROLES):
        emit('error', {'message': 'GM only'}, to=request.sid)
        return
    state = get_room_state(room_name)
    if (state.get(checks.FIELD) or {}).get('id') != data.get('check_id'):
        return
    del state[checks.FIELD]
    broadcast_log(room_name, "判定依頼を取り消しました。", 'system')
    broadcast_state_update(room_name)


@socketio.on('request_exploration_roll')
def handle_exploration_roll(data):
    """依頼なしの判定。その場で振り、ルームの状態には残さない。"""
    room_name = data.get('room')
    if not room_name:
        return
    if not is_sid_in_room(request.sid, room_name):
        emit('error', {'message': 'Not in this room'}, to=request.sid)
        return
    state = get_room_state(room_name)
    try:
        check = checks.new_check(state, data | {'char_ids': [data.get('char_id')], 'hidden': False})
    except ValueError as error:
        return _deny(str(error))
    char = checks.find_character(state, data.get('char_id'))
    if not _can_roll(room_name, char):
        return _deny('このキャラクターを操作する権限がありません。')
    _roll(room_name, check, char)
