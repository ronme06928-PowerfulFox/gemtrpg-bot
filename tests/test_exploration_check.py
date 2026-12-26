"""探索の判定依頼を、GM・本人・別の参加者の3つの接続で通す（計画75 A1、E02「探索の判定」）。"""
import json
import os
import re
from threading import Thread

os.environ["GEMTRPG_SKIP_IMPORT_STARTUP"] = "1"

import pytest

from app import create_app
from events import socket_exploration, socket_main
from extensions import active_room_states, db, socketio, user_sids
from manager import room_manager
from manager.room_manager import get_room_state
from models import Room, RoomMember, User

ROOM = "判定の部屋"
ROLES = {"gm": "owner", "mirei": "player", "kai": "player"}
HANDLERS = {
    "connect": socket_main.handle_connect, "disconnect": socket_main.handle_disconnect,
    "join_room": socket_main.handle_join_room, "request_change_mode": socket_exploration.handle_change_mode,
    "request_exploration_check": socket_exploration.handle_exploration_check,
    "request_exploration_check_roll": socket_exploration.handle_exploration_check_roll,
    "request_exploration_check_cancel": socket_exploration.handle_exploration_check_cancel,
    "request_exploration_roll": socket_exploration.handle_exploration_roll,
}
SECRET = 77   # ほかの数字と紛れない目標値


def person(key, owner, level):
    return {"id": key, "name": key, "type": "ally", "owner": owner, "owner_id": owner, "hp": 30, "maxHp": 30, "post": 0,
            "params": [{"label": "鑑定", "value": str(level)}], "states": [], "special_buffs": [], "flags": {}}


class Table:
    def __init__(self, app):
        self.app, self.http, self.sockets = app, {}, {}
        for user in ROLES:
            self.http[user] = app.test_client()
            with self.http[user].session_transaction() as session:
                session.update(user_id=user, username=user, attribute="Player", auth_version=1)
            self.join(user)

    def join(self, user):
        self.sockets[user] = socketio.test_client(self.app, flask_test_client=self.http[user])
        self.sockets[user].emit("join_room", {"room": ROOM, "role": "Player"})
        return self.sockets[user].get_received()

    def send(self, user, event, **data):
        """送って、全員に届いた知らせを {人: {イベント: [中身]}} で返す。"""
        for socket in self.sockets.values():
            socket.get_received()
        self.sockets[user].emit(event, {"room": ROOM, **data})
        got = {}
        for name, socket in self.sockets.items():
            got[name] = {}
            for packet in socket.get_received():
                got[name].setdefault(packet["name"], []).append(packet["args"][0])
        return got

    def ask(self, *ids, user="gm", **data):
        return self.send(user, "request_exploration_check", **{
            "char_ids": list(ids), "skill": "鑑定", "dice_count": 2, "difficulty": 9, "hidden": False, **data})

    def roll(self, user, char_id, check_id=None):
        return self.send(user, "request_exploration_check_roll", char_id=char_id, check_id=check_id or self.check["id"])

    @property
    def check(self):
        return get_room_state(ROOM).get("exploration_check")


@pytest.fixture
def table(tmp_path, monkeypatch):
    rooms, sids = active_room_states.copy(), user_sids.copy()
    app = create_app(config={"TESTING": True, "SQLALCHEMY_ENGINE_OPTIONS": {},
                             "SQLALCHEMY_DATABASE_URI": f"sqlite:///{(tmp_path / 'check.db').as_posix()}"},
                     run_startup=False)
    with app.app_context():
        db.create_all()
        state = {"mode": "exploration", "logs": [], "characters": [person("ミレイ", "mirei", 3), person("カイ", "kai", 1)]}
        room = Room(name=ROOM, owner_id="gm", data=state)
        db.session.add_all([room, *(User(id=key, name=key) for key in ROLES)])
        db.session.flush()
        db.session.add_all(RoomMember(room_id=room.id, user_id=key, role=role) for key, role in ROLES.items())
        db.session.commit()
        monkeypatch.setattr(room_manager, "_schedule_flush", lambda: None)
        monkeypatch.setattr(room_manager, "_dirty_rooms", set())
        for event, handler in HANDLERS.items():
            socketio.on_event(event, handler)
        yield Table(app)
        db.session.remove()
        for live, before in ((active_room_states, rooms), (user_sids, sids)):
            live.clear()
            live.update(before)


def dice(monkeypatch, *faces):
    rest = iter(faces)
    monkeypatch.setattr("manager.exploration_roll.randint", lambda *_args: next(rest))


