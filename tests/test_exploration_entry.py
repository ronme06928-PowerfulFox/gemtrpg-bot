"""探索へ入った時の立ち絵の初期位置（E02「探索の立ち絵の位置」）。"""
import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest

from events import socket_exploration

ROOT = Path(__file__).resolve().parents[1]


def spot(x, **extra):
    return {"x": x, "y": 0, "scale": 1.0, **extra}


@pytest.fixture
def room(monkeypatch):
    room = SimpleNamespace(state={"exploration": {"backgroundImage": None, "tachie_locations": {}}}, saved=0, sent=0, errors=[], member=True)
    monkeypatch.setattr(socket_exploration, "request", SimpleNamespace(sid="sid"))
    monkeypatch.setattr(socket_exploration, "is_sid_in_room", lambda *_: room.member)
    monkeypatch.setattr(socket_exploration, "get_room_state", lambda _: room.state)
    monkeypatch.setattr(socket_exploration, "save_specific_room_state", lambda _: setattr(room, "saved", room.saved + 1))
    monkeypatch.setattr(socket_exploration, "broadcast_state_update", lambda _: setattr(room, "sent", room.sent + 1))
    monkeypatch.setattr(socket_exploration, "emit", lambda event, *_args, **_kw: room.errors.append(event))
    room.place = lambda **locations: socket_exploration.handle_place_tachies({"room": "部屋", "locations": locations})
    room.update = lambda **data: socket_exploration.handle_update_tachie_location({"room": "部屋", **data})
    room.spots = lambda: room.state["exploration"]["tachie_locations"]
    return room


def test_everyone_is_placed_with_one_broadcast(room):
    room.place(**{f"p{i}": spot(i) for i in range(8)})
    assert room.spots() == {f"p{i}": spot(i) for i in range(8)}
    assert (room.saved, room.sent) == (1, 1)


def test_resending_neither_moves_nor_broadcasts(room):
    room.place(a=spot(1), b=spot(2))
    room.update(char_id="a", x=50, y=0, scale=1.0, ts=10)
    room.place(a=spot(7), b=spot(8))
    assert room.spots() == {"a": spot(50, last_move_ts=10), "b": spot(2)}
    assert (room.saved, room.sent) == (2, 2)


def test_latecomers_and_removed_people_are_placed_again(room):
    room.place(a=spot(1))
    room.place(a=spot(7), late=spot(2))
    room.update(char_id="a", remove=True)
    assert room.spots() == {"late": spot(2)}
    room.place(a=spot(3))
    assert room.spots() == {"late": spot(2), "a": spot(3)}


def test_outsiders_cannot_place(room):
    room.member = False
    room.place(a=spot(1))
    assert room.spots() == {} and room.errors == ["error"] and room.sent == 0


def sent_by(attribute, username, locations):
    """位置を渡して1回描き、送った通信を返す。"""
    code = r"""
const fs = require('node:fs'), vm = require('node:vm');
const [currentUserAttribute, currentUsername, tachie_locations] = JSON.parse(process.argv[1]);
const sent = [], socket = {emit: (event, data) => sent.push([event, data])};
const element = () => ({style: {}, dataset: {}, clientWidth: 1000, clientHeight: 600,
  appendChild() {}, setAttribute() {}, addEventListener() {}, querySelector: () => null});
const document = {getElementById: element, createElement: element};
const window = {socket, ExplorationCheck: {sync() {}}};
vm.runInNewContext(fs.readFileSync('static/js/exploration/exploration_view.js', 'utf8'), {window, document, socket,
  currentUserAttribute, currentUsername, currentRoomName: '部屋', isPlacedCharacter: char => char.post !== null,
  console: {log() {}, error(...rows) { throw rows.at(-1); }}});
const characters = [['a', 'ミレイ', 0], ['b', 'カイ', 1], ['c', 'ミレイ', 2], ['waiting', 'ミレイ', null]]
  .map(([id, owner, post]) => ({id, name: id, owner, post}));
window.ExplorationView.render({characters, exploration: {tachie_locations}});
process.stdout.write(JSON.stringify(sent));
"""
    result = subprocess.run(["node", "-e", code, json.dumps([attribute, username, locations])],
                            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@pytest.mark.parametrize("attribute, username, locations, expected", [
    ("GM", "gm", {}, {"a", "b", "c"}),
    ("Player", "ミレイ", {}, {"a", "b", "c"}),
    ("GM", "gm", {"a": spot(1), "b": spot(2)}, {"c"}),
])
def test_the_view_sends_missing_people_in_one_message(attribute, username, locations, expected):
    [[event, data]] = sent_by(attribute, username, locations)
    assert event == "request_place_tachies" and data["room"] == "部屋"
    assert set(data["locations"]) == expected
    assert all(set(place) == {"x", "y", "scale"} for place in data["locations"].values())


def test_the_view_is_silent_when_nothing_is_missing_or_owned():
    assert sent_by("GM", "gm", {key: spot(1) for key in "abc"}) == []
    assert sent_by("Player", "見学", {}) == []
    assert sent_by("Player", "カイ", {"b": spot(1)}) == []
