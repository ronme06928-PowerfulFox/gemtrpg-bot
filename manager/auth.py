import os
import re
import secrets
from functools import wraps

from flask import jsonify, session
from werkzeug.security import check_password_hash, generate_password_hash

from extensions import db
from models import Room


PLAYER_ATTRIBUTE = "Player"
GM_ATTRIBUTE = "GM"


def normalize_entry_role(value):
    role = str(value or PLAYER_ATTRIBUTE).strip().lower()
    if role in {"gm", "game_master", "gamemaster"}:
        return GM_ATTRIBUTE
    return PLAYER_ATTRIBUTE


def is_valid_gm_pin(value):
    return bool(re.fullmatch(r"\d{4}", str(value or "").strip()))


def is_valid_master_key(value):
    return bool(re.fullmatch(r"\d{8}", str(value or "").strip()))


def hash_gm_pin(pin):
    pin_text = str(pin or "").strip()
    if not is_valid_gm_pin(pin_text):
        raise ValueError("GM PIN must be exactly 4 digits.")
    return generate_password_hash(pin_text)


def verify_gm_pin(room, pin):
    if not room or not getattr(room, "gm_pin_hash", None):
        return False
    pin_text = str(pin or "").strip()
    if not is_valid_gm_pin(pin_text):
        return False
    return check_password_hash(room.gm_pin_hash, pin_text)


def verify_master_key(key):
    configured = str(os.environ.get("GM_MASTER_KEY") or "").strip()
    provided = str(key or "").strip()
    if not is_valid_master_key(configured) or not is_valid_master_key(provided):
        return False
    return secrets.compare_digest(configured, provided)


def verify_room_gm_key(room, key):
    from manager.hollow.rooms import is_hollow
    return not is_hollow(room) and (verify_gm_pin(room, key) or verify_master_key(key))


def resolve_room_attribute(room_name, requested_role=PLAYER_ATTRIBUTE, gm_key=None):
    from manager.practice_rooms import is_practice
    if is_practice(room_name):
        return None  # Practice entry authorizes its owner before the PIN path.
    role = normalize_entry_role(requested_role)
    if role != GM_ATTRIBUTE:
        return PLAYER_ATTRIBUTE

    room = Room.query.filter_by(name=room_name).first()
    if not room:
        return None
    if verify_room_gm_key(room, gm_key):
        return GM_ATTRIBUTE
    return None


def session_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        # 認証主体の正本は session['user_id'] とDB上の User。
        # username の存在だけでは、削除済みユーザーや陳腐化したセッションを
        # 検知できないため、毎回 User の実在を確認する。
        # 認証主体の正本は session['user_id'] と DB上の User。username の存在だけ
        # では削除済みユーザー・陳腐化したセッションを検知できない。さらに
        # auth_version 不一致/未保持のセッションは失効させる（Q26-015。パスワード
        # 再設定や全端末ログアウトで auth_version を増やすとサーバー側で無効化できる）。
        user_id = session.get('user_id')
        if 'username' not in session or not user_id:
            return jsonify({"error": "認証が必要です。"}), 401
        from flask import g
        from models import User
        user = db.session.get(User, user_id)
        if user is None or session.get('auth_version') != user.auth_version:
            session.clear()
            return jsonify({"error": "認証が必要です。"}), 401
        # Every authorization check in this request uses this database-backed
        # account, never a role value carried in the client session.
        g.authenticated_user = user
        return f(*args, **kwargs)
    return decorated_function
