"""凝魔・蓄力（スタック資源）。"""
from manager.labels import normalize_buff_name, normalize_status_name

GYOMA_BUFF_NAME = "凝魔"
CHIKURYOKU_BUFF_NAME = "蓄力"
GYOMA_BUFF_ID = "Bu-31"
CHIKURYOKU_BUFF_ID = "Bu-30"
LEGACY_GYOMA_BUFF_ID = "Bu-Gyoma"
LEGACY_CHIKURYOKU_BUFF_ID = "Bu-Chikuryoku"
STACK_RESOURCE_BUFF_NAMES = {GYOMA_BUFF_NAME, CHIKURYOKU_BUFF_NAME}
STACK_RESOURCE_BUFF_IDS = {
    GYOMA_BUFF_ID,
    CHIKURYOKU_BUFF_ID,
    LEGACY_GYOMA_BUFF_ID,
    LEGACY_CHIKURYOKU_BUFF_ID,
}
STACK_RESOURCE_VARIANT_KEY = "variant"
STACK_RESOURCE_VARIANT_NORMAL = "normal"
STACK_RESOURCE_VARIANT_BLOOD_PLASMA = "blood_plasma"
STACK_RESOURCE_VARIANT_BURST_GUIDANCE = "burst_guidance"
STACK_RESOURCE_KIND_GYOMA = "gyoma"
STACK_RESOURCE_KIND_CHIKURYOKU = "chikuryoku"
STACK_RESOURCE_VARIANT_CHIKURYOKU_BURST_ALIASES = {
    STACK_RESOURCE_VARIANT_BURST_GUIDANCE,
    "explosion_guidance",
    "induce_burst",
    "induced_burst",
}


def _safe_int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _resolve_buff_count_from_row(row, default=0):
    if not isinstance(row, dict):
        return max(0, _safe_int(default, 0))
    if "count" in row:
        return max(0, _safe_int(row.get("count"), 0))
    data = row.get("data")
    if isinstance(data, dict) and "count" in data:
        return max(0, _safe_int(data.get("count"), 0))
    return max(0, _safe_int(default, 0))


def _resolve_stack_resource_kind(resource):
    text = str(resource or "").strip().lower()
    if text in {STACK_RESOURCE_KIND_GYOMA, "凝魔"}:
        return STACK_RESOURCE_KIND_GYOMA
    if text in {STACK_RESOURCE_KIND_CHIKURYOKU, "蓄力"}:
        return STACK_RESOURCE_KIND_CHIKURYOKU

    normalized_name = normalize_buff_name(resource)
    if normalized_name == GYOMA_BUFF_NAME or text in {str(GYOMA_BUFF_ID).lower(), str(LEGACY_GYOMA_BUFF_ID).lower()}:
        return STACK_RESOURCE_KIND_GYOMA
    if normalized_name == CHIKURYOKU_BUFF_NAME or text in {str(CHIKURYOKU_BUFF_ID).lower(), str(LEGACY_CHIKURYOKU_BUFF_ID).lower()}:
        return STACK_RESOURCE_KIND_CHIKURYOKU
    return ""


def resolve_stack_resource_name(resource):
    kind = _resolve_stack_resource_kind(resource)
    if kind == STACK_RESOURCE_KIND_GYOMA:
        return GYOMA_BUFF_NAME
    if kind == STACK_RESOURCE_KIND_CHIKURYOKU:
        return CHIKURYOKU_BUFF_NAME
    return ""


def _is_stack_resource_buff_row(buff_row, kind):
    if not isinstance(buff_row, dict) or not kind:
        return False
    row_name = normalize_buff_name(buff_row.get("name"))
    row_id = str(buff_row.get("buff_id") or (buff_row.get("data") or {}).get("buff_id") or "").strip()
    if kind == STACK_RESOURCE_KIND_GYOMA:
        return row_name == GYOMA_BUFF_NAME or row_id in {GYOMA_BUFF_ID, LEGACY_GYOMA_BUFF_ID}
    if kind == STACK_RESOURCE_KIND_CHIKURYOKU:
        return row_name == CHIKURYOKU_BUFF_NAME or row_id in {CHIKURYOKU_BUFF_ID, LEGACY_CHIKURYOKU_BUFF_ID}
    return False


