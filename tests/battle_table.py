"""本物の状態更新のまま、出目だけを決めて単体の処理を流すテスト用の卓。"""
import json
from types import SimpleNamespace

from manager import room_manager
from manager.battle import common_manager, core, duel_solver, resolve_queue_helpers

ROOM = "room_t"


def skill(skill_id, base=0, dice=(), *, stat=False, kind="物理", tags=(), effects=(), cost=(), hard=(), **fields):
    """`stat` なら①の面数に物理補正（全員3）が足される。検査を読みやすくするため、ふだんは足さない技にする。"""
    parts = "".join(f"+1d{faces}" for faces in dice)
    rule = {"effects": list(effects), "cost": [{"type": name, "value": value} for name, value in cost]}
    if hard:
        rule["hard_dice"] = list(hard)
    role = {"防御": ["防御"], "回避": ["回避"]}.get(kind, ["攻撃"])
    return {"id": skill_id, "name": skill_id, "分類": kind, "tags": [*role, *tags], "基礎威力": str(base),
            "チャットパレット": f"{base}{parts} 【{skill_id}】", "特記": "" if stat else "このスキルには物理補正を適用しない。", "rule_data": rule,
            "特記処理": json.dumps(rule, ensure_ascii=False), **fields}


def char(char_id, team, hp=100, states=(), buffs=(), params=()):
    return {"id": char_id, "name": char_id, "type": team, "hp": hp, "maxHp": 100, "mp": 20, "maxMp": 20,
            "x": 0, "y": 0, "is_escaped": False, "flags": {}, "special_buffs": list(buffs),
            "params": [{"label": key, "value": str(value)} for key, value in {"物理補正": 3, **dict(params)}.items()],
            "states": [{"name": name, "value": value} for name, value in {"FP": 5, **dict(states)}.items()]}


class Table:
    def __init__(self, monkeypatch, *chars):
        self.chars = {row["id"]: row for row in chars}
        self.skills, self.dice, self.asked, self.sent, self.lines = {}, [], [], [], []
        self.battle = {"battle_id": "battle_test", "round": 1, "phase": "resolve_single", "slots": {}, "timeline": [],
                       "tiebreak": [], "intents": {}, "redirects": [],
                       "resolve": {"mass_queue": [], "single_queue": [], "resolved_slots": [], "trace": []}}
        self.state = {"round": 1, "characters": list(chars), "timeline": [], "battle_state": self.battle}
        monkeypatch.setattr(room_manager, "active_room_states", {ROOM: self.state})
        for module in (core, common_manager, duel_solver, room_manager):
            monkeypatch.setattr(module, "get_room_state", lambda room: self.state)
            monkeypatch.setattr(module, "save_specific_room_state", lambda *args, **kwargs: True)
            monkeypatch.setattr(module, "socketio", SimpleNamespace(emit=self._emit))
            monkeypatch.setattr(module, "all_skill_data", self.skills, raising=False)
        monkeypatch.setattr(resolve_queue_helpers, "all_skill_data", self.skills)
        monkeypatch.setattr(core, "roll_dice", self._roll)

    def _emit(self, event, payload=None, **kwargs):
        self.sent.append((event, payload))
        if event == "new_log":
            self.lines.append(str((payload or {}).get("message")))

    def _roll(self, command):
        faces = int(command.removeprefix("1d"))
        self.asked.append(faces)
        value = self.dice.pop(0) if self.dice else faces
        assert 1 <= value <= faces, (value, faces)
        return {"total": value, "details": str(value), "breakdown": {}}

    def slot(self, slot_id, actor, data, target, speed=5, index=0):
        self.skills[data["id"]] = data
        self.battle["slots"][slot_id] = {
            "slot_id": slot_id, "actor_id": actor, "team": self.chars[actor]["type"], "index_in_actor": index,
            "initiative": speed, "disabled": False, "locked_target": False}
        self.battle["timeline"].append(slot_id)
        self.battle["intents"][slot_id] = {
            "slot_id": slot_id, "actor_id": actor, "skill_id": data["id"], "committed": True, "committed_at": 1,
            "target": {"type": "single_slot", "slot_id": target}, "tags": {}}
        return self

    def mass(self, slot_id, actor, data, kind="individual", speed=5):
        """敵全員を狙う枠。コストは、実際の流れと同じく解決開始時に払い終えたものとする。"""
        self.slot(slot_id, actor, data, None, speed)
        self.battle["intents"][slot_id].update(
            target={"type": f"mass_{kind}", "slot_id": None}, tags={"mass_type": f"mass_{kind}"},
            cost_consumed_at_resolve_start=True)
        self.battle["phase"] = "resolve_mass"
        return self

    def run(self, *dice):
        self.dice = list(dice)
        core.run_select_resolve_auto(ROOM, "battle_test")
        return self

    @property
    def steps(self):
        return self.battle["resolve"]["trace"]

    def events(self, kind, step=0):
        return [event for event in self.steps[step]["exchange"]["events"] if event["type"] == kind]

    def damage(self, step=0):
        return [(event["target"], event["source"], event["amount"]) for event in self.events("damage", step)]

    def value(self, char_id, name):
        return next((row["value"] for row in self.chars[char_id]["states"] if row["name"] == name), 0)

    def hp(self, *ids):
        found = [self.chars[char_id]["hp"] for char_id in ids or self.chars]
        return found[0] if len(found) == 1 else found
