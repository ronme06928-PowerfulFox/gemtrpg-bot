"""探索の判定依頼。ルームの状態に1件だけ持ち、全員の結果がそろうと消す（E02「探索の判定」）。"""
from html import escape
from uuid import uuid4

from manager.exploration_roll import EXPLORATION_SKILLS, roll_check, roll_log, skill_level

FIELD = "exploration_check"


def find_character(state, char_id):
    return next((char for char in state.get("characters", []) if char.get("id") == char_id), None)


def new_check(state, data):
    """画面から届いた依頼を確かめて返す。通せない時は、理由を ValueError で返す。"""
    ids, skill, count = data.get("char_ids"), data.get("skill"), data.get("dice_count")
    difficulty, hidden = data.get("difficulty"), data.get("hidden") is True
    if not isinstance(ids, list) or not ids or any(find_character(state, key) is None for key in ids):
        raise ValueError("判定する人物を選んでください。")
    if skill not in EXPLORATION_SKILLS:
        raise ValueError("技能を選んでください。")
    if type(count) is not int or not 1 <= count <= 10:
        raise ValueError("ダイス数は1〜10にしてください。")
    if difficulty is not None and (type(difficulty) is not int or not 1 <= difficulty <= 99):
        raise ValueError("目標値は1〜99にするか、空にしてください。")
    if hidden and difficulty is None:
        raise ValueError("非公開にする目標値を入れてください。")
    return {"id": uuid4().hex, "char_ids": list(dict.fromkeys(ids)), "skill": skill, "dice_count": count,
            "difficulty": difficulty, "hidden": hidden, "results": {}}


def roll_for(check, char):
    """1人分を振って依頼に書き、ログの文と付ける項目を返す。"""
    difficulty, hidden = check["difficulty"], check["hidden"]
    result = roll_check(skill_level(char, check["skill"]), difficulty or 0, dice_count=check["dice_count"])
    if difficulty is None:
        result["success"] = None
    check["results"][char["id"]] = result

    def line(show):
        return roll_log(char["name"], check["skill"], result, difficulty, show_difficulty=show)

    fields = {"check_id": check["id"], "char_id": char["id"]}
    if hidden:
        return line(False) + "（目標は非公開）", fields | {"gm_message": line(True) + "（非公開）"}
    return line(difficulty is not None), fields


def request_log(state, check):
    names = "・".join(escape(str(find_character(state, key)["name"])) for key in check["char_ids"])
    head = f"判定依頼：{names}　{check['skill']}（{check['dice_count']}d6）"
    if check["hidden"]:
        return head + "　目標は非公開", {"gm_message": f"{head}　目標 {check['difficulty']}（非公開）"}
    return head + (f"　目標 {check['difficulty']}" if check["difficulty"] else ""), {}


def is_finished(state, check):
    return all(key in check["results"] or find_character(state, key) is None for key in check["char_ids"])


def public_check(check):
    """GM以外へ送る写し。非公開なら、目標と成否を入れない。"""
    if not check["hidden"]:
        return check
    results = {key: {name: value for name, value in row.items() if name != "success"}
               for key, row in check["results"].items()}
    return {key: value for key, value in check.items() if key != "difficulty"} | {"results": results}
