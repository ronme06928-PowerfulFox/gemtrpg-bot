"""手元のアプリでホロウを1人で試遊する。"""

import argparse
import hashlib
import json
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import webbrowser
from contextlib import closing, contextmanager, nullcontext
from pathlib import Path
from secrets import token_urlsafe
from tempfile import mkdtemp

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / "_local" / "playtest"
EXPORTS = ROOT / "data" / "hollow"
PARTY_FILE = Path(__file__).with_name("hollow_playtest_party.json")
HOST = "127.0.0.1"
PORT = 5050
BASE_URL = f"http://{HOST}:{PORT}"
LOGIN_NAME = "hollow-playtest"
DISPLAY_NAME = "試遊"
SOURCE_LABELS = {"json": "JSON", "seed": "付属の試遊データ"}
IMPORT_NOTICE = "画面での直しは上書きされます。残したい直しは書き出して data/hollow/ に戻してください（設計表 §8.1）"

if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    os.environ["GEMTRPG_DISABLE_DEFAULT_APP"] = "1"


def _export_package(directory):
    from manager.units import transfer

    entries = {}
    files = []
    hashes = []
    for path in sorted(directory.glob("*.json")):
        try:
            raw = path.read_bytes()
            package = json.loads(raw.decode("utf-8"))
            if not isinstance(package, dict) or package.get("format") != transfer.FORMAT:
                continue
            incoming = transfer.package_entries(package)
        except ValueError as exc:
            raise ValueError(f"{path.name} の取り込み: {getattr(exc, 'errors', exc)}") from exc
        for key, row in incoming.items():
            if key in entries and entries[key] != row:
                raise ValueError(f"{path.name} の取り込み: {key[1]} の定義が別の書き出しと異なります。")
        entries.update(incoming)
        files.append(path.name)
        hashes.append(hashlib.sha256(raw).digest())
    source = ("json", hashlib.sha256(b"".join(sorted(hashes))).hexdigest()) if files else ("seed", "")
    return {"format": transfer.FORMAT, "entries": [entries[key] for key in sorted(entries)]}, files, source


def _previous_source(db_path):
    if not db_path.is_file():
        return None
    with closing(sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True)) as connection:
        table = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hollow_playtest_source'"
        ).fetchone()
        if table:
            return connection.execute("SELECT origin, fingerprint FROM hollow_playtest_source").fetchone()
    return None


@contextmanager
def _rebuild_db(db_path):
    """準備が失敗した場合に元の試遊 DB を戻せるよう、DB のファイルだけを退避する。"""
    paths = [db_path.with_name(db_path.name + suffix) for suffix in ("", "-wal", "-shm", "-journal")]
    backup = Path(mkdtemp(prefix=".hollow-db-", dir=db_path.parent))
    moved = []
    try:
        for path in paths:
            if path.exists():
                path.replace(backup / path.name)
                moved.append(path)
        try:
            yield
        except BaseException:
            for path in paths:
                path.unlink(missing_ok=True)
            raise
    except BaseException:
        for path in moved:
            (backup / path.name).replace(path)
        backup.rmdir()
        raise
    for path in moved:
        (backup / path.name).unlink()
    backup.rmdir()


def _prepare_data(package, files, source, previous, *, reimport):
    from sqlalchemy import text

    from extensions import db
    from manager.units import transfer
    from scripts.hollow_seed import seed

    origin, fingerprint = source
    label = "書き出し " + "、".join(files) if files else SOURCE_LABELS[origin]
    if source == previous and not (files and reimport):
        detail = "前回と同じなので取り込みません。" if files else "投入済みです。"
        print(f"ホロウデータ: {label}。{detail}")
        return
    if previous is None:
        # seed は資源ごとに確定する。途中で終了しても次回は出どころを判定できるようにする。
        db.session.execute(text("CREATE TABLE IF NOT EXISTS hollow_playtest_source "
                                "(origin TEXT NOT NULL, fingerprint TEXT)"))
        db.session.execute(text("INSERT INTO hollow_playtest_source VALUES (:origin, NULL)"), {"origin": origin})
        db.session.commit()
    if files:
        report = transfer.preview(package)
        errors = [f"{row['entry_id']}: {row['errors']}" for row in report if row["errors"]]
        if errors:
            raise ValueError("ホロウデータのプレビューに失敗しました。\n" + "\n".join(errors))
        print(IMPORT_NOTICE)
        revisions = {f"{row['kind']}:{row['entry_id']}": row["base_revision"] for row in report}
        transfer.confirm(package, revisions)
    else:
        seed()  # 試遊用の淵遺物も hollow_relic_seed.seed_relics から入る。
    db.session.execute(text("UPDATE hollow_playtest_source SET fingerprint = :fingerprint"),
                       {"fingerprint": fingerprint})
    db.session.commit()
    print(f"ホロウデータ: {label}（今回投入）")