def test_owner_answers_with_the_level_on_the_server(table, monkeypatch):
    got = table.ask("ミレイ")
    assert all(row["state_updated"][-1]["exploration_check"]["char_ids"] == ["ミレイ"] for row in got.values())
    dice(monkeypatch, 3, 2)
    got = table.send("mirei", "request_exploration_check_roll", char_id="ミレイ", check_id=table.check["id"],
                     skill_level=99, difficulty=1)
    for row in got.values():
        played = row["exploration_check_rolled"][0]
        assert played["char_id"] == "ミレイ"
        assert played["check"]["results"]["ミレイ"] == {"dice": [3, 2], "skill_level": 3, "total": 8, "success": False}
        assert "2d6(5) + Lv3 = 8" in row["new_log"][0]["message"] and "FAILURE" in row["new_log"][0]["message"]
        assert "exploration_check" not in row["state_updated"][-1]
    assert table.check is None


def test_everyone_rolls_their_own_and_the_request_ends_with_the_last(table, monkeypatch):
    table.ask("ミレイ", "カイ")
    key = table.check["id"]
    dice(monkeypatch, 6, 6, 1, 1)
    table.roll("mirei", "ミレイ")
    assert table.check["results"]["ミレイ"]["success"] is True
    assert not any("exploration_check_rolled" in row for row in table.roll("mirei", "ミレイ").values())   # 二度押し
    got = table.roll("gm", "カイ")   # GMが代わりに振る
    assert set(got["kai"]["exploration_check_rolled"][0]["check"]["results"]) == {"ミレイ", "カイ"}
    assert table.check is None
    assert not any("exploration_check_rolled" in row for row in table.roll("kai", "カイ", key).values())   # 終わった依頼


@pytest.mark.parametrize("asked, user, event, cancelled", [
    (["ミレイ", "カイ"], "kai", "request_exploration_check_roll", False),   # 最後の2人が同時に振る
    (["ミレイ"], "gm", "request_exploration_check_cancel", False),   # 振り終わりと取り消しが重なる
    (["ミレイ", "カイ"], "gm", "request_exploration_check_cancel", True),
])
def test_what_arrives_during_a_roll_waits_for_its_turn(table, monkeypatch, asked, user, event, cancelled):
    table.ask(*asked)
    key, order = table.check["id"], []
    other = Thread(target=lambda: table.sockets[user].emit(event, {"room": ROOM, "check_id": key, "char_id": "カイ"}))
    log, share = socket_exploration.broadcast_log, socket_exploration.broadcast_state_update

    def slow_log(room, message, *args, **fields):
        order.append("取り消し" if "取り消し" in message else fields["char_id"])
        log(room, message, *args, **fields)
        if order == ["ミレイ"]:
            other.start()
            other.join(.5)   # 割り込めるなら、この間に終わる

    monkeypatch.setattr(socket_exploration, "broadcast_log", slow_log)
    monkeypatch.setattr(socket_exploration, "broadcast_state_update", lambda room: (order.append("状態"), share(room)))
    table.roll("mirei", "ミレイ")
    other.join(5)
    then = ["取り消し", "状態"] if cancelled else ["カイ", "状態"] if user == "kai" else []
    assert order == ["ミレイ", "状態", *then]
    assert table.check is None


def test_only_the_gm_asks_and_cancels_and_only_the_owner_rolls(table):
    table.ask("ミレイ", user="mirei")
    assert table.check is None
    table.ask("ミレイ")
    denied = table.roll("kai", "ミレイ")
    assert denied["kai"]["character_operation_denied"] and "character_operation_denied" not in denied["gm"]
    assert table.check["results"] == {}
    table.send("mirei", "request_exploration_check_cancel", check_id=table.check["id"])
    assert table.check
    table.roll("gm", "カイ")   # 頼んでいない人物
    assert table.check["results"] == {}
    table.send("gm", "request_exploration_check_cancel", check_id=table.check["id"])
    assert table.check is None


def test_same_display_name_is_not_the_owner(table):
    with table.http["kai"].session_transaction() as session:
        session["username"] = "mirei"
    table.join("kai")
    table.ask("ミレイ")
    assert "character_operation_denied" in table.roll("kai", "ミレイ")["kai"]
    assert table.check["results"] == {}


