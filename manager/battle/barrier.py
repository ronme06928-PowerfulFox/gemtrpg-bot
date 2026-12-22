"""バリア：HPの前にダメージを受ける値。キャラの状態の1項目として持ち、ラウンドの終わりに消す。"""
from manager.status import get_status_value

BARRIER = "バリア"


def amount(char):
    return int(get_status_value(char, BARRIER) or 0)


def _set(room, char, value, username):
    from manager.room_manager import _update_char_stat

    _update_char_stat(room, char, BARRIER, value, username=username)


def gain(room, char, value):
    """防御で得た分を足し、足した後の値を返す。"""
    total = amount(char) + max(0, int(value))
    _set(room, char, total, "[防御]")
    return total


def absorb(room, char, damage):
    """ダメージのうち、バリアで受けた分を返す。"""
    current = amount(char)
    taken = min(current, max(0, damage))
    if taken:
        _set(room, char, current - taken, "[バリア]")
    return taken


def clear(room, char, username="[バリア消滅]"):
    if amount(char):
        _set(room, char, 0, username)
