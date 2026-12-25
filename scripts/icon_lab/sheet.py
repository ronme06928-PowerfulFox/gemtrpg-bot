"""アイコンを本番の大きさで描き、画素のまま拡大して並べる（manuals/asset_and_icon_guide.md §5）。

python scripts/icon_lab/sheet.py <SVG>... [--size 13 20] [--out _local/icon_lab/sheet.png]
"""
import argparse
import base64
import html
import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
GROUNDS = ("#26364a", "#8791a0", "#f3ecd9")   # 盤面の暗い地・灰色・紙
CELL, HEAD = 104, 24


def page_html(icons, size, head):
    """1つの地に1段。どの絵も段の中央に、駒の札と同じ丸い切り抜きで置く。"""
    rows = "".join(
        f'<div style="background:{ground}">' + "".join(f'<span><img src="{src}"></span>' for _, src in icons) + "</div>"
        for ground in GROUNDS)
    names = "".join(f"<b>{html.escape(name)}</b>" for name, _ in icons) if head else ""
    return f"""<style>body{{margin:0;background:#fff}}div{{display:flex}}
      b{{display:inline-block;width:{CELL}px;height:{HEAD}px;overflow:hidden;font:10px/{HEAD}px sans-serif;text-align:center}}
      p{{display:flex;margin:0}}span{{display:grid;place-items:center;width:{size + 2 if not head else CELL}px;height:{size + 2 if not head else CELL}px}}
      img{{width:{size}px;height:{size}px;border-radius:{0 if head else 50}%}}</style><p>{names}</p>{rows}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("icons", nargs="+", type=Path)
    parser.add_argument("--size", nargs="+", type=int, default=[13, 20], help="本番で描く大きさ（px）")
    parser.add_argument("--out", type=Path, default=ROOT / "_local/icon_lab/sheet.png")
    args = parser.parse_args()
    icons = [(path.stem, "data:image/svg+xml;base64," + base64.b64encode(path.read_bytes()).decode()) for path in args.icons]
    width, parts = CELL * len(icons), []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page()
        for size in (80, *args.size):
            head = not parts
            shown = (width, HEAD + CELL * len(GROUNDS)) if head else ((size + 2) * len(icons), (size + 2) * len(GROUNDS))
            page.set_viewport_size({"width": max(shown[0], 200), "height": shown[1]})
            page.set_content(page_html(icons, size, head))
            page.evaluate("Promise.all([...document.images].map(image => image.decode()))")
            shot = Image.open(io.BytesIO(page.screenshot(clip={"x": 0, "y": 0, "width": shown[0], "height": shown[1]}))).convert("RGB")
            parts.append(shot if head else shot.resize((width, CELL * len(GROUNDS)), Image.Resampling.NEAREST))
        browser.close()
    sheet = Image.new("RGB", (width, sum(part.height + 8 for part in parts)), "white")
    top = 0
    for part in parts:
        sheet.paste(part, (0, top))
        top += part.height + 8
    args.out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(args.out)
    print(args.out)


if __name__ == "__main__":
    main()
