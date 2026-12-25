"""戦闘準備の開始・見せ方・準備完了・突入（計画73 73-3b）。敵の操作はGMだけ。"""

from flask import request

from events.battle.combat_session_routes import enter_combat
from events.socket_preset_deployment import (
    _apply, _emit_error, _encounter, _mutation_lock, _require_context as gm_context,
)
from extensions import socketio
from manager.battle.common_manager import _get_round_transition_lock
from manager.battle.preparation import REVEALS, set_ready, show
from manager.practice_rooms import is_practice
from manager.preset_deployment import PresetDeploymentError
from manager.room_access import is_sid_in_room
from manager.room_manager import (
    broadcast_log, broadcast_state_update, get_room_state, get_user_info_from_sid, save_specific_room_state,
)
from manager.units.runtime import deployment_store


def _open_to_prepare(context):
    state = context["state"]
    if is_practice(context["room"]) or state.get("play_mode") == "hollow":
        _emit_error("not_preparing", "この遊び方では、戦闘準備の画面を使えません。")
    elif state.get("combat_phase") != "ready":
        _emit_error("not_preparing", "戦闘の途中です。終結してから準備してください。")
    else:
        return True
    return False


def _publish(room):
    broadcast_state_update(room)
    save_specific_room_state(room)


@socketio.on("request_battle_prep")
def on_request_battle_prep(data):
    context = gm_context(data)
    if context is None:
        return
    room, state, reveal = context["room"], context["state"], data.get("reveal")
    with _get_round_transition_lock(room), _mutation_lock:
        if not _open_to_prepare(context):
            return
        try:
            encounter = _encounter(context, data.get("encounter_id"))
        except PresetDeploymentError as ex:
            _emit_error(ex.code, ex.message, refresh_required=ex.refresh_required)
            return
        starting = not state.get("battle_prep")
        show(state, encounter, deployment_store(domain="session"), reveal if reveal in REVEALS else "hidden")
        if starting:
            broadcast_log(room, "--- 戦闘準備 ---", "info")
        _publish(room)


@socketio.on("request_battle_prep_close")
def on_request_battle_prep_close(data):
    context = gm_context(data)
    if context is None:
        return
    with _get_round_transition_lock(context["room"]):
        if context["state"].get("battle_prep"):
            context["state"]["battle_prep"] = None
            _publish(context["room"])


@socketio.on("request_battle_prep_ready")
def on_request_battle_prep_ready(data):
    room = data.get("room") if isinstance(data, dict) else None
    if not room or not is_sid_in_room(request.sid, room):
        return
    user_id = get_user_info_from_sid(request.sid).get("user_id")
    with _get_round_transition_lock(room):
        state = get_room_state(room)
        if user_id and state.get("battle_prep") and set_ready(state, user_id, data.get("ready") is True):
            _publish(room)


@socketio.on("request_battle_prep_enter")
def on_request_battle_prep_enter(data):
    """遭遇の敵を登場させ、続けて戦闘に突入する。登場に失敗したら何も変えない。"""
    context = gm_context(data)
    if context is None:
        return
    room, state = context["room"], context["state"]
    with _get_round_transition_lock(room), _mutation_lock:
        if not _open_to_prepare(context) or not _apply(context, data):
            return
        state["mode"] = "battle"
        enter_combat(room, state, str(context["user_info"].get("username") or "GM"))
