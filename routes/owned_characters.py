"""アカウント紐づけの持ちキャラ（計画36）CRUD ハンドラ。

list_owned_characters / get_owned_character / create_owned_character /
update_owned_character / delete_owned_character / grow_owned_character を担う。
持ちキャラは所有者本人のみ参照・変更できる。
"""

import copy
import re
import uuid
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request, session

from extensions import db, all_skill_data
from manager.battle.speed import SPEED_STYLE_LABEL, SPEED_STYLES, get_speed_style
from manager.character_tags import (
    CharacterTagValidationError,
    apply_character_tag_policy,
    is_scenario_character,
    normalize_character_tag_state,
    validate_player_radiance_budget,
)
from manager.radiance.loader import radiance_loader
from models import OwnedCharacter
from manager.battle.origin_effects import get_effective_origin_id
from manager.labels import normalize_character_labels, normalize_status_name
from manager.auth import session_required

owned_characters_bp = Blueprint('owned_characters', __name__)

# 1アカウントあたりの保存上限（DB肥大化の抑制。運用を見て緩める前提の初期値）。
OWNED_CHARACTER_LIMIT = 20

# commandsの1行から「【スキルID 表示名】」のIDだけを抜き出す。
# CharaCreatorのrestoreFromCommands()と同じ正規表現（挙動を合わせるため）。
_SKILL_ID_RE = re.compile(r'【([A-Za-z0-9\-]+)\s+.*?】')
# CharaCreatorの魔法カテゴリ判定（Ms/Mb/Mp シート由来のIDプレフィックス）。
_MAGIC_ID_PREFIXES = ('Ms', 'Mb', 'Mp')
_SKILL_COST_FIELD = '取得コスト'
_RADIANCE_COST_FIELD = 'cost'
_PORTRAIT_FIELDS = ('image', 'imageOriginal')
_PORTRAIT_URL_RE = re.compile(r'(?:https?://|/)\S{1,2000}')


def _get_param_value(data, label, default=0):
    for p in (data.get('params') or []):
        if isinstance(p, dict) and p.get('label') == label:
            try:
                return int(p.get('value'))
            except (TypeError, ValueError):
                return default
    return default


def compute_exp_limit(data):
    """CharaCreator側 calculateStats() の `expLimit` 算出をそのまま移植したもの。

    経験＋シナリオ経験を基本とし、出身7（ラグラゼシス/非都市部）のみ+1される。
    """
    base_exp = _get_param_value(data, '経験', 0)
    scenario_exp = _get_param_value(data, 'シナリオ経験', 0)
    limit = base_exp + scenario_exp
    if get_effective_origin_id(data) == 7:
        limit += 1
    return limit


def _skill_cost(skill_id):
    skill = all_skill_data.get(skill_id)
    if not skill:
        return 0
    try:
        return int(skill.get(_SKILL_COST_FIELD, 0) or 0)
    except (TypeError, ValueError):
        return 0


def compute_used_exp(data):
    """CharaCreator側 calculateStats() の `normalCostUsed` 算出をそのまま移植したもの。

    commandsに含まれるスキルIDのコスト合計。出身6（ラグラゼシス/都市部）のみ、
    魔法カテゴリ（Ms/Mb/Mp）スキルの先頭コスト1点分がボーナス扱いで割引かれる。
    """
    magic_bonus_limit = 1 if get_effective_origin_id(data) == 6 else 0
    magic_bonus_used = 0
    normal_cost_used = 0
    for skill_id in _SKILL_ID_RE.findall(data.get('commands') or ''):
        cost = _skill_cost(skill_id)
        is_magic = skill_id.startswith(_MAGIC_ID_PREFIXES)
        if is_magic and magic_bonus_used < magic_bonus_limit:
            consume_bonus = min(cost, magic_bonus_limit - magic_bonus_used)
            magic_bonus_used += consume_bonus
            normal_cost_used += (cost - consume_bonus)
        else:
            normal_cost_used += cost
    return normal_cost_used


def compute_param_growth_spent(growth_log):
    """成長画面のパラメータ上昇に使った経験値の累計（growth_logから逆算）。

    スキルのコストは`commands`から`compute_used_exp`で逆算できるが、パラメータ
    上昇はcommandsに現れないため、growth_logの'growth'種別エントリに記録した
    `param_increases`の合計を別途積み上げて使用済み扱いにする。
    """
    total = 0
    for entry in (growth_log or []):
        if not isinstance(entry, dict) or entry.get('kind') != 'growth':
            continue
        increases = entry.get('param_increases')
        if isinstance(increases, dict):
            for v in increases.values():
                try:
                    total += int(v)
                except (TypeError, ValueError):
                    continue
    return total


