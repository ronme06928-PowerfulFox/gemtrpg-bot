"""2冊の本文から、使わない言葉と表記を探す。

使い方（リポジトリ直下から）:
    python scripts/check_manual_wording.py

- 一覧は typst_manual/wording_rules.txt（1行に「探す言葉<TAB>代わり<TAB>理由」）。
  探す言葉を re: で始めると正規表現になる。
- 対象は各冊子の main.typ が読み込む章と、publication_info.typ・publication_endmatter.typ。
  // で始まる行は見ない。
- 見つかれば場所と代わりの言葉を表示して、終了コード1で終わる。
"""
import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TYPST_ROOT = ROOT / "typst_manual"
RULES_PATH = TYPST_ROOT / "wording_rules.txt"
BOOK_FOLDERS = ("全体マニュアル", "操作ガイド")
SHARED_SOURCES = ("publication_info.typ", "publication_endmatter.typ")
INCLUDE = re.compile(r'^#include "([^"]+)"', re.M)


@dataclass(frozen=True)
class Rule:
    label: str
    pattern: re.Pattern
    replacement: str
    reason: str


@dataclass(frozen=True)
class Hit:
    path: Path
    line_number: int
    line: str
    rule: Rule


def parse_rules(text):
    rules = []
    for number, line in enumerate(text.splitlines(), start=1):
        if not line.strip() or line.startswith("#"):
            continue
        columns = line.split("\t")
        if len(columns) != 3:
            raise ValueError(f"wording_rules.txt の{number}行目は「探す言葉・代わり・理由」の3列ではありません: {line}")
        label, replacement, reason = (column.strip() for column in columns)
        if label.startswith("re:"):
            label = label[3:]
            pattern = re.compile(label)
        else:
            pattern = re.compile(re.escape(label))
        rules.append(Rule(label, pattern, replacement, reason))
    return rules


def book_sources():
    sources = []
    for folder in BOOK_FOLDERS:
        main = TYPST_ROOT / folder / "main.typ"
        sources += [main.parent / name for name in INCLUDE.findall(main.read_text(encoding="utf-8"))]
    return sources + [TYPST_ROOT / name for name in SHARED_SOURCES]


def find_hits(paths, rules):
    hits = []
    for path in paths:
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if line.lstrip().startswith("//"):
                continue
            hits += [Hit(path, number, line, rule) for rule in rules if rule.pattern.search(line)]
    return hits


def format_hit(hit):
    try:
        place = hit.path.relative_to(ROOT)
    except ValueError:
        place = hit.path
    return f"{place}:{hit.line_number}: 「{hit.rule.label}」→「{hit.rule.replacement}」（{hit.rule.reason}）\n    {hit.line.strip()}"


def main():
    rules = parse_rules(RULES_PATH.read_text(encoding="utf-8"))
    sources = book_sources()
    hits = find_hits(sources, rules)
    for hit in hits:
        print(format_hit(hit))
    print(f"{len(sources)}ファイルを{len(rules)}件の決まりで確かめました。見つかったもの：{len(hits)}件")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
