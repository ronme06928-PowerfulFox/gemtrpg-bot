"""3対3の戦闘を、戦闘突入から終結まで本物の通信で通す（計画74 PR74-10）。"""
import json
import random

import pytest

import extensions
from app import create_app
from events import socket_main
from events.battle import combat_session_routes, common_routes
from extensions import active_room_states, db, socketio, user_sids
from manager import room_manager
from manager.cache_paths import SKILLS_CACHE_FILE, load_json_cache
from manager.room_manager import flush_room_state_now, get_room_state
from manager.status import get_status_value
from models import User
from tests.battle_table import char

ROOM = "通し"
# 双撃・三連・防御・回避・広域・再使用・強硬を1戦に混ぜる
PARTY = {"剣士": ["Ps-04", "Pp-13", "D-01"], "槌使い": ["Pb-04", "Pb-05", "Pb-13"], "術師": ["Mp-09", "Ms-02", "D-00"]}
FOES = {"獣": ["E-28", "E-04", "D-03"], "鎧": ["E-23", "D-05", "E-28"], "影": ["E-30", "E-11", "D-06"]}
HANDLERS = {
    "connect": socket_main.handle_connect, "disconnect": socket_main.handle_disconnect,
    "join_room": socket_main.handle_join_room, "request_combat_enter": combat_session_routes.on_request_combat_enter,
    "request_combat_conclude": combat_session_routes.on_request_combat_conclude,
    "request_new_round": common_routes.on_request_new_round,
    "battle_intent_commit": common_routes.on_battle_intent_commit,
    "battle_resolve_confirm": common_routes.on_battle_resolve_confirm,
    "battle_resolve_flow_advance_request": common_routes.on_battle_resolve_flow_advance_request,
}


class Host:
    """入室して戦闘を進めるGM。`reconnect` は保存し、メモリを空にして入り直す。"""

    def __init__(self, app):
        self.app, self.http, self.seen = app, app.test_client(), []
        with self.http.session_transaction() as session:
            session.update(user_id="gm", username="gm", attribute="Player", auth_version=1)
        assert self.http.post("/create_room", json={"room_name": ROOM, "gm_pin": "1234"}).status_code == 201
        self.enter()

    def enter(self):
        self.socket = socketio.test_client(self.app, flask_test_client=self.http)
        self.send("join_room", room=ROOM, role="GM", gm_pin="1234")

    def reconnect(self):
        before = json.loads(json.dumps(self.state["battle_state"], ensure_ascii=False))
        self.socket.disconnect()
        assert flush_room_state_now(ROOM)
        active_room_states.pop(ROOM)
        db.session.expire_all()
        self.enter()
        assert self.battle["intents"] == before["intents"]
        assert self.battle["resolve"].get("trace") == before["resolve"].get("trace")

    @property
    def state(self):
        return get_room_state(ROOM)

    @property
    def battle(self):
        return self.state["battle_state"]

    def send(self, event, **data):
        self.socket.emit(event, data)
        packets = self.socket.get_received()
        errors = [packet for packet in packets if packet["name"] in ("battle_error", "join_room_error")]
        assert not errors, (event, data, errors)
        self.seen += packets

    def alive(self, team):
        return [row for row in self.state["characters"] if row["type"] == team and row["hp"] > 0]

    def declare(self, half=lambda: None):
        battle, turn = self.battle, self.state["round"] - 1
        waiting = [key for key in battle["timeline"] if key not in battle["intents"]
                   or not battle["intents"][key].get("committed")]
        for index, key in enumerate(waiting):
            if index == len(waiting) // 2:
                half()
            slot = self.battle["slots"][key]
            actor = next(row for row in self.state["characters"] if row["id"] == slot["actor_id"])
            skills = (PARTY | FOES)[actor["id"]]
            skill_id = skills[(turn + slot["index_in_actor"]) % len(skills)]
            rivals = [row_key for row_key, row in self.battle["slots"].items() if row["team"] != slot["team"]]
            wide = "広域" in " ".join(extensions.all_skill_data[skill_id]["tags"])
            target = {"type": "mass_individual", "slot_id": None} if wide else {
                "type": "single_slot", "slot_id": rivals[index % len(rivals)]}
            self.send("battle_intent_commit", room_id=ROOM, battle_id=self.battle["battle_id"], slot_id=key,
                      skill_id=skill_id, target=target)

    def resolve(self, half=lambda: None):
        self.send("battle_resolve_confirm", room_id=ROOM, battle_id=self.battle["battle_id"])
        trace, turn = self.battle["resolve"]["trace"], self.state["round"]
        assert trace and all(step["exchange"]["events"] for step in trace if "exchange" in step)
        half()
        while not self.state.get("is_round_ended"):
            show = self.battle["resolve"]["presentation"]
            self.send("battle_resolve_flow_advance_request", room_id=ROOM, battle_id=self.battle["battle_id"],
                      round=turn, expected_step_index=show["current_step_index"], expected_revision=show["revision"])
        return trace