def compute_total_used_exp(character):
    return compute_used_exp(character.data or {}) + compute_param_growth_spent(character.growth_log or [])


def compute_radiance_limit(data):
    """CharaCreator側の「通過点」（radiance-points）を輝化スキルの予算上限として扱う。"""
    return _get_param_value(data, '通過点', 0)


def _radiance_cost(skill_id, radiance_skills):
    skill = radiance_skills.get(skill_id)
    if not skill:
        return 0
    try:
        return int(skill.get(_RADIANCE_COST_FIELD, 0) or 0)
    except (TypeError, ValueError):
        return 0


def compute_radiance_used(data, radiance_skills):
    """`SPassive`配列のうち輝化スキルデータに存在するIDのコスト合計。

    `SPassive`には輝化スキルと特殊パッシブのIDが混在するが、パッシブ側のIDは
    輝化スキル辞書に存在しないため、ここでは自然に0コスト扱いとなり除外される。
    """
    total = 0
    for skill_id in (data.get('SPassive') or []):
        if isinstance(skill_id, str):
            total += _radiance_cost(skill_id, radiance_skills)
    return total


def _session_can_author_gm_tags(data):
    return session.get('attribute') == 'GM' and is_scenario_character(data)


def _prepare_character_data(data):
    """Copy, validate, and normalize character data before persistence."""
    prepared = copy.deepcopy(data)
    normalize_character_labels(prepared)
    radiance_skills = radiance_loader.load_skills()
    allow_gm_tags = _session_can_author_gm_tags(prepared)

    try:
        if not allow_gm_tags:
            validate_player_radiance_budget(prepared, radiance_skills)
        apply_character_tag_policy(
            prepared,
            allow_gm_tags=allow_gm_tags,
            radiance_catalog=radiance_skills,
        )
    except CharacterTagValidationError as exc:
        return None, str(exc)
    return prepared, None


def _character_to_dict_with_exp(character):
    from manager.hollow.growth import cleared_tiers

    payload = character.to_dict()
    payload['cleared_hollow_tiers'] = cleared_tiers(character.growth_log)
    prepared_data = copy.deepcopy(character.data or {})
    radiance_skills = radiance_loader.load_skills()
    if is_scenario_character(prepared_data):
        normalize_character_tag_state(prepared_data)
    else:
        apply_character_tag_policy(
            prepared_data,
            allow_gm_tags=False,
            radiance_catalog=radiance_skills,
        )
    payload['data'] = prepared_data
    param_spent = compute_param_growth_spent(character.growth_log or [])
    skill_used_exp = compute_used_exp(character.data or {})
    used_exp = skill_used_exp + param_spent
    payload['used_exp'] = used_exp
    payload['remaining_exp'] = int(character.exp_total or 0) - used_exp
    # 再編集時のスキル取得上限。経験そのものは保持し、この値から経験・出身補正を
    # 除いてシナリオ経験を復元する。取得済みスキルはフォーム側で数えるため控除しない。
    payload['skill_exp_budget'] = int(character.exp_total or 0) - param_spent

    radiance_limit = compute_radiance_limit(character.data or {})
    radiance_used = compute_radiance_used(character.data or {}, radiance_skills)
    payload['radiance_limit'] = radiance_limit
    payload['radiance_used'] = radiance_used
    payload['radiance_remaining'] = radiance_limit - radiance_used
    return payload


def _extract_character_payload(payload):
    """POST/PUT本文からキャラJSONの `data` 部を取り出し、最低限の検証を行う。

    CharaCreator出力は `{kind:"character", data:{...}}` の形。data直下を渡された
    場合もそのまま受け付ける（JSONインポート導線での柔軟性のため）。
    """
    if not isinstance(payload, dict):
        return None, "リクエストボディがJSONオブジェクトではありません。"

    raw = payload.get('data') if isinstance(payload.get('data'), dict) else payload
    if not isinstance(raw, dict):
        return None, "キャラクターデータ(data)が見つかりません。"

    name = str(raw.get('name') or '').strip()
    if not name:
        return None, "キャラクター名(name)が空です。"

    return raw, None


