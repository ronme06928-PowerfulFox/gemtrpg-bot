"""2冊を頁ごとの画像と一覧にし、Gitの別の版と比べて変わった頁を並べる。

使い方（リポジトリ直下から）:
    python scripts/render_manual_pages.py                  # 今の原稿を画像と一覧に
    python scripts/render_manual_pages.py --compare HEAD   # HEAD の原稿と比べる
    python scripts/render_manual_pages.py --book guide --ppi 90

出力は typst_manual/_local/pages/（Git管理外。実行のたびに作り直す）。
- current/<冊子>/001.png …：今の原稿の頁
- current/<冊子>_sheet_01.png …：12頁ずつ並べた一覧
- before/<冊子>/：--compare の版の頁
- diff/<冊子>_p012.png …：変わった頁。左が前・右が今で、変わった範囲を赤い枠で囲む
"""
import argparse
import io
import shutil
import subprocess
import sys
import tarfile
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
TYPST_ROOT = ROOT / "typst_manual"
FONT_DIR = TYPST_ROOT / "_local" / "fonts"
OUT = TYPST_ROOT / "_local" / "pages"
BOOKS = {"book": "全体マニュアル", "guide": "操作ガイド"}
SHEET_COLUMNS, SHEET_ROWS = 6, 2
SHEET_GAP = 8
LABEL_HEIGHT = 14
BAND_GAP = 8  # これより狭い隙間の変わった行は、1つの範囲にまとめる
MISSING = (150, 150, 150)
BACKGROUND = (225, 225, 225)


@dataclass(frozen=True)
class Change:
    number: int
    kind: str  # changed / added / removed
    boxes: list


