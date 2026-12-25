"""技の名前とIDの読み取り。"""
import re

from extensions import all_skill_data

_COMMAND_SKILL_NAME_RE = re.compile(r"【([^\s:：】]+)[\s:：]+([^】]+)】")


def skill_name_from_commands(actor, skill_id):
    """キャラクターのチャットパレットの `【ID 名前】` から名前（オリジナル名を含む）を返す。無ければ空文字。"""
    if not isinstance(actor, dict) or not skill_id:
        return ""
    for sid, name in _COMMAND_SKILL_NAME_RE.findall(str(actor.get("commands") or "")):
        if sid == str(skill_id) and name.strip():
            return name.strip()
    return ""


def _extract_skill_id_from_data(skill_data, fallback=None):
    if fallback:
        return str(fallback)
    if not isinstance(skill_data, dict):
        return None

    direct_keys = ["id", "skill_id", "skillID", "skillId", "スキルID"]
    for key in direct_keys:
        val = skill_data.get(key)
        if val:
            return str(val)

    for key, value in skill_data.items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        if "id" not in key.lower():
            continue
        m = re.search(r"^\s*([A-Za-z]{1,4}-\d{2,3})\s*$", value)
        if m:
            return str(m.group(1))

    for value in skill_data.values():
        if not isinstance(value, str):
            continue
        m = re.search(r"\b([A-Za-z]{1,4}-\d{2,3})\b", value)
        if m:
            return str(m.group(1))

    try:
        for sid, sdata in (all_skill_data or {}).items():
            if sdata is skill_data:
                return str(sid)
    except Exception:
        pass
    return None
