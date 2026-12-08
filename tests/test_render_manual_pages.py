"""2冊を頁の画像にして見比べる道具（scripts/render_manual_pages.py）の組み立て部分。

Typst での組版そのものは重いのでテストせず、一覧と差分の画像を作る部分を小さな画像で確かめる。
"""
import importlib.util
from pathlib import Path

import pytest

pytest.importorskip("PIL", reason="Pillow が無い環境では頁の画像の道具を使わない")
from PIL import Image, ImageDraw  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("render_manual_pages", ROOT / "scripts" / "render_manual_pages.py")
pages = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(pages)


def page(color="white", box=None):
    image = Image.new("RGB", (40, 60), color)
    if box:
        ImageDraw.Draw(image).rectangle(box, fill="black")
    return image


def test_contact_sheets_split_pages_into_grids():
    sheets = pages.contact_sheets([page() for _ in range(14)], columns=4, rows=3)
    assert len(sheets) == 2
    gap = pages.SHEET_GAP
    assert sheets[0].size == (4 * 40 + 5 * gap, 3 * (60 + pages.LABEL_HEIGHT) + 4 * gap)


def test_page_difference_finds_changed_areas_or_none():
    assert pages.page_difference(page(), page()) == []
    assert pages.page_difference(page(), page(box=(10, 20, 15, 30))) == [(10, 20, 16, 31)]


def test_page_difference_keeps_distant_areas_apart():
    after = page(box=(10, 2, 15, 4))
    ImageDraw.Draw(after).rectangle((20, 40, 30, 50), fill="black")
    assert pages.page_difference(page(), after) == [(10, 2, 16, 5), (20, 40, 31, 51)]


def test_page_difference_compares_pages_of_different_size():
    assert pages.page_difference(page(), Image.new("RGB", (40, 70), "white")) == [(0, 60, 40, 70)]


def test_changed_pages_lists_changed_added_and_removed_pages():
    before = [page(), page(), page()]
    after = [page(), page(box=(0, 0, 5, 5)), page(), page()]
    changes = pages.changed_pages(before, after)
    assert [(change.number, change.kind) for change in changes] == [(2, "changed"), (4, "added")]
    assert changes[0].boxes == [(0, 0, 6, 6)] and changes[1].boxes == []
    removed = pages.changed_pages(after, before)
    assert [(change.number, change.kind) for change in removed] == [(2, "changed"), (4, "removed")]


def test_side_by_side_puts_before_left_and_after_right():
    before, after = page("white"), page("white", box=(10, 20, 15, 30))
    image = pages.side_by_side(before, after, [(10, 20, 16, 31)])
    assert image.width == 2 * 40 + 3 * pages.SHEET_GAP
    left = image.getpixel((pages.SHEET_GAP + 12, pages.LABEL_HEIGHT + pages.SHEET_GAP + 25))
    right = image.getpixel((2 * pages.SHEET_GAP + 40 + 12, pages.LABEL_HEIGHT + pages.SHEET_GAP + 25))
    assert left == (255, 255, 255) and right == (0, 0, 0)