def test_hidden_target_never_reaches_the_players(table, monkeypatch):
    sent = [table.ask("ミレイ", "カイ", difficulty=SECRET, hidden=True)]
    dice(monkeypatch, 1, 2, 3, 4)
    sent.append(table.roll("mirei", "ミレイ"))
    late = table.join("kai")   # 途中で入り直した時の状態と履歴
    loaded = table.http["kai"].get("/load_room", query_string={"name": ROOM}).get_json()
    sent.append(table.roll("kai", "カイ"))
    for user in ("mirei", "kai"):
        seen = json.dumps([row[user] for row in sent] + [late, loaded], ensure_ascii=False)
        # IDや時刻の途中にある同じ並びは数えない。
        assert not re.search(rf"(?<![0-9a-f]){SECRET}(?![0-9a-f])", seen)
        assert "gm_message" not in seen and "FAILURE" not in seen and '"success"' not in seen
        assert "非公開" in seen and "2d6(3) + Lv3 = 6" in seen
    assert sent[0]["gm"]["state_updated"][-1]["exploration_check"]["difficulty"] == SECRET
    assert sent[1]["gm"]["exploration_check_rolled"][0]["check"]["results"]["ミレイ"]["success"] is False
    assert f"目標:{SECRET}" in sent[1]["gm"]["new_log"][0]["message"]
    history = table.join("gm")
    logs = next(packet["args"][0]["logs"] for packet in history if packet["name"] == "state_updated")
    assert any(f"目標:{SECRET}" in log["message"] and "FAILURE" in log["message"] for log in logs)
    export = table.http["gm"].get("/api/room/export_logs", query_string={"room_name": ROOM, "format": "text"})
    assert f"目標:{SECRET}" in export.get_data(as_text=True)


def test_saving_from_a_player_screen_keeps_the_hidden_target(table, monkeypatch):
    table.ask("ミレイ", difficulty=SECRET, hidden=True)
    seen = table.http["mirei"].get("/load_room", query_string={"name": ROOM}).get_json()
    assert table.http["mirei"].post("/save_room", json={"room_name": ROOM, "state": seen}).status_code == 200
    assert table.check["difficulty"] == SECRET
    assert any("gm_message" in log for log in get_room_state(ROOM)["logs"])
    dice(monkeypatch, 1, 1)
    table.roll("mirei", "ミレイ")
    seen["exploration_check"] = {"id": "偽"}
    table.http["mirei"].post("/save_room", json={"room_name": ROOM, "state": seen})
    assert table.check is None


@pytest.mark.parametrize("wrong", [
    {"char_ids": []}, {"char_ids": ["いない人"]}, {"char_ids": "ミレイ"}, {"skill": "料理"}, {"dice_count": 0},
    {"dice_count": 11}, {"dice_count": "2"}, {"difficulty": 0}, {"difficulty": 100}, {"difficulty": None, "hidden": True},
])
def test_a_request_that_does_not_make_sense_is_refused(table, wrong):
    got = table.ask("ミレイ", **wrong)
    assert table.check is None and got["gm"]["character_operation_denied"]


def test_one_request_at_a_time_and_leaving_exploration_ends_it(table):
    table.ask("ミレイ")
    key = table.check["id"]
    assert "character_operation_denied" in table.ask("カイ")["gm"]
    assert table.check["id"] == key
    got = table.send("gm", "request_change_mode", mode="battle")
    assert table.check is None
    assert any("取り消し" in log["message"] for log in got["kai"]["new_log"])


def test_roll_without_a_request_uses_the_same_rules(table, monkeypatch):
    form = {"char_id": "ミレイ", "skill": "鑑定", "dice_count": 2, "difficulty": None}
    assert "character_operation_denied" in table.send("kai", "request_exploration_roll", **form)["kai"]
    dice(monkeypatch, 2, 2)
    got = table.send("mirei", "request_exploration_roll", **form, skill_level=99)
    played = got["kai"]["exploration_check_rolled"][0]["check"]
    assert played["results"]["ミレイ"] == {"dice": [2, 2], "skill_level": 3, "total": 7, "success": None}
    log = got["kai"]["new_log"][0]["message"]
    assert "2d6(4) + Lv3 = 7" in log and "SUCCESS" not in log and "FAILURE" not in log
    assert table.check is None


def test_a_request_does_not_get_stuck_when_the_last_person_is_removed(table, monkeypatch):
    table.ask("ミレイ", "カイ")
    dice(monkeypatch, 1, 1)
    table.roll("mirei", "ミレイ")
    old, state = table.check["id"], get_room_state(ROOM)
    state["characters"] = [char for char in state["characters"] if char["id"] != "カイ"]
    table.ask("ミレイ")
    assert table.check["id"] != old
