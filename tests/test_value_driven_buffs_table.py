"""値で強さが決まるバフ（Bu-32〜47）は表1つで定義する（REPO-EFFECT-LAYOUT 段階2）。"""
import pytest

from manager.buffs.value_driven import VALUE_DRIVEN_BUFF_IDS, build_value_driven_effect


def test_table_covers_bu32_to_bu47():
    assert VALUE_DRIVEN_BUFF_IDS == {f"Bu-{number}" for number in range(32, 48)}


@pytest.mark.parametrize("buff_id", sorted(f"Bu-{number}" for number in range(32, 48)))
def test_every_buff_builds_an_effect(buff_id):
    assert build_value_driven_effect(buff_id, 10)


def test_unknown_buff_has_no_effect():
    assert build_value_driven_effect("Bu-00", 10) == {}


def test_effects_follow_the_value():
    assert build_value_driven_effect("Bu-34", 3)["power_bonus"][0]["value"] == -3
    assert build_value_driven_effect("Bu-39", 2) == {"stat_mods": {"魔法補正": -2}}
    assert build_value_driven_effect("Bu-41", 1)["state_bonus"][0]["consume"] is True
    assert build_value_driven_effect("Bu-44", 30)["incoming_damage_multiplier"] == pytest.approx(0.7)
    assert build_value_driven_effect("Bu-46", 150) == {"outgoing_damage_multiplier": 0.0}
    assert build_value_driven_effect("Bu-47", 2) == {"on_damage_state": {"stat": "出血", "value": 2}}
