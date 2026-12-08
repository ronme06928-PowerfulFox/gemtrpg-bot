import json

from manager.battle.select_resolve_state import _build_select_resolve_slots_from_timeline


def test_timeline_speed_details_are_preserved_in_slots():
    state = {
        "characters": [{"id": "A", "type": "ally", "hp": "100"}],
        "timeline": [{
            "id": "s1", "char_id": "A", "index_in_actor": 1, "acted": False,
            "speed": 7, "speed_stat": 13, "speed_min": 4, "speed_max": 7,
            "speed_roll": 6, "speed_modifier": 1,
        }],
    }

    slots = json.loads(json.dumps(_build_select_resolve_slots_from_timeline(state)))
    assert slots["s1"] == {
        "slot_id": "s1", "actor_id": "A", "team": "ally", "index_in_actor": 1,
        "disabled": False, "locked_target": False, "status": "ready", "is_alive": True,
        "initiative": 7, "speed_stat": 13, "speed_min": 4, "speed_max": 7,
        "speed_roll": 6, "speed_modifier": 1,
    }
