"""GMとプレイヤーの戦闘準備（計画73 73-3b）。遭遇の並びの上書き、見せてよい写し、準備完了、突入。"""

import copy
import json
from contextlib import nullcontext
from types import SimpleNamespace

import pytest

from events import socket_preset_deployment as deployment_socket
from events.battle import prep_routes as routes
from manager.battle import preparation
from manager.preset_deployment import PresetDeploymentError, apply_deployment, enemy_lineup, normalize_deployment_request
from manager.room_manager import build_participant_state
from tests.test_preset_deployment import _character, _context, _normal_state, _store


def profile(name):
    return {"enabled": True, "slot_generation_mode": "step_actions", "initial_loop_id": name,
            "loops": {name: {"repeat": True, "steps": [{"actions": ["E-00"]}], "transitions": []}}}


@pytest.fixture
def store():
    store = _store()
    store["character_presets"]["c_enemy"].update(
        image="wolf.png", hp=40, patterns=[{"id": "calm", "name": "静か", "profile": profile("静か")},
                                           {"id": "rage", "name": "激昂", "profile": profile("激昂")}],
        default_pattern_id="calm")
    store["character_presets"]["c_king"] = {**_character("c_king", "獣王"), "image": "king.png", "hp": 220}
    return store


def loops(char):
    return list(char["flags"]["behavior_profile"]["loops"])


def lineup(*rows):
    return [{"unit_id": unit, "pattern_id": pattern, "profile": chart} for unit, pattern, chart in rows]


def test_lineup_follows_the_formation_until_it_is_overridden(store):
    plain = normalize_deployment_request({"stage": {"id": "st_1"}, "characters": [{"id": "c_king", "side": "enemy", "count": 1}]})
    assert plain["enemy_lineup"] is None and plain["enemy_boss"] is False
    assert [row["unit_id"] for row in enemy_lineup(plain, store)] == ["c_enemy", "c_enemy", "c_king"]
    store["enemy_formations"]["ef_1"]["members"][0]["count"] = 1
    assert [row["unit_id"] for row in enemy_lineup(plain, store)] == ["c_enemy", "c_king"]
    fixed = {**plain, "enemy_lineup": lineup(("c_king", None, None))}
    assert enemy_lineup(fixed, store) == fixed["enemy_lineup"]
    # 敵編成を適用しないステージの敵は数えない。
    off = normalize_deployment_request({"stage": {"id": "st_1", "apply": {"enemy_formation": False}}})
    assert enemy_lineup(off, store) == []


def test_overridden_lineup_arrives_in_order_with_its_charts_and_boss(store):
    before, state = copy.deepcopy(store), _normal_state() | {"combat_phase": "ready"}
    request = {"stage": {"id": "st_1"}, "enemy_boss": True, "enemy_lineup": lineup(
        ("c_king", None, None), ("c_enemy", "rage", None), ("c_enemy", None, profile("個別")))}
    summary, _ = apply_deployment(state, request, store, **_context())
    foes = sorted((c for c in state["characters"] if c["type"] == "enemy"), key=lambda c: c["post"])
    assert [c["baseName"] for c in foes] == ["獣王", "敵素材", "敵素材"]
    assert loops(foes[1]) == ["激昂"] and loops(foes[2]) == ["個別"]
    assert state["boss_id"] == foes[0]["id"]
    assert summary["added"]["enemy"] == 3 and summary["removed"]["enemy"] == 1
    assert state["battle_mode"] == "pve"
    assert store == before


def test_boss_follows_the_formation_and_never_moves_a_battle_in_progress(store):
    state = _normal_state() | {"combat_phase": "ready"}
    request = {"formations": {"enemy": {"id": "ef_1", "mode": "replace"}}, "enemy_boss": True}
    apply_deployment(state, request, store, **_context())
    boss = next(c for c in state["characters"] if c["id"] == state["boss_id"])
    assert boss["post"] == 0 and boss["type"] == "enemy"
    battle = _normal_state() | {"combat_phase": "active", "combat_session": {"id": "s"}, "boss_id": None}
    apply_deployment(battle, {**request, "enemy_mode": "append", "formations": {"enemy": {"id": "ef_1", "mode": "append"}}},
                     store, **_context())
    assert battle["boss_id"] is None


