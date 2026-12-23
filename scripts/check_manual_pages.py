"""組み上がった2冊のPDFで、索引の頁番号・字の色の濃さ・頁の空きを確かめる（計画76）。

使い方（リポジトリ直下から。先に build_publications.py で main.pdf を組む）:
    python scripts/check_manual_pages.py

- 索引：項目ごとに、書いてある頁を開き、その頁に症状の文（基本ルールブックは節の名前）があるかを見る。
- 字の色：文字と地の色のコントラスト比が 4.5:1 に届かない所を挙げる。飾りの英字と宝石は見ない。
- 頁の空き：文字や図が頁の4割に届かない頁を挙げる。章末なら問題ないので、失敗にはしない。
- 必要なもの：Poppler（pdftohtml・pdftoppm）、pypdf、numpy、Pillow。
"""
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
from PIL import Image
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
BOOKS = {
    "基本ルールブック": (ROOT / "typst_manual" / "全体マニュアル" / "main.pdf", "用語索引"),
    "操作ガイド": (ROOT / "typst_manual" / "操作ガイド" / "main.pdf", "困ったときの索引"),
}
RUBY_MAX_PT = 6.6  # これより小さい字はルビ（節見出しのルビが 6.3pt）
MIN_CONTRAST = 4.5
LARGE_PT, LARGE_CONTRAST = 18, 3  # 大きい字はWCAGの基準が下がる
MIN_USAGE = 0.4
DECORATION = re.compile(r"[\x00-\x7f　・…\s]*|C ?H ?A ?P ?T ?E ?R.*")  # 英字の飾り・目次の点線・章扉の宝石の名前
SCALE = 2  # 文字の位置と画像の倍率。どちらも 72dpi の2倍で読む
BODY_TOP, BODY_BOTTOM = 65.2, 776.7  # 本文の上端と下端（pt）


@dataclass(frozen=True)
class Word:
    text: str
    size: float  # pt
    color: str  # "#rrggbb"
    box: tuple  # 左・上・右・下（SCALE 倍の画素）


def normalize(text):
    return re.sub(r"[\s・「」『』（）()。、…]", "", text)


def contrast(first, second):
    """2色（0〜255のRGB）のコントラスト比。"""
    def luminance(color):
        parts = [value / 255 for value in color]
        parts = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in parts]
        return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
    light, dark = sorted((luminance(first), luminance(second)), reverse=True)
    return (light + 0.05) / (dark + 0.05)


def wrong_entries(entries, page_texts):
    """索引の（探す文, 頁番号）のうち、その頁に文がないもの。"""
    return [(text, number) for text, number in entries
            if not 1 <= number <= len(page_texts) or normalize(text) not in normalize(page_texts[number - 1])]


def read_pdf(path):
    """頁ごとの文字（位置・大きさ・色）と、しおりの（題, 頁番号）を返す。"""
    result = subprocess.run(["pdftohtml", "-xml", "-i", "-zoom", str(SCALE), "-stdout", str(path)],
                            capture_output=True, check=True)
    text = result.stdout.decode("utf-8")
    root = ElementTree.fromstring(text[text.index("<pdf2xml"):])
    fonts = {font.get("id"): (int(font.get("size")) / SCALE, font.get("color")) for font in root.iter("fontspec")}
    pages = []
    for page in root.iter("page"):
        pages.append([])
        for item in page.iter("text"):
            size, color = fonts[item.get("font")]
            x, y, width, height = (int(item.get(key)) for key in ("left", "top", "width", "height"))
            pages[-1].append(Word("".join(item.itertext()), size, color, (x, y, x + width, y + height)))
    return pages, [("".join(item.itertext()), int(item.get("page"))) for item in root.iter("item")]


def page_text(words):
    """ルビを除いた頁の文字。"""
    return "".join(word.text for word in words if word.size >= RUBY_MAX_PT)


