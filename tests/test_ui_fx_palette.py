"""演出の色は、共通の色の定義だけから取る。"""
import json
import re
from pathlib import Path

from tests.test_management_ui_theme import CSS


PALETTE = json.loads((Path(__file__).parent / "fixtures/ui_fx_palette.json").read_text(encoding="utf-8"))
CSS_COLOR = re.compile(
    r"#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch)\(|"
    r"(?<![-\w])(?:black|white|red|blue|green|gray|grey|orange|yellow)(?![-\w])",
    re.I,
)


def test_effect_palette_keeps_its_values():
    common = (CSS / "common_ui.css").read_text(encoding="utf-8")
    actual = dict(re.findall(r"--((?:ui|gem)-fx-[\w-]+):\s*([^;]+);", common))
    assert actual == PALETTE


def test_effect_css_paints_with_shared_tokens():
    source = re.sub(r"/\*.*?\*/", "", (CSS / "motion_fx.css").read_text(encoding="utf-8"), flags=re.S)
    for selectors, declarations in re.findall(r"([^{}]+)\{([^{}]+)\}", source):
        values = re.sub(r"""("[^"]*"|'[^']*'|var\(\s*--[\w-]+)""", "", declarations)
        assert not CSS_COLOR.search(values), selectors
