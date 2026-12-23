"""バリア：ダメージだけを吸収し、コスト・GMの変更・自滅は吸収しない（B01 §5.7）。"""
import pytest

from manager import room_manager
from manager.battle import barrier, combat_session, common_manager, core, runtime_actions
from manager.constants import DamageSource


def _char(hp=20, value=0):
    return {"id": "a", "name": "A", "type": "ally", "hp": hp, "maxHp": 20, "mp": 5, "maxMp": 5, "x": 0, "y": 0,
            "params": [], "states": [{"name": "バリア", "value": value}] if value else [], "special_buffs": [],
            "flags": {}}


@pytest.fixture(autouse=True)
def quiet(monkeypatch):
    monkeypatch.setattr(room_manager, "_safe_emit", lambda *args, **kwargs: None)
    monkeypatch.setattr(room_manager, "broadcast_log", lambda *args, **kwargs: None)
    monkeypatch.setattr(room_manager, "get_room_state", lambda room: {"characters": []})


def _hit(char, damage, **kwargs):
    room_manager._update_char_stat("room_t", char, "HP", char["hp"] - damage, **kwargs)
    return char["hp"], barrier.amount(char)


def test_barrier_absorbs_before_hp():
    assert _hit(_char(value=5), 3, source=DamageSource.BLEED) == (20, 2)
    assert _hit(_char(value=5), 8, source=DamageSource.MATCH_LOSS) == (17, 0)


def test_barrier_absorbs_damage_beyond_remaining_hp():
    char = _char(hp=4, value=10)
    assert _hit(char, 12, damage_context={"actor": None}) == (2, 0)
    assert char["x"] == 0


@pytest.mark.parametrize("damage", [3, 25])
def test_costs_and_gm_changes_ignore_barrier(damage):
    assert _hit(_char(value=5), damage) == (max(0, 20 - damage), 5)


def test_healing_does_not_touch_barrier():
    assert _hit(_char(hp=10, value=5), -4, source=DamageSource.SKILL_EFFECT) == (14, 5)


def test_gain_adds_to_the_current_value():
    char = _char(value=2)
    assert barrier.gain("room_t", char, 7) == 9
    assert barrier.amount(char) == 9


def test_self_destruct_ignores_barrier(monkeypatch):
    monkeypatch.setattr(core, "broadcast_log", lambda *args, **kwargs: None)
    char = _char(value=50)
    assert core._apply_self_destruct_if_needed("room_t", char, {"tags": ["自滅"]})
    assert char["hp"] == 0


def test_reaction_damage_is_absorbed(monkeypatch):
    monkeypatch.setattr(runtime_actions, "broadcast_log", lambda *args, **kwargs: None)
    attacker = _char(value=5)
    runtime_actions._apply_on_damage_reaction("room_t", {"id": "b", "name": "B"}, {"damage": 8}, attacker, [])
    assert (attacker["hp"], barrier.amount(attacker)) == (17, 0)


def test_barrier_is_cleared_after_round_end_effects(monkeypatch):
    char = _char(value=5)
    char["states"].append({"name": "出血", "value": 3})
    state = {"characters": [char], "timeline": [], "round": 1, "battle_state": None}
    for name in ("broadcast_log", "broadcast_state_update", "save_specific_room_state"):
        monkeypatch.setattr(common_manager, name, lambda *args, **kwargs: None)
    monkeypatch.setattr(common_manager, "get_room_state", lambda room: state)
    monkeypatch.setattr(room_manager, "get_room_state", lambda room: state)
    assert common_manager._process_full_round_end_impl("room_t", "GM")
    assert (char["hp"], barrier.amount(char)) == (20, 0)


def test_barrier_is_a_combat_state():
    assert "バリア" in combat_session._COMBAT_STATE_NAMES
