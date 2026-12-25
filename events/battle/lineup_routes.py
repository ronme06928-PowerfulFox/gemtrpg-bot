"""戦闘準備の間の、立ち位置の入れ替え・整列・ボスの指定。"""

from flask import request
from flask_socketio import emit

from extensions import socketio
from manager.battle.common_manager import _get_round_transition_lock
from manager.battle.lineup import has_boss_frame, reset_order, set_boss, swap
from manager.practice_rooms import is_practice
from manager.room_access import is_sid_in_room
from manager.room_manager import (
    broadcast_state_update, get_room_state, get_user_info_from_sid,
    is_authorized_for_character, save_specific_room_state,
)


def _find(state, char_id):
    return next((c for c in state["characters"] if char_id and c.get("id") == char_id), None)


def _change(data, operate):
    """在室と戦闘準備中かを確かめて1つ操作し、結果を全員へ、断った理由を本人へ送る。"""
    data = data if isinstance(data, dict) else {}
    room = data.get("room")
    if not room or not is_sid_in_room(request.sid, room):
        return
    state = get_room_state(room)
    user = get_user_info_from_sid(request.sid)
    with _get_round_transition_lock(room):
        if state.get("play_mode") == "hollow" or is_practice(room):
            message, done = "この遊び方では立ち位置を変えられません。", False
        elif state.get("combat_phase") != "ready":
            message, done = "立ち位置を変えられるのは、戦闘準備の間だけです。", False
        else:
            message, done = operate(data, room, state, user)
        if not done:
            emit("character_operation_denied", {"message": message}, to=request.sid)
            return
        socketio.emit("posts_changed", {"room": room, "message": message}, to=room)
        broadcast_state_update(room)
        save_specific_room_state(room)


def _is_gm(user):
    return user.get("attribute") == "GM"


def _swap(data, room, state, user):
    pair = [_find(state, data.get(key)) for key in ("character_id", "other_id")]
    if None in pair:
        return "入れ替える相手が見つかりません。", False
    if not any(is_authorized_for_character(room, char["id"], user.get("username", "System"),
                                           user.get("attribute", "Player"), user_id=user.get("user_id") or "")
               for char in pair):
        return "自分の駒だけを入れ替えられます。", False
    if not _is_gm(user) and has_boss_frame(state) and state["boss_id"] in [char["id"] for char in pair]:
        return "ボスの立ち位置を変えられるのはGMだけです。", False
    if not swap(state, *pair):
        return "同じ陣営で、盤面にいる相手を選んでください。", False
    return f'{pair[0].get("name", "")} ⇄ {pair[1].get("name", "")}', True


def _reset(data, room, state, user):
    if not _is_gm(user):
        return "整列できるのはGMだけです。", False
    reset_order(state)
    return "加わった順に整列しました。", True


def _boss(data, room, state, user):
    if not _is_gm(user):
        return "ボスを指定できるのはGMだけです。", False
    char_id = data.get("character_id")
    char = _find(state, char_id)
    if (char_id and char is None) or not set_boss(state, char):
        return "盤面にいる敵を選んでください。", False
    return f'{char.get("name", "")} をボスに指定しました。' if char else "ボスの指定を外しました。", True


@socketio.on("request_swap_posts")
def on_request_swap_posts(data):
    _change(data, _swap)


@socketio.on("request_reset_posts")
def on_request_reset_posts(data):
    _change(data, _reset)


@socketio.on("request_set_boss")
def on_request_set_boss(data):
    _change(data, _boss)