def _read_stack_resource_variant(buff_row):
    if not isinstance(buff_row, dict):
        return STACK_RESOURCE_VARIANT_NORMAL
    value = str(buff_row.get(STACK_RESOURCE_VARIANT_KEY) or "").strip()
    data = buff_row.get("data")
    if not value and isinstance(data, dict):
        value = str(data.get(STACK_RESOURCE_VARIANT_KEY) or "").strip()
    return value or STACK_RESOURCE_VARIANT_NORMAL


def get_stack_resource_count(char_obj, resource):
    kind = _resolve_stack_resource_kind(resource)
    if not kind or not isinstance(char_obj, dict):
        return 0
    total = 0
    buffs = char_obj.get("special_buffs", [])
    if not isinstance(buffs, list):
        return 0
    for buff in buffs:
        if not _is_stack_resource_buff_row(buff, kind):
            continue
        if _safe_int(buff.get("delay"), 0) > 0:
            continue
        total += _resolve_buff_count_from_row(buff, default=0)
    return max(0, int(total))


def get_stack_resource_variant(char_obj, resource):
    kind = _resolve_stack_resource_kind(resource)
    if not kind or not isinstance(char_obj, dict):
        return STACK_RESOURCE_VARIANT_NORMAL
    buffs = char_obj.get("special_buffs", [])
    if not isinstance(buffs, list):
        return STACK_RESOURCE_VARIANT_NORMAL
    for buff in buffs:
        if not _is_stack_resource_buff_row(buff, kind):
            continue
        if _safe_int(buff.get("delay"), 0) > 0:
            continue
        return _read_stack_resource_variant(buff)
    return STACK_RESOURCE_VARIANT_NORMAL


def set_stack_resource_variant(char_obj, resource, variant):
    kind = _resolve_stack_resource_kind(resource)
    if not kind or not isinstance(char_obj, dict):
        return False
    value = str(variant or "").strip() or STACK_RESOURCE_VARIANT_NORMAL
    updated = False
    buffs = char_obj.get("special_buffs", [])
    if not isinstance(buffs, list):
        return False
    for buff in buffs:
        if not _is_stack_resource_buff_row(buff, kind):
            continue
        if _safe_int(buff.get("delay"), 0) > 0:
            continue
        buff[STACK_RESOURCE_VARIANT_KEY] = value
        if not isinstance(buff.get("data"), dict):
            buff["data"] = {}
        buff["data"][STACK_RESOURCE_VARIANT_KEY] = value
        updated = True
    return updated


def get_stack_variant_bleed_apply_bonus(char_obj):
    if get_stack_resource_variant(char_obj, STACK_RESOURCE_KIND_GYOMA) != STACK_RESOURCE_VARIANT_BLOOD_PLASMA:
        return 0
    count = get_stack_resource_count(char_obj, STACK_RESOURCE_KIND_GYOMA)
    return count // 10 if count > 0 else 0


def get_stack_variant_bleed_power_bonus(char_obj):
    if get_stack_resource_variant(char_obj, STACK_RESOURCE_KIND_GYOMA) != STACK_RESOURCE_VARIANT_BLOOD_PLASMA:
        return 0
    return get_stack_resource_count(char_obj, STACK_RESOURCE_KIND_GYOMA)


def is_chikuryoku_burst_guidance_variant(variant):
    value = str(variant or "").strip().lower()
    return value in STACK_RESOURCE_VARIANT_CHIKURYOKU_BURST_ALIASES



def _get_stack_resource_stat_bonus(buff, stat_name):
    if not isinstance(buff, dict):
        return 0
    if buff.get('delay', 0) > 0:
        return 0

    kind = _resolve_stack_resource_kind(
        buff.get("name") or buff.get("buff_id") or (buff.get("data") or {}).get("buff_id")
    )
    if not kind:
        return 0

    variant = _read_stack_resource_variant(buff)
    if kind == STACK_RESOURCE_KIND_GYOMA and stat_name != normalize_status_name("魔法補正"):
        return 0
    if kind == STACK_RESOURCE_KIND_CHIKURYOKU and stat_name != normalize_status_name("物理補正"):
        return 0
    if kind == STACK_RESOURCE_KIND_GYOMA and variant == STACK_RESOURCE_VARIANT_BLOOD_PLASMA:
        return 0
    if kind == STACK_RESOURCE_KIND_CHIKURYOKU and is_chikuryoku_burst_guidance_variant(variant):
        return 0

    stack_count = _resolve_buff_count_from_row(buff, default=0)
    if stack_count <= 0:
        return 0
    return stack_count // 10
