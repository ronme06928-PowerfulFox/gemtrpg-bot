"""戦闘準備（計画73 73-3b）。準備中の状態と、プレイヤーに見せてよい敵の写しを作る。"""

from manager.battle.lineup import MAX_POSTS
from manager.preset_deployment import enemy_lineup, stage_background_image
from manager.units.runtime import get_record

REVEALS = ("hidden", "shade", "open")


def _foe(unit, reveal):
    if reveal == "shade":
        return {"image": unit.get("image", "")}
    hp, mp = unit.get("hp", 0), unit.get("mp", 0)
    return {"name": unit.get("name", ""), "image": unit.get("image", ""),
            "hp": unit.get("initial_hp", hp), "maxHp": hp, "mp": unit.get("initial_mp", mp), "maxMp": mp}


def show(state, encounter, store, reveal):
    """準備を始めるか、遭遇と見せ方を差し替える。準備完了の印は残す。

    ``battle_prep`` は参加者へそのまま配るので、伏せている物はここに入れない。
    """
    deployment = encounter["deployment"]
    stage_row = deployment["stage"]
    stage = get_record(store, "stage", stage_row["record_id"]) if stage_row else None
    foes = []
    if reveal != "hidden":
        units = (get_record(store, "character", row["unit_id"]) for row in enemy_lineup(deployment, store))
        foes = [_foe(unit, reveal) for unit in units if unit][:MAX_POSTS]
    state["battle_prep"] = {
        "encounter_id": encounter["id"],
        "reveal": reveal,
        "ready": (state.get("battle_prep") or {}).get("ready", []),
        "foes": foes,
        "boss": bool(foes) and deployment["enemy_boss"],
        "place": stage.get("name", "") if stage and reveal == "open" else "",
        "background": stage_background_image(stage) if stage and stage_row["apply"]["background"] else "",
    }


def set_ready(state, user_id, ready):
    """本人の準備完了を付け外しし、変わったかを返す。"""
    marks = state["battle_prep"]["ready"]
    if (user_id in marks) == ready:
        return False
    marks.append(user_id) if ready else marks.remove(user_id)
    return True
