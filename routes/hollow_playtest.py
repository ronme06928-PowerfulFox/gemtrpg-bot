"""Local playtest login and room snapshots."""

import json
import re
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from secrets import compare_digest
from threading import Lock

from flask import Blueprint, abort, current_app, jsonify, redirect, request, session

from extensions import active_room_states, db, socketio
from manager.battle.common_manager import _get_round_transition_lock
from manager.hollow.map import node_at
from manager.hollow.rooms import is_hollow_room
from manager.room_manager import broadcast_state_update, get_room_state, save_specific_room_state
from manager.utils import session_required
from models import OwnedCharacter, User
from routes.account import _set_authenticated_session

ROOM_NAME = "試遊のホロウ"
NOTE_KINDS = ("UI", "バランス", "不具合")
INVALID_NAME = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
DEVICE_NAME = re.compile(r"(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])", re.IGNORECASE)
playtest_bp = Blueprint("hollow_playtest", __name__)


@dataclass
class Playtest:
    directory: Path
    token: str
    host: str
    port: int
    user_id: str | None = None
    login_lock: Lock = field(default_factory=Lock)

    @property
    def saves(self):
        return self.directory / "saves"


def _local_playtest():
    playtest = current_app.config.get("HOLLOW_PLAYTEST")
    if (playtest and playtest.host == request.remote_addr == "127.0.0.1"
            and request.host == f"127.0.0.1:{playtest.port}"):
        return playtest
    return None


def playtest_room_for_user(user_id):
    playtest = _local_playtest()
    if playtest and playtest.user_id == user_id:
        return ROOM_NAME
    return None


@playtest_bp.before_request
def require_playtest():
    playtest = _local_playtest()
    if playtest is None:
        abort(404)
    if request.endpoint != "hollow_playtest.login" and (
        not playtest.user_id or session.get("user_id") != playtest.user_id
    ):
        abort(403)


