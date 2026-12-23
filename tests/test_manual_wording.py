"""2冊の本文の言い回しの検査（scripts/check_manual_wording.py）。"""
import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("check_manual_wording", ROOT / "scripts" / "check_manual_wording.py")
wording = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(wording)
MANUAL = ROOT / "typst_manual"


def test_rules_parse_literal_and_regex_and_skip_comments():
    rules = wording.parse_rules("# 説明\n\n全て\tすべて\t表記\nre:出来(る|た)\tできる\t表記\n")
    assert [rule.label for rule in rules] == ["全て", "出来(る|た)"]
    assert rules[0].pattern.search("全ての") and not rules[0].pattern.search("すべて")
    assert rules[1].pattern.search("出来る") and not rules[1].pattern.search("出来事")
    assert rules[1].replacement == "できる" and rules[1].reason == "表記"


def test_rules_reject_a_line_without_three_columns():
    try:
        wording.parse_rules("全て\tすべて\n")
    except ValueError as error:
        assert "1行目" in str(error)
    else:
        raise AssertionError("列の足りない行を受け付けた")


def test_find_hits_reports_line_and_skips_comment_lines(tmp_path):
    source = tmp_path / "chapter.typ"
    source.write_text("// 全ては計画のメモ\n本文です。\n全ての敵に効きます。\n", encoding="utf-8")
    rules = wording.parse_rules("全て\tすべて\t表記\n")
    hits = wording.find_hits([source], rules)
    assert [(hit.path, hit.line_number, hit.rule.label) for hit in hits] == [(source, 3, "全て")]


def test_book_sources_follow_the_includes_of_each_main():
    sources = wording.book_sources()
    names = {path.name for path in sources}
    assert "04_戦闘の基本.typ" in names and "90_困ったときの索引.typ" in names
    assert "publication_info.typ" in names and "publication_endmatter.typ" in names
    assert not any("レビュー" in name for name in names)
    assert all(path.is_file() for path in sources)


def test_published_books_have_no_listed_wording():
    rules = wording.parse_rules(wording.RULES_PATH.read_text(encoding="utf-8"))
    hits = wording.find_hits(wording.book_sources(), rules)
    assert hits == [], "\n".join(wording.format_hit(hit) for hit in hits)


def test_trouble_index_is_built_from_the_chapter_tables():
    """症状の文と頁番号を索引へ手で書き写さない（ずれの原因になった）。"""
    index = (MANUAL / "操作ガイド" / "90_困ったときの索引.typ").read_text(encoding="utf-8")
    assert "<trouble-row>" in index
    assert not re.search(r"<help-(common|pl|gm)", index)


def test_declaration_figure_matches_the_app_formula():
    """宣言の図の式は、アプリと同じく①の面数に能力補正を足した形（tests/test_skill_preview_command_range.py）。"""
    chapter = (MANUAL / "操作ガイド" / "04_探索と戦闘を操作する.typ").read_text(encoding="utf-8")
    assert "コマンド: 4+1d5]" in chapter