def _get_owned_character_or_404(character_id, user_id, *, write=False):
    if write:
        from manager.owned_growth import locked_characters
        return locked_characters([character_id], user_id=user_id).get(character_id)
    character = OwnedCharacter.query.filter_by(
        id=character_id, user_id=user_id, deleted_at=None
    ).first()
    return character


@owned_characters_bp.route('/api/owned_characters', methods=['GET'])
@session_required
def list_owned_characters():
    user_id = session.get('user_id')
    characters = (
        OwnedCharacter.query
        .filter_by(user_id=user_id, deleted_at=None)
        .order_by(OwnedCharacter.updated_at.desc())
        .all()
    )
    return jsonify({"characters": [_character_to_dict_with_exp(c) for c in characters]})


@owned_characters_bp.route('/api/owned_characters/<character_id>', methods=['GET'])
@session_required
def get_owned_character(character_id):
    user_id = session.get('user_id')
    character = _get_owned_character_or_404(character_id, user_id)
    if not character:
        return jsonify({"error": "指定された持ちキャラが見つかりません。"}), 404
    return jsonify({"character": _character_to_dict_with_exp(character)})


@owned_characters_bp.route('/api/owned_characters', methods=['POST'])
@session_required
def create_owned_character():
    user_id = session.get('user_id')

    existing_count = OwnedCharacter.query.filter_by(user_id=user_id, deleted_at=None).count()
    if existing_count >= OWNED_CHARACTER_LIMIT:
        return jsonify({
            "error": f"持ちキャラの保存上限（{OWNED_CHARACTER_LIMIT}体）に達しています。"
        }), 400

    payload = request.get_json(silent=True) or {}
    data, error = _extract_character_payload(payload)
    if error:
        return jsonify({"error": error}), 400
    data, error = _prepare_character_data(data)
    if error:
        return jsonify({"error": error}), 400

    character = OwnedCharacter(
        id=str(uuid.uuid4()),
        user_id=user_id,
        name=str(data.get('name') or '').strip(),
        data=data,
        # 作成時点の経験＋シナリオ経験を初期予算として蓄積経験値の起点にする。
        # 以後の成長（成果反映・成長画面）はここに加算され、使用済み分はdataから
        # 毎回逆算するため exp_total 自体は据え置く（決定 → 計画36 §9）。
        exp_total=compute_exp_limit(data),
        growth_log=[],
    )
    db.session.add(character)
    db.session.commit()
    return jsonify({"character": _character_to_dict_with_exp(character)}), 201


def _owned_write_error(payload, status):
    db.session.rollback()
    return jsonify(payload), status


@owned_characters_bp.route('/api/owned_characters/<character_id>', methods=['PUT'])
@session_required
def update_owned_character(character_id):
    user_id = session.get('user_id')
    character = _get_owned_character_or_404(character_id, user_id, write=True)
    if not character:
        return _owned_write_error({"error": "指定された持ちキャラが見つかりません。"}, 404)

    payload = request.get_json(silent=True) or {}
    data, error = _extract_character_payload(payload)
    if error:
        return _owned_write_error({"error": error}, 400)
    data, error = _prepare_character_data(data)
    if error:
        return _owned_write_error({"error": error}, 400)

    # キャラ作成ツールの出力には画像が無いので、設定済みの立ち絵を引き継ぐ。
    if 'image' not in data:
        data.update({key: character.data[key] for key in _PORTRAIT_FIELDS if key in (character.data or {})})
    character.data = data
    character.name = str(data.get('name') or '').strip()
    character.updated_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"character": _character_to_dict_with_exp(character)})


@owned_characters_bp.route('/api/owned_characters/<character_id>', methods=['DELETE'])
@session_required
def delete_owned_character(character_id):
    user_id = session.get('user_id')
    character = _get_owned_character_or_404(character_id, user_id, write=True)
    if not character:
        return _owned_write_error({"error": "指定された持ちキャラが見つかりません。"}, 404)

    character.deleted_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"message": "削除しました。"})


