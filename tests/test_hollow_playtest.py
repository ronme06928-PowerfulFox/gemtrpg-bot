import json
import os

import pytest

os.environ["GEMTRPG_SKIP_IMPORT_STARTUP"] = "1"

from app import create_app
from extensions import active_room_states, db
from manager import room_manager
from manager.hollow import run as commands
from manager.hollow.map import node_at, next_nodes
from manager.units import repository
from models import OwnedCharacter, Room, User

BASE = "http://127.0.0.1:5050"
API = "/api/hollow/playtest"
LOGIN = "/hollow/playtest/login"
ROOM = "試遊のホロウ"
TOKEN = "first-launch"


@pytest.fixture
def isolated_rooms(monkeypatch):
    monkeypatch.setattr(room_manager, "_app_ref", None)
    monkeypatch.setattr(room_manager, "_dirty_rooms", set())
    monkeypatch.setattr(room_manager, "_save_retry_counts", {})
    monkeypatch.setattr(room_manager, "_schedule_flush", lambda: None)
    monkeypatch.delitem(active_room_states, ROOM, raising=False)
    yield
    active_room_states.pop(ROOM, None)


def test_normal_app_has_no_playtest(tmp_path):
    app = create_app({"SQLALCHEMY_DATABASE_URI": f"sqlite:///{(tmp_path / 'normal.db').as_posix()}"},
                     run_startup=False, register_sockets=False)
    client = app.test_client()
    for method, path in [("GET", LOGIN), ("GET", API + "/saves"),
                         ("POST", API + "/saves"), ("POST", API + "/load"), ("POST", API + "/notes")]:
        assert client.open(path, method=method, base_url=BASE).status_code == 404
    assert b'id="hollow-playtest-tools"' not in client.get("/").data


@pytest.fixture
def prepared(tmp_path, isolated_rooms):
    from scripts.hollow_playtest import prepare

    return prepare(tmp_path, tmp_path / "exports", token=TOKEN, register_sockets=False)


def test_playtest_login_is_local_and_single_use(prepared):
    client = prepared.test_client()
    assert client.get(LOGIN, query_string={"token": TOKEN}, base_url="http://localhost:5050").status_code == 404
    assert client.get(LOGIN, query_string={"token": TOKEN}, base_url=BASE,
                      environ_overrides={"REMOTE_ADDR": "192.0.2.1"}).status_code == 404
    prepared.config["HOLLOW_PLAYTEST"].host = "0.0.0.0"
    assert client.get(LOGIN, query_string={"token": TOKEN}, base_url=BASE).status_code == 404
    prepared.config["HOLLOW_PLAYTEST"].host = "127.0.0.1"
    assert client.get(LOGIN, query_string={"token": "wrong"}, base_url=BASE).status_code == 403
    assert client.get(API + "/saves", base_url=BASE).status_code == 403
    response = client.get(LOGIN, query_string={"token": TOKEN}, base_url=BASE)
    assert response.status_code == 303
    assert response.location == "/#hollow-playtest"
    profile = client.get("/api/get_session_user", base_url=BASE).json
    assert profile["username"] == "試遊" and profile["is_catalog_author"]
    assert profile["hollow_playtest_room"] == ROOM
    assert prepared.test_client().get(LOGIN, query_string={"token": TOKEN}, base_url=BASE).status_code == 403


def _login(app):
    client = app.test_client()
    assert client.get(LOGIN, query_string={"token": TOKEN}, base_url=BASE).status_code == 303
    return client


