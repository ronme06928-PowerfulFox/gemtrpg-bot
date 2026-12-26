"""画面のソースは、どれもビルドから使われている。使わなくなったファイルを残さない。"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"


def _modules(path, seen):
    if path in seen or path.suffix != ".js":
        return seen
    seen.add(path)
    for name in re.findall(r"^(?:import|export)\b(?:[^;(]*? from)? '(\.[^']+)'", path.read_text(encoding="utf-8"), re.M):
        _modules((path.parent / name).resolve(), seen)
    return seen


def test_every_script_is_built():
    build = (ROOT / "scripts/build_frontend.mjs").read_text(encoding="utf-8")
    classic = re.search(r"CLASSIC_SCRIPTS = \[(.*?)\];", build, re.S)[1]
    used = {(STATIC / name).resolve() for name in re.findall(r"'([^']+\.js)'", classic)}
    used |= _modules((STATIC / "js/battle/index.js").resolve(), set())
    # 立ち絵を描く処理は、独立ページの工房と共用する。
    shared = {(STATIC / "portrait_maker" / name).resolve() for name in ("figure.js", "scene.js")}
    assert {p.resolve() for p in (STATIC / "js").rglob("*.js")} | shared == used


def test_every_style_is_imported():
    styles = (STATIC / "styles.css").read_text(encoding="utf-8")
    used = {(STATIC / name).resolve() for name in re.findall(r"@import '([^']+)'", styles)}
    assert {p.resolve() for p in (STATIC / "css").rglob("*.css")} == used
