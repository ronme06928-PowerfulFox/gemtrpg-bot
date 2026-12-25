"""parts/ の原画（PNG）から、配布用の WebP を static/portrait_maker/parts/ に作る。

品質90は、固定12体を拡大して原画と見比べて決めた。画素の色を見分けて塗り替える素材は、
圧縮で境目がざらつくので可逆にする。
"""
from pathlib import Path

from PIL import Image

from page import FOLDER

SOURCE = Path(__file__).with_name("parts")
LOSSLESS = {"animal", "mage", "outfits", "suits"}


def build():
    out = FOLDER / "parts"
    out.mkdir(parents=True, exist_ok=True)
    names = sorted(p.stem for p in SOURCE.glob("*.png"))
    for old in out.glob("*.webp"):
        if old.stem not in names:
            old.unlink()
    for name in names:
        with Image.open(SOURCE / f"{name}.png") as im:
            options = {"lossless": True} if name in LOSSLESS else {"quality": 90, "alpha_quality": 100}
            im.convert("RGBA").save(out / f"{name}.webp", method=6, **options)
    print(len(names), "枚", round(sum(p.stat().st_size for p in out.glob("*.webp")) / 1e6, 2), "MB")


if __name__ == "__main__":
    build()