@pytest.mark.parametrize("scene", ["map", "battle", "merchant"])
def test_save_and_restore_scene(prepared, scene, tmp_path, monkeypatch):
    from extensions import socketio

    client = _login(prepared)
    with prepared.app_context():
        user_id = User.query.one().id
        commands.start_run(ROOM, user_id, seed=21)
        commands.choose_map(ROOM, user_id, "HM-01", 1)
        state = room_manager.get_room_state(ROOM)
        run = state["hollow"]["run"]
        if scene != "map":
            node = node_at(run["map"], next_nodes(run["map"])[0])
            node["type"] = scene
            commands.select_node(ROOM, user_id, node["id"], 1)
        if scene == "battle":
            assert state["round"] == 1 and state["battle_state"]["slots"]
        if scene == "merchant":
            assert state["hollow"]["run"]["current_event"]["shop"]["stock"]

    assert client.post(API + "/saves", json={"name": "../escape"}, base_url=BASE).status_code == 400
    saved = client.post(API + "/saves", json={"name": scene}, base_url=BASE)
    assert saved.status_code == 201
    expected = json.loads((tmp_path / "saves" / f"{scene}.json").read_text(encoding="utf-8"))
    assert client.get(API + "/saves", base_url=BASE).json["saves"] == [scene]
    active_room_states[ROOM]["round"] = 99
    active_room_states[ROOM]["hollow"]["run"]["floor"] = 50
    emitted = []
    monkeypatch.setattr(socketio, "emit", lambda name, data, **opts: emitted.append((name, opts.get("to"))))
    restored = client.post(API + "/load", json={"name": scene}, base_url=BASE)
    assert restored.status_code == 200
    assert active_room_states[ROOM] == expected
    with prepared.app_context():
        assert Room.query.one().data == expected
    assert ("state_updated", ROOM) in emitted
    assert ("hollow_playtest_restored", ROOM) in emitted


def test_note_appends_and_saves_current_room(prepared, tmp_path):
    client = _login(prepared)
    notes = tmp_path / "notes.md"
    notes.write_text("# 以前のメモ\n", encoding="utf-8")
    with prepared.app_context():
        user_id = User.query.one().id
        commands.start_run(ROOM, user_id, seed=21)
        commands.choose_map(ROOM, user_id, "HM-01", 1)
    response = client.post(API + "/notes", json={"kind": "UI", "text": "マップの文字が小さい"}, base_url=BASE)
    assert response.status_code == 201
    name = response.json["name"]
    content = notes.read_text(encoding="utf-8")
    assert content.startswith("# 以前のメモ\n")
    assert all(item in content for item in ("UI", "0F", "start", "マップの文字が小さい", f"{name}.json"))
    assert (tmp_path / "saves" / f"{name}.json").is_file()


def _write_export(exports, multiplier):
    exports.mkdir(exist_ok=True)
    (exports / "tier.json").write_text(json.dumps({
        "format": "gemtrpg-units-v1", "entries": [{
            "kind": "tier", "entry_id": "HT-01", "visibility": "staff", "deprecated": False,
            "payload": {"domain": "hollow", "tier": 1, "name": "書き出しのTier",
                        "hp_multiplier": multiplier, "attack_multiplier": 1},
        }],
    }), encoding="utf-8")


@pytest.mark.parametrize("use_export", [False, True])
def test_prepare_twice_preserves_party_and_data_edits(tmp_path, isolated_rooms, use_export, capsys):
    from scripts.hollow_playtest import prepare

    exports = tmp_path / "exports"
    reference = exports / "reference"
    reference.mkdir(parents=True)
    (reference / "ignored.json").write_text("{", encoding="utf-8")
    if use_export:
        _write_export(exports, 1)
    directory = tmp_path / "playtest"
    for attempt in range(2):
        active_room_states.pop(ROOM, None)
        app = prepare(directory, exports, token=TOKEN, register_sockets=False)
        with app.app_context():
            user = User.query.one()
            assert user.name == "試遊" and user.is_catalog_author
            assert OwnedCharacter.query.count() == 6
            state = Room.query.one().data
            assert len(state["party"]["order"]) == 6
            assert state["hollow"]["run"]["status"] == "forming"
            if attempt == 0:
                character_ids = state["party"]["order"]
                tier = next(row for (kind, _), row in repository.entries(domain="hollow").items()
                            if kind == "tier" and row["payload"]["tier"] == 1)
                assert (tier["payload"]["name"] == "書き出しのTier") == use_export
                assert (repository.get("hollow_map", "HM-01") is None) == use_export
                repository.save("tier", tier["entry_id"], tier["payload"] | {"name": "画面で編集", "hp_multiplier": 2},
                                base_revision=tier["revision"], visibility=tier["visibility"])
            else:
                assert state["party"]["order"] == character_ids
                payload = repository.get("tier", tier["entry_id"]).payload
                assert payload["name"] == "画面で編集" and payload["hp_multiplier"] == 2
            db.session.remove()
            db.engine.dispose()
    if use_export:
        assert "前回と同じなので取り込みません" in capsys.readouterr().out