@owned_characters_bp.route('/api/owned_characters/<character_id>/portrait', methods=['PUT'])
@session_required
def change_owned_portrait(character_id):
    payload = request.get_json(silent=True)
    portrait = {key: payload.get(key) for key in _PORTRAIT_FIELDS} if isinstance(payload, dict) else {}
    if not portrait or not all(isinstance(url, str) and _PORTRAIT_URL_RE.fullmatch(url) for url in portrait.values()):
        return jsonify({"error": "画像のURLが正しくありません。"}), 400

    character = _get_owned_character_or_404(character_id, session.get('user_id'), write=True)
    if not character:
        return _owned_write_error({"error": "指定された持ちキャラが見つかりません。"}, 404)
    character.data = {**(character.data or {}), **portrait}
    character.updated_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"character": _character_to_dict_with_exp(character)})


@owned_characters_bp.route('/api/owned_characters/<character_id>/speed_style', methods=['PUT'])
@session_required
def change_owned_speed_style(character_id):
    payload = request.get_json(silent=True)
    style = payload.get("speed_style") if isinstance(payload, dict) else None
    if style not in SPEED_STYLES:
        return jsonify({"error": "速度スタイルは標準・堅実・奔放から選んでください。"}), 400

    character = _get_owned_character_or_404(character_id, session.get('user_id'), write=True)
    if not character:
        return _owned_write_error({"error": "指定された持ちキャラが見つかりません。"}, 404)

    data = copy.deepcopy(character.data or {})
    params = data.get("params") or []
    before = get_speed_style(params)
    style_rows = [p for p in params if isinstance(p, dict) and p.get("label") == SPEED_STYLE_LABEL]
    if len(style_rows) == 1 and style_rows[0].get("value") == style:
        db.session.rollback()
        return jsonify({"character": _character_to_dict_with_exp(character)})

    data["params"] = [p for p in params if not isinstance(p, dict) or p.get("label") != SPEED_STYLE_LABEL]
    data["params"].append({"label": SPEED_STYLE_LABEL, "value": style})
    character.data = data
    character.growth_log = [*(character.growth_log or []), {
        "date": datetime.now(timezone.utc).isoformat(),
        "kind": "speed_style",
        "from": before,
        "to": style,
    }]
    character.updated_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"character": _character_to_dict_with_exp(character)})