@pytest.fixture
def host(tmp_path, monkeypatch, buff_catalog_data):
    rooms, sids = active_room_states.copy(), user_sids.copy()
    for key, row in load_json_cache(SKILLS_CACHE_FILE).items():
        monkeypatch.setitem(extensions.all_skill_data, key, row)
    app = create_app(config={"TESTING": True, "SQLALCHEMY_ENGINE_OPTIONS": {},
                             "SQLALCHEMY_DATABASE_URI": f"sqlite:///{(tmp_path / 'full.db').as_posix()}"},
                     run_startup=False)
    with app.app_context():
        db.create_all()
        db.session.add(User(id="gm", name="gm"))
        db.session.commit()
        # 保存は `reconnect` の中でだけ行う。保存先は、この検査のDBに合わせる。
        monkeypatch.setattr(room_manager, "_app_ref", app)
        monkeypatch.setattr(room_manager, "_schedule_flush", lambda: None)
        monkeypatch.setattr(room_manager, "_dirty_rooms", set())
        for event, handler in HANDLERS.items():
            socketio.on_event(event, handler)
        yield Host(app)
        db.session.remove()
        for live, before in ((active_room_states, rooms), (user_sids, sids)):
            live.clear()
            live.update(before)


def _fighter(name, team, skills, x):
    row = char(name, team, 60, params={"魔法補正": 3, "敏捷": 12, "行動回数": 1})
    row.update(maxHp=60, mp=60, maxMp=60, x=x, y=1,
               commands="\n".join(extensions.all_skill_data[key]["チャットパレット"] for key in skills))
    next(state for state in row["states"] if state["name"] == "FP")["value"] = 15
    return row


@pytest.mark.parametrize("seed", [1, 2, 4])
def test_three_on_three_from_start_to_end_with_reconnects(host, seed):
    random.seed(seed)
    host.state["characters"] = [
        _fighter(name, team, skills, x) for team, side in (("ally", PARTY), ("enemy", FOES))
        for x, (name, skills) in enumerate(side.items(), 1 if team == "ally" else 11)]
    host.send("request_combat_enter", room=ROOM)
    kinds, blows, turn = set(), 0, 0
    for turn in range(1, 21):
        host.send("request_new_round", room=ROOM)
        assert host.state["round"] == turn
        again = host.reconnect if turn == 2 else lambda: None
        host.declare(again)
        for step in host.resolve(again):
            kinds.add(step["kind"])
            blows = max(blows, sum(event["type"] == "blow" for event in step.get("exchange", {}).get("events", [])))
        assert not any(get_status_value(row, "バリア") for row in host.state["characters"])
        json.dumps(host.state, ensure_ascii=False)
        if not host.alive("ally") or not host.alive("enemy"):
            break
    assert turn > 2 and not (host.alive("ally") and host.alive("enemy"))
    assert {"clash", "one_sided", "mass_individual", "mass_summation"} <= kinds and blows >= 3
    session = host.state["combat_session"]
    outcome = "VICTORY" if host.alive("ally") else "DEFEAT"
    host.send("request_combat_conclude", room=ROOM, combat_session_id=session["id"], outcome=outcome)
    assert host.state["combat_phase"] == "ready"
    assert host.state["combat_history"][-1]["rounds_completed"] == turn
