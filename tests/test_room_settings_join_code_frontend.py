"""ルーム設定の窓は、参加コードの設定・失効の直後に表示とボタンを合わせる。"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _states(requires_code, clicks, answer="ABCD"):
    source = (ROOT / "static/js/main.js").read_text(encoding="utf-8")
    modal = re.search(r"^function openRoomSettingsModal[\s\S]+?\n\}", source, re.M).group(0)
    script = f"""
const nodes = {{}};
const node = selector => nodes[selector] ??= {{ textContent: '', disabled: false, handlers: {{}},
    addEventListener(type, handler) {{ this.handlers[type] = handler; }} }};
const document = {{ getElementById: () => null, body: {{ appendChild() {{}} }},
    createElement: () => ({{ querySelector: node, addEventListener() {{}}, remove() {{}} }}) }};
const currentUserIsAppAdmin = false, applySystemWindow = () => {{}};
const showAppPrompt = async () => {json.dumps(answer)}, showRoomJoinCode = async () => {{ shown.push(state()); }};
const sent = [];
const fetchWithSession = async (url, options) => {{
    sent.push(JSON.parse(options.body));
    return {{ ok: true, json: async () => ({{ join_code: 'ABCD' }}) }};
}};
const state = () => [node('#rs-code-state').textContent, node('#rs-clear-code').disabled];
const shown = [];
{modal}
(async () => {{
    openRoomSettingsModal({{ name: '部屋', your_role: 'owner', requires_code: {json.dumps(requires_code)} }});
    const states = [state()];
    for (const selector of {json.dumps(clicks)}) {{
        await node(selector).handlers.click();
        states.push(state());
    }}
    process.stdout.write(JSON.stringify({{ states, shown, sent }}));
}})();
"""
    result = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True,
                            encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    return json.loads(result.stdout)


UNSET, SET = ["(未設定)", True], ["(設定済み)", False]


def test_join_code_state_follows_set_and_clear():
    result = _states(False, ["#rs-set-code", "#rs-clear-code"])
    assert result["states"] == [UNSET, SET, UNSET]
    # コードを知らせる窓が開いている間も、後ろの表示は設定済みになっている。
    assert result["shown"] == [SET]


def test_join_code_state_is_shown_when_already_set():
    assert _states(True, ["#rs-clear-code"])["states"] == [SET, UNSET]


def test_blank_join_code_asks_server_to_generate():
    result = _states(False, ["#rs-set-code"], answer="")
    assert result["sent"] == [{"room_name": "部屋"}]
    assert result["states"] == [UNSET, SET]


def test_cancelled_join_code_sends_nothing():
    result = _states(False, ["#rs-set-code"], answer=None)
    assert result["sent"] == []
    assert result["states"] == [UNSET, UNSET]
