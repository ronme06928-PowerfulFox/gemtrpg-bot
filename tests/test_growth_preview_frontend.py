"""成長パネルの効果プレビューは、用語の記号をリンクにし、HTMLを混入させない。"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _preview(kind, skill):
    source = (ROOT / "static/js/modals/owned_characters_modal.js").read_text(encoding="utf-8")
    escape = re.search(r"    function escapeHtml\(value\)[\s\S]+?\n    \}", source).group(0)
    render = re.search(r"            function renderPreview\(panelEl\)[\s\S]+?\n            \}", source).group(0)
    script = f"""
const fs = require('node:fs'), vm = require('node:vm');
const window = {{}}, context = vm.createContext({{ window, console }});
for (const path of ['static/js/legacy_globals.js', 'static/js/common/skill_effect_text.js'])
    vm.runInContext(fs.readFileSync(path, 'utf8'), context);
const global = window;
{escape}
{render}
const kind = {json.dumps(kind)}, skill = {json.dumps(skill)};
global[kind === 'radiance' ? 'radianceSkillData' : 'allSkillData'] = {{ X: skill }};
const preview = {{ innerHTML: '' }};
const nodes = {{ '.owned-chars-growth-type': {{ value: kind }},
    '.owned-chars-growth-skill-select': {{ value: 'X' }}, '.owned-chars-growth-preview': preview }};
renderPreview({{ querySelector: selector => nodes[selector] }});
process.stdout.write(preview.innerHTML);
"""
    result = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout


def _assert_linked_and_escaped(html, count):
    assert "[[" not in html
    assert html.count('data-term-id="W-19"') == count
    assert html.count(">使用時</span>") == count
    assert "<b>" not in html
    assert html.count("&lt;b&gt;&amp;") == count
    assert "&amp;lt;" not in html


def test_battle_skill_preview_links_glossary_terms():
    text = "[[W-19|使用時]]<b>&"
    _assert_linked_and_escaped(_preview("skill", {"コスト": text, "特記": text, "発動時効果": text}), 3)


def test_radiance_skill_preview_links_glossary_terms():
    _assert_linked_and_escaped(_preview("radiance", {"id": "X", "name": "名", "description": "[[W-19|使用時]]<b>&"}), 1)
    assert "効果: (記載なし)" in _preview("radiance", {"id": "X", "name": "名"})
