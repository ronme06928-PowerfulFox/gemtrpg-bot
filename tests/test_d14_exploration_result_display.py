import pytest

from manager import exploration_roll
from manager.exploration_check import new_check, request_log, roll_for


@pytest.mark.parametrize("difficulty,result", [(8, "SUCCESS"), (9, "FAILURE"), (None, None)])
def test_exploration_status_uses_allowed_markup_and_escapes_the_name(monkeypatch, difficulty, result):
    char = {"id": "C", "name": '<img src=x onerror="alert(1)">', "params": {"鑑定": 2}}
    state = {"characters": [char]}
    monkeypatch.setattr(exploration_roll, "randint", lambda *_args: 3)
    check = new_check(state, {"char_ids": ["C"], "skill": "鑑定", "dice_count": 2, "difficulty": difficulty})
    message, _ = roll_for(check, char)
    assert "2d6(6) + Lv2 = 8" in message
    for text in (message, request_log(state, check)[0]):
        assert "<img" not in text and "&lt;img" in text
    if result:
        assert f"<strong>【{result}】</strong>" in message
    else:
        assert "SUCCESS" not in message and "FAILURE" not in message