def contact_sheets(images, columns=SHEET_COLUMNS, rows=SHEET_ROWS):
    """頁を columns×rows ずつ並べた一覧の画像を作る。各頁の下に頁番号を書く。"""
    if not images:
        return []
    width, height = images[0].size
    cell_height = height + LABEL_HEIGHT
    per_sheet = columns * rows
    sheets = []
    for start in range(0, len(images), per_sheet):
        sheet = Image.new("RGB", (columns * width + (columns + 1) * SHEET_GAP,
                                  rows * cell_height + (rows + 1) * SHEET_GAP), BACKGROUND)
        draw = ImageDraw.Draw(sheet)
        for offset, image in enumerate(images[start:start + per_sheet]):
            x = SHEET_GAP + (offset % columns) * (width + SHEET_GAP)
            y = SHEET_GAP + (offset // columns) * (cell_height + SHEET_GAP)
            sheet.paste(image.convert("RGB"), (x, y))
            draw.text((x, y + height + 1), f"p{start + offset + 1}", fill="black")
        sheets.append(sheet)
    return sheets


def _padded(image, size):
    canvas = Image.new("RGB", size, MISSING)
    canvas.paste(image.convert("RGB"), (0, 0))
    return canvas


def page_difference(before, after):
    """2つの頁の違う範囲（左・上・右・下）の一覧を、上から順に返す。同じなら空。

    離れた場所の変化（柱の版の表示と本文など）は別々の範囲にする。
    """
    size = (max(before.width, after.width), max(before.height, after.height))
    mask = ImageChops.difference(_padded(before, size), _padded(after, size)).convert("L")
    if not mask.getbbox():
        return []
    rows = [y for y in range(size[1]) if mask.crop((0, y, size[0], y + 1)).getbbox()]
    bands, start, end = [], rows[0], rows[0]
    for y in rows[1:]:
        if y - end > BAND_GAP:
            bands.append((start, end + 1))
            start = y
        end = y
    bands.append((start, end + 1))
    boxes = []
    for upper, lower in bands:
        left, _, right, _ = mask.crop((0, upper, size[0], lower)).getbbox()
        boxes.append((left, upper, right, lower))
    return boxes


def changed_pages(before, after):
    changes = []
    for index in range(max(len(before), len(after))):
        number = index + 1
        if index >= len(before):
            changes.append(Change(number, "added", []))
        elif index >= len(after):
            changes.append(Change(number, "removed", []))
        else:
            boxes = page_difference(before[index], after[index])
            if boxes:
                changes.append(Change(number, "changed", boxes))
    return changes


def side_by_side(before, after, boxes, title=""):
    """左に前、右に今の頁を並べ、違う範囲を両方に赤い枠で示す。"""
    width = max(before.width, after.width)
    height = max(before.height, after.height)
    image = Image.new("RGB", (2 * width + 3 * SHEET_GAP, LABEL_HEIGHT + height + 2 * SHEET_GAP), BACKGROUND)
    draw = ImageDraw.Draw(image)
    draw.text((SHEET_GAP, 1), f"before {title}", fill="black")
    draw.text((2 * SHEET_GAP + width, 1), f"after {title}", fill="black")
    top = LABEL_HEIGHT + SHEET_GAP
    for x, page in ((SHEET_GAP, before), (2 * SHEET_GAP + width, after)):
        image.paste(page.convert("RGB"), (x, top))
        for left, upper, right, lower in boxes:
            draw.rectangle((x + left - 3, top + upper - 3, x + right + 2, top + lower + 2), outline=(220, 0, 0), width=2)
    return image


def render(source_root, folder, out_dir, ppi):
    out_dir.mkdir(parents=True, exist_ok=True)
    command = ["typst", "compile", "--root", str(source_root)]
    if FONT_DIR.is_dir():
        command += ["--ignore-system-fonts", "--font-path", str(FONT_DIR)]
    command += [str(source_root / folder / "main.typ"), str(out_dir / "{0p}.png"),
                "--format", "png", "--ppi", str(ppi)]
    result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8")
    if result.stderr.strip():
        sys.stderr.write(result.stderr)
    if result.returncode != 0:
        raise SystemExit(f"組版に失敗しました: {source_root / folder / 'main.typ'}")
    return [Image.open(path).convert("RGB") for path in sorted(out_dir.glob("*.png"))]


def extract_revision(revision, target):
    """Gitの版の typst_manual（動画を除く）を target に取り出し、その typst_manual を返す。"""
    archive = subprocess.run(
        ["git", "archive", "--format=tar", revision, "--", "typst_manual", ":(exclude)typst_manual/動画"],
        cwd=ROOT, capture_output=True)
    if archive.returncode != 0:
        raise SystemExit(archive.stderr.decode("utf-8", "replace"))
    with tarfile.open(fileobj=io.BytesIO(archive.stdout)) as tar:
        tar.extractall(target, filter="data")
    return target / "typst_manual"


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--book", choices=["book", "guide", "all"], default="all")
    parser.add_argument("--compare", metavar="REV", help="比べるGitの版（例：HEAD、コミットのID）")
    parser.add_argument("--ppi", type=int, default=60)
    args = parser.parse_args()
    keys = list(BOOKS) if args.book == "all" else [args.book]

    for name in ("current", "before", "diff", "_source"):
        shutil.rmtree(OUT / name, ignore_errors=True)
    before_root = extract_revision(args.compare, OUT / "_source") if args.compare else None

    for key in keys:
        folder = BOOKS[key]
        current = render(TYPST_ROOT, folder, OUT / "current" / key, args.ppi)
        for number, sheet in enumerate(contact_sheets(current), start=1):
            sheet.save(OUT / "current" / f"{key}_sheet_{number:02}.png")
        print(f"{folder}：{len(current)}頁 → {(OUT / 'current').relative_to(ROOT)}")
        if not before_root:
            continue
        before = render(before_root, folder, OUT / "before" / key, args.ppi)
        changes = changed_pages(before, current)
        (OUT / "diff").mkdir(parents=True, exist_ok=True)
        blank = Image.new("RGB", (current or before)[0].size, MISSING)
        for change in changes:
            index = change.number - 1
            old = before[index] if index < len(before) else blank
            new = current[index] if index < len(current) else blank
            side_by_side(old, new, change.boxes, f"p{change.number}").save(OUT / "diff" / f"{key}_p{change.number:03}.png")
        numbers = "、".join(f"{change.number}" for change in changes) or "なし"
        print(f"  {args.compare} と比べて：{len(before)}頁 → {len(current)}頁。変わった頁：{numbers}")
    shutil.rmtree(OUT / "_source", ignore_errors=True)


if __name__ == "__main__":
    main()