def _post(client, path, data):
    response = client.post(path, json=data)
    payload = response.get_json() or {}
    if response.status_code != 201:
        raise ValueError(f"{path}: {payload.get('error', response.status)}")
    return payload


def _owned_ids(client, user_id):
    from extensions import all_skill_data
    from models import OwnedCharacter

    rows = json.loads(PARTY_FILE.read_text(encoding="utf-8"))
    existing = {row.name: row.id for row in OwnedCharacter.query.filter_by(user_id=user_id, deleted_at=None)}
    if len(rows) != 6 or len({row["name"] for row in rows}) != 6:
        raise ValueError("試遊用の持ちキャラは、異なる名前で6人指定してください。")
    ids = []
    for row in rows:
        name = row["name"]
        if name in existing:
            ids.append(existing[name])
            continue
        palettes = [(all_skill_data.get(skill) or {}).get("チャットパレット") for skill in row["skills"]]
        if not all(palettes):
            raise ValueError(f"{name}: 使えるスキルIDを指定してください（{', '.join(row['skills'])}）。")
        payload = {
            "name": name, "image": row["image"], "commands": "\n".join(palettes),
            "status": [{"label": key, "value": value, "max": value} for key, value in row["status"].items()],
            "params": [{"label": key, "value": value} for key, value in row["params"].items()],
        }
        ids.append(_post(client, "/api/owned_characters", payload)["character"]["id"])
    return ids


def _prepare_room(app, playtest):
    from flask import session

    from extensions import db
    from manager.battle.common_manager import ensure_battle_state_vNext
    from manager.hollow.party import add_owned_party
    from manager.room_manager import get_room_state, save_specific_room_state
    from models import Room, User
    from routes.account import _set_authenticated_session
    from routes.hollow_playtest import ROOM_NAME

    client = app.test_client()
    user = User.query.filter_by(login_name_normalized=LOGIN_NAME).first()
    if user is None:
        result = _post(client, "/api/register", {
            "login_name": LOGIN_NAME, "display_name": DISPLAY_NAME, "password": token_urlsafe(24),
        })
        user = db.session.get(User, result["user_id"])
    else:
        with app.test_request_context():
            _set_authenticated_session(user)
            authenticated = dict(session)
        with client.session_transaction() as saved_session:
            saved_session.update(authenticated)
    if not user.is_catalog_author:
        user.is_catalog_author = True
        db.session.commit()

    # 既存の部屋ではプレイヤーが行ったキャラ・編成の変更を引き継ぐ。
    if Room.query.filter_by(name=ROOM_NAME).first() is None:
        owned = _owned_ids(client, user.id)
        _post(client, "/api/hollow/rooms", {"room_name": ROOM_NAME})
        add_owned_party(ROOM_NAME, user.id, owned, username=user.name)
        ensure_battle_state_vNext(get_room_state(ROOM_NAME), battle_id=f"battle_{ROOM_NAME}")
        if not save_specific_room_state(ROOM_NAME, immediate=True):
            raise ValueError("試遊のパーティを保存できませんでした。")
    playtest.user_id = user.id