def index_entries(path, pages, outline, title):
    """索引の行のリンクから、（探す文, 書いてある頁番号, リンク先の頁番号）を集める。

    1行が1つのリンクで、中の文字は「症状 頁番号」か「用語 節の名前 頁番号」。節の名前は用語より小さい字にしてあり、
    一番小さい字を探す文にする。
    """
    starts = [page for text, page in outline if text.endswith(title)]
    if len(starts) != 1:
        raise SystemExit(f"索引「{title}」がしおりに見つかりません")
    reader = PdfReader(path)
    numbers = {page.indirect_reference.idnum: n for n, page in enumerate(reader.pages, 1)}
    entries = []
    for number in range(starts[0], len(pages) + 1):
        page = reader.pages[number - 1]
        height = float(page.mediabox.height)
        for link in (annotation.get_object() for annotation in page.get("/Annots") or ()):
            x0, y0, x1, y1 = (float(value) * SCALE for value in link["/Rect"])
            top, bottom = height * SCALE - y1, height * SCALE - y0
            inside = [word for word in pages[number - 1] if word.size >= RUBY_MAX_PT
                      and x0 <= (word.box[0] + word.box[2]) / 2 <= x1 and top <= (word.box[1] + word.box[3]) / 2 <= bottom]
            printed = [word for word in inside if word.text.strip().isdigit()]
            rest = [word for word in inside if word not in printed[-1:]]
            if not printed or not rest:
                continue
            smallest = min(word.size for word in rest)
            entries.append(("".join(word.text for word in rest if word.size == smallest),
                            int(printed[-1].text), numbers[destination(reader, link).idnum]))
    return entries


def destination(reader, link):
    target = link["/Dest"] if "/Dest" in link else link["/A"]["/D"]
    if isinstance(target, (str, bytes)):
        return reader.named_destinations[str(target)].page
    return target.get_object()[0].indirect_reference


def background(pixels, box, color):
    """字の範囲で、字の色を除いて一番多い色。字の色しかなければその色を返す。"""
    x0, y0, x1, y1 = box
    area = pixels[max(y0, 0):y1 + 1, max(x0, 0):x1 + 1].reshape(-1, 3).astype(int)
    packed = area[(np.abs(area - color) > 2).any(axis=1)] @ (65536, 256, 1)
    if not len(packed):
        return color
    values, counts = np.unique(packed, return_counts=True)
    value = int(values[counts.argmax()])
    return value >> 16, value >> 8 & 255, value & 255


def faint_words(words, pixels):
    found = []
    for word in words:
        text = word.text.strip()
        if DECORATION.fullmatch(text) and not text.isdigit():
            continue
        color = tuple(int(word.color[i:i + 2], 16) for i in (1, 3, 5))
        ratio = contrast(color, background(pixels, word.box, color))
        if ratio < (LARGE_CONTRAST if word.size >= LARGE_PT else MIN_CONTRAST):
            found.append((round(ratio, 2), text))
    return found


def usage(pixels):
    """本文の範囲のうち、上端から最後の文字や図までの割合。"""
    body = pixels[int(BODY_TOP * SCALE):int(BODY_BOTTOM * SCALE), 60 * SCALE:-60 * SCALE]
    rows = (body.max(axis=(1, 2)).astype(int) - body.min(axis=(1, 2)) > 25).nonzero()[0]
    return (rows[-1] + 1) / len(body) if len(rows) else 0


def check(name, path, title):
    """1冊を調べ、（報告の行, 合格したか）を返す。"""
    pages, outline = read_pdf(path)
    entries = index_entries(path, pages, outline, title)
    wrong = wrong_entries([(text, printed) for text, printed, _ in entries], [page_text(words) for words in pages])
    wrong += [(text, printed) for text, printed, target in entries if printed != target]
    faint, sparse = {}, []
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["pdftoppm", "-r", str(72 * SCALE), str(path), str(Path(folder) / "p")], check=True)
        for number, image in enumerate(sorted(Path(folder).glob("p-*.ppm")), 1):
            pixels = np.asarray(Image.open(image))
            for found in faint_words(pages[number - 1], pixels):
                faint.setdefault(found, []).append(number)
            if usage(pixels) < MIN_USAGE:
                sparse.append(f"{number}({usage(pixels):.0%})")
    lines = [f"{name}：全{len(pages)}頁", f"  索引{len(entries)}件のうち違う頁を指すもの{len(wrong)}件"]
    lines += [f"    {number}頁に「{text}」がない" for text, number in wrong]
    lines.append(f"  字の色が薄い所{len(faint)}種類")
    lines += [f"    {ratio}　{text[:30]}　{numbers[:6]}頁" for (ratio, text), numbers in sorted(faint.items())]
    lines.append(f"  4割に届かない頁：{'、'.join(sparse) or 'なし'}")
    return lines, bool(entries) and not wrong and not faint


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    with ThreadPoolExecutor() as pool:
        results = list(pool.map(lambda item: check(item[0], *item[1]), BOOKS.items()))
    for lines, _ in results:
        print("\n".join(lines))
    if not all(passed for _, passed in results):
        sys.exit(1)
    print("索引の頁番号と字の色に問題はありません。")


if __name__ == "__main__":
    main()
