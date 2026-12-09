"""ステータス名・バフ名の言い換え。ほかのモジュールを import しない。"""

SPEED_STAT_NAME = "敏捷"

# 「速度」はパラメータ名として「速度値」（ラウンド毎のロール結果）と紛らわしかったため
# 「敏捷」へ改名した。保存済みキャラ（Room.data / OwnedCharacter.data の JSON）には
# 旧ラベルが残るので、ここで正規化して後方互換を取る。
# 完全一致のみのため「速度補正」「速度値」は影響を受けない（どちらも据え置き）。
STATUS_NAME_ALIASES = {
    "速度": SPEED_STAT_NAME,
}

BUFF_NAME_ALIASES = {}


def normalize_status_name(status_name):
    text = str(status_name or "").strip()
    if not text:
        return text
    return STATUS_NAME_ALIASES.get(text, text)


def normalize_buff_name(buff_name):
    text = str(buff_name or "").strip()
    if not text:
        return text
    return BUFF_NAME_ALIASES.get(text, text)


def normalize_character_labels(char_obj):
    """Normalize mojibake aliases in states/params/buffs to canonical labels."""
    if not isinstance(char_obj, dict):
        return

    states = char_obj.get("states", [])
    if isinstance(states, list):
        normalized_states = []
        index_by_name = {}
        for row in states:
            if not isinstance(row, dict):
                continue
            name = normalize_status_name(row.get("name"))
            entry = dict(row)
            entry["name"] = name
            if name in index_by_name:
                normalized_states[index_by_name[name]]["value"] = entry.get(
                    "value",
                    normalized_states[index_by_name[name]].get("value", 0),
                )
            else:
                index_by_name[name] = len(normalized_states)
                normalized_states.append(entry)
        char_obj["states"] = normalized_states

    params = char_obj.get("params", [])
    if isinstance(params, list):
        for row in params:
            if isinstance(row, dict) and "label" in row:
                row["label"] = normalize_status_name(row.get("label"))

    buffs = char_obj.get("special_buffs", [])
    if isinstance(buffs, list):
        for row in buffs:
            if not isinstance(row, dict):
                continue
            row["name"] = normalize_buff_name(row.get("name"))
            if isinstance(row.get("data"), dict) and row["data"].get("name"):
                row["data"]["name"] = normalize_buff_name(row["data"].get("name"))
