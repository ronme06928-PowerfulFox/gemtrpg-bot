"""Party membership and deployment for effect targets and conditions."""
from manager.battle.action_slot_mode import is_character_targetable


def deployed_party(state, team):
    characters = state.get("characters", [])
    run = state.get("hollow", {}).get("run", {})
    if team == "ally" and state.get("play_mode") == "hollow" and run.get("status") == "in_progress":
        by_id = {char["id"]: char for char in characters}
        active = set(run["active"])
        characters = [by_id[key] for key in run["party_order"] if key in active and key in by_id]
    return [char for char in characters if char.get("type", "ally") == team
            and not char.get("is_summoned") and is_character_targetable(char)]
