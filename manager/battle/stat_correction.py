"""能力補正。技の分類で決まる値だけ、①の面数が増える（B01）。技の式には書かない。"""
import json
import re
from pathlib import Path

# 分類 → (能力値の名前, 割る数)。端数は切り捨てる。
STAT_BY_CATEGORY = {"物理": ("物理補正", 1), "魔法": ("魔法補正", 1), "回避": ("敏捷", 4), "防御": ("生命力", 4)}
_NO_CORRECTION_NOTES = json.loads(
    (Path(__file__).resolve().parents[2] / "data" / "skill_no_correction_notes.json").read_text(encoding="utf-8")
)


def omits_correction(category, notes):
    """特記に「このスキルには○○補正を適用しない」とあるか。"""
    expected = _NO_CORRECTION_NOTES.get(category) if isinstance(category, str) else None
    if not expected or not isinstance(notes, str):
        return False
    for sentence in re.findall(r"(?:\[\[[^\]\n]+\]\]|[^。\n])+。?", notes):
        plain = re.sub(r"\[\[[^|\]\n]+\|([^\]\n]+)\]\]", r"\1", sentence)
        if plain.strip().removesuffix("。") == expected.removesuffix("。"):
            return True
    return False


def correction_stat(category, notes):
    """この技の①に足す補正の (能力値の名前, 割る数)。足さない技は None。"""
    return None if omits_correction(category, notes) else STAT_BY_CATEGORY.get(category)
