"""2冊のPDFの検査（scripts/check_manual_pages.py）の判定。

PDF の読み取りは Poppler が要るのでテストせず、判定の部分だけを確かめる。
"""
import importlib.util
from pathlib import Path

import pytest

for module in ("numpy", "PIL", "pypdf"):
    pytest.importorskip(module, reason="PDF を調べる道具が無い環境では検査の道具を使わない")

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("check_manual_pages", ROOT / "scripts" / "check_manual_pages.py")
pages = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(pages)


def test_contrast_follows_wcag():
    assert round(pages.contrast((0, 0, 0), (255, 255, 255)), 1) == 21
    assert pages.contrast((108, 138, 163), (255, 255, 255)) < pages.MIN_CONTRAST


def test_wrong_entries_reports_entries_missing_from_their_page():
    texts = ["表紙", "ログが見つから\nない", "別の頁"]
    entries = [("ログが見つからない", 2), ("ログが見つからない", 3), ("ログが見つからない", 9)]
    assert pages.wrong_entries(entries, texts) == [("ログが見つからない", 3), ("ログが見つからない", 9)]