def prepare(directory, exports, *, token, reset=False, reimport=False, register_sockets=True):
    from app import create_app, run_startup_tasks
    from extensions import db
    from manager.local_db_guard import is_local_db
    from routes.hollow_playtest import Playtest

    db_path = (directory / "hollow.db").resolve()
    if is_local_db(db_path):
        raise ValueError("試遊専用の DB を指定してください。")
    directory.mkdir(parents=True, exist_ok=True)
    package, files, source = _export_package(exports)
    previous = None if reset else _previous_source(db_path)
    source_changed = previous is not None and previous[0] != source[0]
    rebuild = reset or source_changed
    playtest = Playtest(directory, token, HOST, PORT)
    with _rebuild_db(db_path) if rebuild else nullcontext():
        app = create_app(config={
            "SQLALCHEMY_DATABASE_URI": "sqlite:///" + db_path.as_posix(),
            "HOLLOW_PLAYTEST": playtest,
            "CORS_ORIGINS": [BASE_URL],
            "SECRET_KEY": token_urlsafe(32),
            "SESSION_COOKIE_NAME": "gem_hollow_playtest",
        }, run_startup=False, register_sockets=register_sockets)
        try:
            run_startup_tasks(app)
            with app.app_context():
                _prepare_data(package, files, source, None if rebuild else previous, reimport=reimport)
                _prepare_room(app, playtest)
        except BaseException:
            with app.app_context():
                db.engine.dispose()
            raise
    if source_changed:
        before, after = SOURCE_LABELS[previous[0]], SOURCE_LABELS[source[0]]
        print(f"ホロウデータの出どころが変わったため（{before} → {after}）、試遊DBを作り直しました。保存とメモは残しました。")
    elif reset:
        print("試遊DBを作り直しました。保存とメモは残しました。")
    return app


def _check_port():
    with socket.socket() as listener:
        if sys.platform == "win32":
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            listener.bind((HOST, PORT))
        except OSError as exc:
            raise ValueError(f"{HOST}:{PORT} で待ち受けできません。ポートの使用状況を確認してください。") from exc


def _open_browser(url):
    roots = [Path(os.environ[key]) for key in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")
             if os.environ.get(key)]
    for name, relative in (
        ("msedge", "Microsoft/Edge/Application/msedge.exe"),
        ("chrome", "Google/Chrome/Application/chrome.exe"),
    ):
        candidates = [root / relative for root in roots]
        if executable := shutil.which(name):
            candidates.append(Path(executable))
        for path in candidates:
            if path.is_file():
                try:
                    subprocess.Popen([str(path), f"--app={url}", f"--user-data-dir={DIRECTORY / 'browser'}"])
                    return
                except OSError:
                    continue
    if not webbrowser.open(url):
        print("ブラウザを開けませんでした。表示された URL を開いてください。")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reset", action="store_true", help="試遊DBを作り直す。保存とメモは残す。")
    parser.add_argument("--reimport", action="store_true", help="前回と同じ JSON も取り込み直す。")
    parser.add_argument("--no-browser", action="store_true", help="ブラウザを開かず、URLだけを表示する。")
    args = parser.parse_args(argv)

    try:
        _check_port()
        from werkzeug.serving import make_server

        from manager.room_manager import flush_pending_saves

        # 準備やリセットの間もポートを確保し、同時起動を防ぐ。
        server = make_server(HOST, PORT, None, threaded=True)
        app = None
        try:
            token = token_urlsafe(32)
            app = prepare(DIRECTORY, EXPORTS, token=token, reset=args.reset, reimport=args.reimport)
            server.app = app
            url = f"{BASE_URL}/hollow/playtest/login?token={token}"
            print(f"試遊のホロウを開く URL（1回限り）: {url}", flush=True)
            print("終了するには Ctrl+C を押してください。", flush=True)
            if not args.no_browser:
                _open_browser(url)
            server.serve_forever()
        finally:
            server.server_close()
            if app is not None:
                with app.app_context():
                    flush_pending_saves(log_when_empty=True)
    except (OSError, ValueError, sqlite3.Error) as exc:
        print(f"試遊を起動できませんでした。{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