@pytest.mark.parametrize("row", [("missing", None, None), ("c_enemy", "missing", None)])
def test_broken_lineup_is_refused_without_touching_the_room(store, row):
    state = _normal_state()
    before = copy.deepcopy(state)
    with pytest.raises(PresetDeploymentError):
        apply_deployment(state, {"enemy_lineup": lineup(row)}, store, **_context())
    assert state == before


def test_players_get_only_what_the_gm_shows(store):
    entry = {"id": "e1", "name": "秘密の王", "memo": "弱点は火", "deployment": normalize_deployment_request(
        {"stage": {"id": "st_1"}, "enemy_boss": True, "enemy_lineup": lineup(("c_king", None, None), ("c_enemy", None, None))})}
    state = _normal_state() | {"encounter_queue": [entry]}

    def seen(reveal):
        preparation.show(state, entry, store, reveal)
        return build_participant_state(state)["battle_prep"]

    hidden = seen("hidden")
    assert hidden == {"encounter_id": "e1", "reveal": "hidden", "ready": [], "foes": [], "boss": False,
                      "place": "", "background": "https://example.invalid/stage.png"}
    shade = seen("shade")
    assert shade["foes"] == [{"image": "king.png"}, {"image": "wolf.png"}] and shade["boss"] is True
    assert "獣王" not in json.dumps(shade, ensure_ascii=False) and shade["place"] == ""
    shown = seen("open")
    assert [foe["name"] for foe in shown["foes"]] == ["獣王", "敵素材"]
    assert shown["foes"][0]["hp"] == 220 and shown["place"] == "試験ステージ"
    assert "弱点" not in json.dumps(shown, ensure_ascii=False)


@pytest.fixture
def room(monkeypatch, store):
    state = _normal_state() | {"combat_phase": "ready", "battle_prep": None, "mode": "exploration", "encounter_queue": [
        {"id": "e1", "name": "獣王", "memo": "", "done": False, "deployment": normalize_deployment_request(
            {"formations": {"enemy": {"id": "ef_1", "mode": "replace"}}, "enemy_boss": True})}]}
    sent, who = [], {"user_id": "gm", "username": "GM太郎", "room_role": "gm"}
    flags = {"practice": False, "in": True}
    context = lambda data: None if who["room_role"] != "gm" else {
        "room": "r", "state": state, "user_id": who["user_id"], "user_info": dict(who), "room_role": "gm", "is_author": False}
    monkeypatch.setattr(routes, "request", SimpleNamespace(sid="s"))
    monkeypatch.setattr(deployment_socket, "request", SimpleNamespace(sid="s"))
    monkeypatch.setattr(routes, "gm_context", context)
    monkeypatch.setattr(routes, "is_practice", lambda _room: flags["practice"])
    monkeypatch.setattr(routes, "is_sid_in_room", lambda _sid, _room: flags["in"])
    monkeypatch.setattr(routes, "get_user_info_from_sid", lambda _sid: dict(who))
    monkeypatch.setattr(routes, "get_room_state", lambda _room: state)
    monkeypatch.setattr(routes, "_get_round_transition_lock", lambda _room: nullcontext())
    for module in (routes, deployment_socket):
        monkeypatch.setattr(module, "deployment_store", lambda *, domain: store if domain == "session" else {})
        monkeypatch.setattr(module, "broadcast_state_update", lambda _room: sent.append("broadcast"))
        monkeypatch.setattr(module, "save_specific_room_state", lambda _room: sent.append("save"))
        monkeypatch.setattr(module, "broadcast_log", lambda _room, text, *_: sent.append(text))
        monkeypatch.setattr(module.socketio, "emit", lambda name, body, **_: sent.append((name, body)))
    monkeypatch.setattr(routes, "enter_combat", lambda _room, current, name: (
        sent.append(("enter", len(current["characters"]))), current.update(combat_phase="active")))
    deployment_socket._applied_operations.pop("r", None)
    return SimpleNamespace(state=state, sent=sent, who=who, flags=flags)


