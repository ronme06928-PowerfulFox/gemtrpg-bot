"""段階Bの代表頁を、2冊の本物の原稿に差し込んで組み、対象の頁を画像にする。

使い方（リポジトリの一番上で）: python typst_manual/試作/段階B代表頁/組む.py
出力: typst_manual/_local/stage_b/（Git管理外）。本の原稿と配布用PDFは変えない。
"""
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pypdf

MANUAL = Path(__file__).resolve().parents[2]
DRAFT = Path(__file__).resolve().parent.relative_to(MANUAL)
OUT = MANUAL / "_local/stage_b"
SRC = OUT / "src"
# 冊子: (章のファイル, [(差し替える節の始まり, 次の節の始まり, 下書き)], [(頁の画像の名前, 探す文)])
BOOKS = {
    "全体マニュアル": ("05_戦闘の裁定.typ", [
        ("== マッチの進め方と攻撃", "== マッチと一方攻撃", "マッチの進め方と攻撃.typ"),
        ("== 防御 <", "== 回避 <", "防御.typ"),
    ], [("1_マッチ", "威力を比べる手順"), ("2_防御", "守備スキルには、防御"), ("3_防御の例", "防御が勝った場合")]),
    "操作ガイド": ("06_GM_卓を準備する.typ", [
        ("== 参加者の招待", "== キャラクターと盤面", "参加者の招待.typ"),
    ], [("4_招待", "コードを控える")]),
}


def build(book):
    chapter, sections, shots = BOOKS[book]
    text = (MANUAL / book / chapter).read_text(encoding="utf-8")
    for start, end, draft in sections:
        a = text.index(start)
        text = text[:a] + f'#include "/{(DRAFT / draft).as_posix()}"\n\n' + text[text.index(end, a):]
    (SRC / book / chapter).write_text(text, encoding="utf-8", newline="\n")
    pdf = OUT / f"{book}.pdf"
    run = subprocess.run(
        ["typst", "compile", "--ignore-system-fonts", "--font-path", MANUAL / "_local/fonts",
         "--root", SRC, "--pdf-standard", "ua-1", SRC / book / "main.typ", pdf],
        capture_output=True, text=True, encoding="utf-8")
    if run.returncode or run.stderr:
        return [f"{book}: 組版の警告かエラー\n{run.stderr}"], False
    pages = [p.extract_text().replace(" ", "") for p in pypdf.PdfReader(pdf).pages]
    lines = [f"{book}: 警告0、{len(pages)}頁"]
    for name, words in shots:
        page = next(i for i, t in enumerate(pages, 1) if words in t)
        subprocess.run(["pdftoppm", "-r", "110", "-png", "-singlefile", "-f", str(page), "-l", str(page),
                        pdf, OUT / name], check=True)
        lines.append(f"  {name}.png = {page}頁")
    return lines, True


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    skip = shutil.ignore_patterns("_local", "動画", "旧版", "*.pdf", "*.py")
    shutil.copytree(MANUAL, SRC, ignore=skip, dirs_exist_ok=True)
    with ThreadPoolExecutor() as pool:
        results = list(pool.map(build, BOOKS))
    print("\n".join(line for lines, _ in results for line in lines))
    return 0 if all(ok for _, ok in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
