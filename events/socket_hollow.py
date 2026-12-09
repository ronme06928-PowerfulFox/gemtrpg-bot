"""Socket operations for the Hollow party and host."""

from flask import request, session

from extensions import socketio, user_sids
from manager.battle.common_manager import _get_round_transition_lock
from manager.hollow.host import transfer_host
from manager.hollow.party import add_owned_party, change_party
from manager.hollow.pins import set_pin
from manager.hollow.run import (
    choose_map, choose_reward, fuse_relics, preview_fusion, resolve_event, retreat, select_node,
    shop_action, start_run, swap_party,
)
from manager.room_manager import broadcast_state_update


def _perform(operation, *args, publish=True, **kwargs):
    info = user_sids.get(request.sid, {})
    room = info.get("room")
    user_id = session.get("user_id")
    if not room or not user_id or info.get("user_id") != user_id:
        return {"ok": False, "error": "部屋に入室してください"}
    try:
        result = operation(room, user_id, *args, **kwargs)
    except (ValueError, PermissionError) as exc:
        return {"ok": False, "error": str(exc)}
    if publish:
        broadcast_state_update(room)
    return {"ok": True, **(result or {})}


@socketio.on("hollow_party_change")
def handle_party_change(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(_change_party, payload.get("action"), payload.get("char_id"), payload.get("index"))


def _change_party(room, user_id, action, char_id, index):
    with _get_round_transition_lock(room):
        change_party(room, user_id, action, char_id, index)


@socketio.on("hollow_party_add_owned")
def handle_party_add_owned(data):
    payload = data if isinstance(data, dict) else {}
    username = user_sids.get(request.sid, {}).get("username")
    return _perform(add_owned_party, payload.get("owned_ids"), username=username)


@socketio.on("hollow_transfer_host")
def handle_transfer_host(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(transfer_host, payload.get("user_id"))


@socketio.on("hollow_run_start")
def handle_run_start(_data=None):
    return _perform(start_run)


@socketio.on("hollow_choose_map")
def handle_choose_map(data):
    payload = data if isinstance(data, dict) else {}
    username = user_sids.get(request.sid, {}).get("username")
    return _perform(choose_map, payload.get("map_id"), payload.get("tier"), username=username)


@socketio.on("hollow_select_node")
def handle_select_node(data):
    payload = data if isinstance(data, dict) else {}
    username = user_sids.get(request.sid, {}).get("username")
    return _perform(select_node, payload.get("node_id"), payload.get("tier"), username=username)


@socketio.on("hollow_swap_party")
def handle_swap_party(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(swap_party, payload.get("active_id"), payload.get("reserve_id"))


@socketio.on("hollow_retreat")
def handle_retreat(_data=None):
    return _perform(retreat)


@socketio.on("hollow_choose_reward")
def handle_choose_reward(data):
    payload = data if isinstance(data, dict) else {}
    if "relic_id" not in payload:
        return {"ok": False, "error": "候補か見送りを指定してください"}
    return _perform(choose_reward, payload.get("floor"), payload["relic_id"])


@socketio.on("hollow_preview_fusion")
def handle_preview_fusion(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(preview_fusion, payload.get("floor"), payload.get("materials"), publish=False)


@socketio.on("hollow_fuse_relics")
def handle_fuse_relics(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(fuse_relics, payload.get("floor"), payload.get("materials"), payload.get("wish"))


@socketio.on("hollow_resolve_miasma")
def handle_resolve_miasma(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(resolve_event, "miasma", payload.get("floor"), payload.get("choice_index"), payload.get("char_id"))


@socketio.on("hollow_resolve_chest")
def handle_resolve_chest(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(resolve_event, "chest", payload.get("floor"), payload.get("take"), payload.get("char_id"))


@socketio.on("hollow_shop")
def handle_shop(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(shop_action, payload.get("floor"), payload.get("action"),
                    relic_id=payload.get("relic_id"), rerolls=payload.get("rerolls"))


@socketio.on("hollow_pin")
def handle_pin(data):
    payload = data if isinstance(data, dict) else {}
    return _perform(set_pin, payload.get("scene"), payload.get("option"))