def begin(reveal="hidden", encounter="e1"):
    routes.on_request_battle_prep({"room": "r", "encounter_id": encounter, "reveal": reveal})


def ready(value=True):
    routes.on_request_battle_prep_ready({"room": "r", "ready": value})


def errors(room):
    return [row[1]["message"] for row in room.sent if isinstance(row, tuple) and row[0] == "preset_deployment_error"]


def test_everyone_marks_only_themselves_ready_and_changing_the_view_keeps_the_marks(room):
    begin()
    assert room.state["battle_prep"]["ready"] == []
    room.who.update(user_id="u1", username="PL", room_role="player")
    ready()
    ready()
    room.who["user_id"] = "u2"
    ready()
    assert room.state["battle_prep"]["ready"] == ["u1", "u2"]
    ready(False)
    assert room.state["battle_prep"]["ready"] == ["u1"]
    begin("open")
    assert room.state["battle_prep"]["reveal"] == "hidden", "プレイヤーは見せ方を変えられない"
    room.who.update(user_id="gm", room_role="gm")
    begin("shade")
    assert room.state["battle_prep"]["ready"] == ["u1"] and room.state["battle_prep"]["reveal"] == "shade"
    routes.on_request_battle_prep_close({"room": "r"})
    assert room.state["battle_prep"] is None
    room.flags["in"] = False
    begin()
    ready()
    assert room.state["battle_prep"]["ready"] == [], "入室していない人"


@pytest.mark.parametrize("change", [{"combat_phase": "active"}, {"play_mode": "hollow"}, "practice"])
def test_preparation_is_only_for_a_normal_room_before_a_battle(room, change):
    if change == "practice":
        room.flags["practice"] = True
    else:
        room.state.update(change)
    begin()
    routes.on_request_battle_prep_enter({"room": "r", "encounter_id": "e1", "operation_id": "o"})
    assert room.state["battle_prep"] is None
    assert len(errors(room)) == 2 and len(room.state["characters"]) == 2


def test_enter_brings_the_enemies_and_starts_the_battle_once(room):
    begin()
    message = {"room": "r", "encounter_id": "e1", "operation_id": "o"}
    routes.on_request_battle_prep_enter(message)
    assert ("enter", 3) in room.sent
    assert room.state["mode"] == "battle" and room.state["encounter_queue"][0]["done"]
    routes.on_request_battle_prep_enter(message)
    assert len([row for row in room.sent if row[0] == "enter"]) == 1


def test_failed_entry_changes_nothing(room, store):
    begin()
    del store["character_presets"]["c_enemy"]
    before = copy.deepcopy(room.state)
    routes.on_request_battle_prep_enter({"room": "r", "encounter_id": "e1", "operation_id": "o"})
    assert room.state == before and errors(room)
    assert not any(row[0] == "enter" for row in room.sent)


def test_editing_or_deleting_the_encounter_updates_the_open_preparation(room, monkeypatch):
    monkeypatch.setattr(deployment_socket, "_require_context", lambda _data: routes.gm_context(_data))
    begin("open")
    entry = room.state["encounter_queue"][0]
    base = lineup(("c_enemy", None, None), ("c_enemy", None, None))
    save = lambda rows: deployment_socket.handle_encounter_save({"room": "r", "encounter_id": "e1", "name": "獣王", "memo": "",
        "deployment": {**entry["deployment"], "enemy_lineup": rows}})
    save(base[:1])
    assert len(room.state["battle_prep"]["foes"]) == 1 and "broadcast" in room.sent
    queue = next(body for name, body in reversed([r for r in room.sent if isinstance(r, tuple)]) if name == "encounter_queue")
    assert queue["entries"][0]["enemies"] == base[:1]
    save(base)
    assert room.state["encounter_queue"][0]["deployment"]["enemy_lineup"] is None, "編成と同じなら上書きを持たない"
    deployment_socket.handle_encounter_delete({"room": "r", "encounter_id": "e1"})
    assert room.state["battle_prep"] is None
