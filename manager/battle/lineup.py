"""盤面の並び。

戦闘の配置は、陣営ごとの並びの番号 ``post``（0〜9）だけで持つ。画面上の場所は端末が計算する
（static/js/battle/board/formation.js）。
"""

SIDES = ("ally", "enemy")
MAX_POSTS = 10


def side_of(char):
    return "enemy" if str(char.get("type") or "").strip().lower() == "enemy" else "ally"


def is_deployed(char):
    post = char.get("post") if isinstance(char, dict) else None
    return type(post) is int and post >= 0


def _deployed(state, side):
    return [c for c in state.get("characters") or [] if is_deployed(c) and side_of(c) == side]


def has_boss_frame(state):
    """敵の番号0がボスの枠か。戦闘中は、ボスが倒れても枠を残す。"""
    boss_id = state.get("boss_id")
    return bool(boss_id) and (bool(state.get("post_counts"))
                              or any(c.get("id") == boss_id for c in _deployed(state, "enemy")))


def _free_posts(state, side, char=None):
    taken = {c["post"] for c in _deployed(state, side)}
    if side == "enemy" and has_boss_frame(state) and (char or {}).get("id") != state["boss_id"]:
        taken.add(0)
    return [post for post in range(MAX_POSTS) if post not in taken]


def has_room(state, side):
    return bool(_free_posts(state, side))


def deploy(state, char, post=None):
    """空いた一番小さい番号（post を渡せばその番号）へ出す。空きがなければ False を返し、何も変えない。"""
    if is_deployed(char):
        return True
    side = side_of(char)
    others = _deployed(state, side)
    counts = state.get("post_counts")
    if side == "enemy" and state.get("boss_id"):
        # 準備中に出し直したボスと、敵がいなくなった後の新しい敵は、枠に入れない。
        is_boss = char.get("id") == state["boss_id"]
        if (is_boss and not counts) or (not is_boss and counts and not others):
            state["boss_id"] = None
    free = _free_posts(state, side, char)
    if post is None:
        post = free[0] if free else None
    if post not in free:
        return False
    char["post"] = post
    if counts:
        counts[side] = max(counts[side], post + 1) if others else post + 1
    return True


def posts_of(state):
    return {c["id"]: c["post"] for side in SIDES for c in _deployed(state, side)}


def withdraw(char):
    char["post"] = None


def _renumber(state, key):
    if not has_boss_frame({**state, "post_counts": None}):
        state["boss_id"] = None
    counts = {}
    for side in SIDES:
        people = sorted(_deployed(state, side), key=key)
        for post, char in enumerate(people):
            char["post"] = post
        counts[side] = len(people)
    return counts


def arrange(state):
    """今の順のまま前から詰め、戦闘中に並べる枠の数を覚える。"""
    state["post_counts"] = _renumber(state, lambda c: c["post"])


def reset_order(state):
    """ルームに加わった順に並べ直す。ボスは先頭のまま。"""
    _renumber(state, lambda c: c.get("id") != state.get("boss_id"))


def swap(state, first, second):
    """同じ陣営の配置済みの2人を入れ替える。ボスの枠には、新しく入った方をボスとして残す。"""
    if first is second or not is_deployed(first) or not is_deployed(second) or side_of(first) != side_of(second):
        return False
    framed = has_boss_frame(state)
    first["post"], second["post"] = second["post"], first["post"]
    if framed and side_of(first) == "enemy":
        for char in (first, second):
            if char["post"] == 0:
                state["boss_id"] = char["id"]
    return True


def set_boss(state, char):
    """配置済みの敵を番号0の大きい枠へ移す。None で解除する。"""
    if char is None:
        state["boss_id"] = None
        return True
    if not is_deployed(char) or side_of(char) != "enemy":
        return False
    front = next((c for c in _deployed(state, "enemy") if c["post"] == 0), None)
    if front is None:
        char["post"] = 0
    elif front is not char:
        front["post"], char["post"] = char["post"], 0
    state["boss_id"] = char["id"]
    return True
