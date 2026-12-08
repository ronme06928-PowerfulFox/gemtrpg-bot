"""Python とフロントエンドで共用するスキルタグ名。"""
import json
from pathlib import Path
from types import SimpleNamespace


_NAMES = json.loads(
    (Path(__file__).resolve().parents[1] / "data" / "skill_tag_names.json").read_text(encoding="utf-8")
)
Tag = SimpleNamespace(**_NAMES["manual"], **_NAMES["automatic"], **_NAMES["internal"])
MANUAL_SKILL_TAGS = frozenset(_NAMES["manual"].values())
CATEGORY_TAGS = frozenset(_NAMES["automatic"].values())