def test_changed_and_forced_json_import_overwrite_edits(tmp_path, isolated_rooms, capsys):
    from scripts.hollow_playtest import prepare

    exports = tmp_path / "exports"
    directory = tmp_path / "playtest"
    user_id = None
    for multiplier, force in [(1, False), (1.5, False), (1.5, True)]:
        _write_export(exports, multiplier)
        active_room_states.pop(ROOM, None)
        app = prepare(directory, exports, token=TOKEN, reimport=force, register_sockets=False)
        with app.app_context():
            user_id = user_id or User.query.one().id
            assert User.query.one().id == user_id
            row = repository.get("tier", "HT-01")
            assert row.payload["hp_multiplier"] == multiplier
            repository.save("tier", row.entry_id, row.payload | {"hp_multiplier": 2},
                            base_revision=row.revision, visibility=row.visibility)
            db.session.remove()
            db.engine.dispose()
        assert ("画面での直しは上書きされます。残したい直しは書き出して "
                "data/hollow/ に戻してください（設計表 §8.1）") in capsys.readouterr().out


def test_switching_sources_recreates_db_and_keeps_records(tmp_path, isolated_rooms, capsys, monkeypatch):
    from scripts.hollow_playtest import prepare

    exports = tmp_path / "exports"
    directory = tmp_path / "playtest"
    app = prepare(directory, exports, token=TOKEN, register_sockets=False)
    with app.app_context():
        original_user = User.query.one().id
        assert repository.get("hollow_map", "HM-01") is not None
        db.session.remove()
        db.engine.dispose()
    save = directory / "saves" / "地図.json"
    save.parent.mkdir()
    save.write_text("{}", encoding="utf-8")
    notes = directory / "notes.md"
    notes.write_text("試遊の指摘\n", encoding="utf-8")
    capsys.readouterr()

    _write_export(exports, "invalid")
    with pytest.raises(ValueError, match="hp_multiplier"):
        prepare(directory, exports, token=TOKEN, register_sockets=False)

    _write_export(exports, 1.5)
    for origin in ("JSON", "付属の試遊データ"):
        active_room_states.pop(ROOM, None)
        monkeypatch.setattr(room_manager, "_app_ref", None)
        app = prepare(directory, exports, token=TOKEN, register_sockets=False)
        with app.app_context():
            current_user = User.query.one().id
            assert current_user != original_user
            original_user = current_user
            assert (repository.get("hollow_map", "HM-01") is None) == (origin == "JSON")
            assert (repository.get("unit", "U-001") is None) == (origin == "JSON")
            assert OwnedCharacter.query.count() == len(Room.query.one().data["party"]["order"]) == 6
            db.session.remove()
            db.engine.dispose()
        assert save.read_text(encoding="utf-8") == "{}"
        assert notes.read_text(encoding="utf-8") == "試遊の指摘\n"
        printed = capsys.readouterr().out
        assert f"→ {origin}" in printed and "試遊DBを作り直しました" in printed
        (exports / "tier.json").unlink(missing_ok=True)


def test_invalid_export_stops_preparation(tmp_path, isolated_rooms):
    from scripts.hollow_playtest import prepare

    exports = tmp_path / "exports"
    _write_export(exports, "invalid")
    with pytest.raises(ValueError, match="hp_multiplier"):
        prepare(tmp_path / "playtest", exports, token=TOKEN, register_sockets=False)