@owned_characters_bp.route('/api/owned_characters/<character_id>/growth', methods=['POST'])
@session_required
def grow_owned_character(character_id):
    """計画36 Phase 5: 軽量成長画面からのスキル追加・パラメータ上昇。

    残り経験値（exp_total − 使用済み経験値）の範囲でのみ許可する。
    使用済み経験値は毎回 `data` から逆算するため、`exp_total` 自体は更新しない
    （消費すれば自動的に remaining_exp が減るだけ、という決定 → 計画36 §9）。
    パラメータ上昇は house rule として 1ポットあたり経験値1消費とする。
    """
    user_id = session.get('user_id')
    character = _get_owned_character_or_404(character_id, user_id, write=True)
    if not character:
        return _owned_write_error({"error": "指定された持ちキャラが見つかりません。"}, 404)

    payload = request.get_json(silent=True) or {}
    add_skill_ids = payload.get('add_skill_ids')
    add_skill_ids = [str(s).strip() for s in add_skill_ids if str(s).strip()] if isinstance(add_skill_ids, list) else []
    add_radiance_ids = payload.get('add_radiance_ids')
    add_radiance_ids = [str(s).strip() for s in add_radiance_ids if str(s).strip()] if isinstance(add_radiance_ids, list) else []
    param_increases_raw = payload.get('param_increases') if isinstance(payload.get('param_increases'), dict) else {}
    param_increases = {}
    for label, delta in param_increases_raw.items():
        if normalize_status_name(label) == SPEED_STYLE_LABEL:
            return _owned_write_error({"error": "速度スタイルは専用の変更操作で選んでください。"}, 400)
        try:
            delta_int = int(delta)
        except (TypeError, ValueError):
            continue
        if delta_int > 0:
            # 旧称（例: 速度）で送られても保存済みラベルと突き合わせられるよう正規化する。
            param_increases[normalize_status_name(label)] = delta_int

    if not add_skill_ids and not add_radiance_ids and not param_increases:
        return _owned_write_error({"error": "追加するスキルまたはパラメータ上昇を指定してください。"}, 400)

    data = dict(character.data or {})
    old_skill_used_exp = compute_used_exp(data)
    old_used_exp = old_skill_used_exp + compute_param_growth_spent(character.growth_log or [])

    unknown_skill_ids = [sid for sid in add_skill_ids if sid not in all_skill_data]
    if unknown_skill_ids:
        return _owned_write_error({"error": f"未知のスキルIDです: {', '.join(unknown_skill_ids)}"}, 400)

    radiance_skills = radiance_loader.load_skills()
    unknown_radiance_ids = [sid for sid in add_radiance_ids if sid not in radiance_skills]
    if unknown_radiance_ids:
        return _owned_write_error({"error": f"未知の輝化スキルIDです: {', '.join(unknown_radiance_ids)}"}, 400)

    existing_spassive = [s for s in (data.get('SPassive') or []) if isinstance(s, str)]
    duplicate_radiance_ids = [sid for sid in add_radiance_ids if sid in existing_spassive]
    if duplicate_radiance_ids:
        return _owned_write_error({"error": f"既に習得済みの輝化スキルです: {', '.join(duplicate_radiance_ids)}"}, 400)

    new_commands_lines = [str(data.get('commands') or '')]
    for skill_id in add_skill_ids:
        skill = all_skill_data.get(skill_id) or {}
        palette = str(skill.get('チャットパレット') or f"0+0 【{skill_id}】").strip()
        new_commands_lines.append(palette)
    new_commands = "\n".join(line for line in new_commands_lines if line)

    new_skill_used_exp = compute_used_exp({**data, 'commands': new_commands})
    skill_cost = new_skill_used_exp - old_skill_used_exp
    param_cost = sum(param_increases.values())
    total_cost = skill_cost + param_cost

    remaining_exp = int(character.exp_total or 0) - old_used_exp
    if total_cost > remaining_exp:
        return _owned_write_error({
            "error": f"経験値が不足しています（必要: {total_cost} / 残り: {remaining_exp}）。",
            "remaining_exp": remaining_exp,
            "required_exp": total_cost,
        }, 400)

    radiance_cost = sum(_radiance_cost(sid, radiance_skills) for sid in add_radiance_ids)
    radiance_remaining = compute_radiance_limit(data) - compute_radiance_used(data, radiance_skills)
    if radiance_cost > radiance_remaining:
        return _owned_write_error({
            "error": f"通過点が不足しています（必要: {radiance_cost} / 残り: {radiance_remaining}）。",
            "radiance_remaining": radiance_remaining,
            "required_radiance": radiance_cost,
        }, 400)

    data['commands'] = new_commands
    data['SPassive'] = existing_spassive + add_radiance_ids
    # `data`はcharacter.dataの浅いコピーのため、paramsの各要素(dict)は元のオブジェクトと
    # 共有されたままになる。ここでインプレース変更すると「変更前」スナップショットまで
    # 一緒に書き換わってしまい、SQLAlchemyの変更検知が「差分なし」と誤判定してUPDATEを
    # 発行しなくなる（コミット後に値が元に戻る）。paramsの要素は必ずコピーしてから変更する。
    # 保存済みデータには旧称ラベル（例: 速度）が残るため、突き合わせ前に正規化して
    # 同じパラメータが二重に生えるのを防ぐ。
    params = [dict(p) if isinstance(p, dict) else p for p in (data.get('params') or [])]
    for p in params:
        if isinstance(p, dict) and 'label' in p:
            p['label'] = normalize_status_name(p.get('label'))
    for label, delta in param_increases.items():
        found = False
        for p in params:
            if isinstance(p, dict) and p.get('label') == label:
                try:
                    p['value'] = str(int(p.get('value') or 0) + delta)
                except (TypeError, ValueError):
                    p['value'] = str(delta)
                found = True
                break
        if not found:
            params.append({'label': label, 'value': str(delta)})
    data['params'] = params

    if is_scenario_character(data):
        normalize_character_tag_state(data)
    else:
        apply_character_tag_policy(
            data,
            allow_gm_tags=False,
            radiance_catalog=radiance_skills,
        )

    character.data = data
    character.name = str(data.get('name') or character.name).strip()
    character.updated_at = datetime.utcnow()

    growth_log = list(character.growth_log or [])
    growth_log.append({
        'date': datetime.now(timezone.utc).isoformat(),
        'kind': 'growth',
        'added_skill_ids': add_skill_ids,
        'added_radiance_ids': add_radiance_ids,
        'param_increases': param_increases,
        'cost': total_cost,
        'radiance_cost': radiance_cost,
    })
    character.growth_log = growth_log

    db.session.commit()
    return jsonify({"character": _character_to_dict_with_exp(character)})