@playtest_bp.after_request
def prevent_caching(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@playtest_bp.get("/hollow/playtest/login")
def login():
    playtest = _local_playtest()
    token = request.args.get("token", "").encode()
    with playtest.login_lock:
        if not playtest.token or not compare_digest(token, playtest.token.encode()):
            abort(403)
        user = db.session.get(User, playtest.user_id) if playtest.user_id else None
        if not user:
            abort(404)
        _set_authenticated_session(user)
        playtest.token = ""
    return redirect("/#hollow-playtest", code=303)


def _state():
    if not is_hollow_room(ROOM_NAME):
        abort(404)
    return get_room_state(ROOM_NAME)


def _fields():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("入力を確認してください。")
    return data


def _name(value, *, allow_empty=False):
    if not isinstance(value, str):
        raise ValueError("保存名を確認してください。")
    name = value.strip()
    if not name and allow_empty:
        return ""
    if (not name or len(name) > 80 or name.endswith(".") or INVALID_NAME.search(name)
            or DEVICE_NAME.fullmatch(name.split(".", 1)[0].rstrip())):
        raise ValueError("保存名にはファイル名に使える文字を80文字以内で入力してください。")
    return name


def _location(state):
    run = state["hollow"]["run"]
    layout = run.get("map") or {}
    node = node_at(layout, layout.get("current")) if layout else None
    return run.get("floor"), (node or {}).get("type") or (run.get("current_event") or {}).get("type")


def _save_snapshot(playtest, state, name, now):
    if not name:
        floor, _ = _location(state)
        name = f"{now:%Y-%m-%d_%H%M}_{floor}F" if floor is not None else f"{now:%Y-%m-%d_%H%M}_出発前"
    payload = json.dumps(state, ensure_ascii=False, indent=2) + "\n"
    playtest.saves.mkdir(parents=True, exist_ok=True)
    suffix = 1
    candidate = name
    while True:
        path = playtest.saves / f"{candidate}.json"
        try:
            stream = path.open("x", encoding="utf-8", newline="\n")
        except FileExistsError:
            suffix += 1
            serial = f"_{suffix}"
            candidate = name[:80 - len(serial)] + serial
            continue
        try:
            with stream:
                stream.write(payload)
        except OSError:
            path.unlink(missing_ok=True)
            raise
        return candidate


def _restore_owner(state, user_id):
    # --reset recreates the account and its owned-character IDs.
    old_owner = state["owner_id"]
    if old_owner == user_id:
        return
    state["owner_id"] = user_id
    state["hollow"]["host_user_id"] = user_id
    owned = {row.name: row.id for row in OwnedCharacter.query.filter_by(user_id=user_id, deleted_at=None)}
    replacements = {}
    for character in state["characters"]:
        if character.get("owner_id") == old_owner:
            character["owner_id"] = user_id
            if old_id := character.get("owned_character_id"):
                new_id = owned.get(character.get("baseName"))
                character["owned_character_id"] = new_id
                if new_id:
                    replacements[old_id] = new_id
    run = state["hollow"]["run"]
    if pending := run.get("growth_pending"):
        run["growth_pending"] = {replacements[key]: rows for key, rows in pending.items() if key in replacements}


@playtest_bp.errorhandler(ValueError)
def invalid_input(error):
    return jsonify(error=str(error)), 400


@playtest_bp.errorhandler(OSError)
def file_error(error):
    current_app.logger.warning("試遊のファイル操作に失敗しました: %s", error)
    return jsonify(error="試遊のファイルを読み書きできませんでした。"), 500


@playtest_bp.get("/api/hollow/playtest/saves")
@session_required
def list_saves():
    with _get_round_transition_lock(ROOM_NAME):
        saves = [path.stem for path in _local_playtest().saves.glob("*.json")
                 if path.is_file() and not path.is_symlink()]
    return jsonify(saves=sorted(saves, reverse=True))


@playtest_bp.post("/api/hollow/playtest/saves")
@session_required
def save():
    name = _name(_fields().get("name", ""), allow_empty=True)
    with _get_round_transition_lock(ROOM_NAME):
        name = _save_snapshot(_local_playtest(), _state(), name, datetime.now())
    return jsonify(name=name), 201


@playtest_bp.post("/api/hollow/playtest/load")
@session_required
def load():
    name = _name(_fields().get("name"))
    path = _local_playtest().saves / f"{name}.json"
    with _get_round_transition_lock(ROOM_NAME):
        if not path.is_file() or path.is_symlink():
            abort(404)
        try:
            state = json.loads(path.read_text(encoding="utf-8"))
        except ValueError as exc:
            raise ValueError("保存ファイルの JSON を読み込めません。") from exc
        if (not isinstance(state, dict) or state.get("play_mode") != "hollow"
                or not isinstance(state.get("owner_id"), str)
                or not isinstance(state.get("hollow"), dict) or not isinstance(state["hollow"].get("run"), dict)
                or not isinstance(state.get("party"), dict) or not isinstance(state["party"].get("order"), list)
                or not isinstance(state.get("characters"), list)
                or not all(isinstance(character, dict) for character in state["characters"])):
            raise ValueError("ホロウの部屋の保存を選んでください。")
        previous = _state()
        _restore_owner(state, session["user_id"])
        active_room_states[ROOM_NAME] = state
        if not save_specific_room_state(ROOM_NAME, immediate=True):
            active_room_states[ROOM_NAME] = previous
            return jsonify(error="試遊の DB に保存できませんでした。"), 500
        broadcast_state_update(ROOM_NAME)
        socketio.emit("hollow_playtest_restored", {}, to=ROOM_NAME)
    return jsonify(name=name)


@playtest_bp.post("/api/hollow/playtest/notes")
@session_required
def note():
    data = _fields()
    kind, text = data.get("kind"), data.get("text")
    if kind not in NOTE_KINDS or not isinstance(text, str) or not text.strip() or len(text.splitlines()) != 1:
        raise ValueError("種類を選び、指摘を1行で入力してください。")
    now = datetime.now()
    playtest = _local_playtest()
    with _get_round_transition_lock(ROOM_NAME):
        state = _state()
        floor, square = _location(state)
        name = _save_snapshot(playtest, state, "", now)
        try:
            with (playtest.directory / "notes.md").open("a", encoding="utf-8", newline="\n") as notes:
                place = "出発前" if floor is None else f"{floor}F"
                if square:
                    place += f"（{square}）"
                notes.write(f"\n- {now:%Y-%m-%d %H:%M:%S} | {kind} | {place} | {text.strip()} | {name}.json\n")
        except OSError:
            (playtest.saves / f"{name}.json").unlink(missing_ok=True)
            raise
    return jsonify(name=name), 201
