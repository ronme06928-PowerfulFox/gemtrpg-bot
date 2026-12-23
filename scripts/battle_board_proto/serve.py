"""計画73の試遊。接続を並行して受け付け、模擬戦は一度に一件だけ処理する。"""
import html
import json
import logging
import os
from pathlib import Path
import re
import secrets
import sys
from threading import Lock
import time
import webbrowser
from copy import deepcopy

from werkzeug.wrappers import Request, Response
from werkzeug.exceptions import HTTPException

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
os.environ.update(GEMTRPG_DISABLE_DEFAULT_APP="1", GEMTRPG_SKIP_IMPORT_STARTUP="1", GEMTRPG_DB=":memory:")

from events.battle.redirect_flow import recalculate_redirect_state
from extensions import all_buff_data, all_glossary_data, all_passive_data, all_skill_data
from manager.battle import common_manager, core
from manager.battle.battle_result import estimate_battle_result
from manager.buffs.apply import apply_buff
from manager.buffs.handlers.stat_mod import StatModBuff
from manager.drill.room_odds import calculate_room_odds
from manager.game_logic import calculate_skill_preview, process_battle_start
from manager.sim.battle_runner import _patched_headless_runtime
from manager.sim.preset_loader import empty_room_state_for_presets, load_cached_masters
from manager.status import get_status_value, set_status_value
from manager.units.characters import build_character

logging.disable(logging.INFO)
load_cached_masters()
sessions = {}
battle_lock = Lock()
ROOM = "board-trial"
NAMES = {
    "ally": ["リュカ", "ミレイ", "カイ", "セナ", "ユナ", "ガルド"],
    "enemy": ["遺跡の番兵", "鋼の斥候", "門衛", "追跡兵", "影の射手", "鉄の大盾", "槍兵", "遊撃兵", "衛士", "監視兵"],
}
# 先頭は自動補完にも使える無消費の攻撃。単体指定・MP/FP消費の範囲で編成。
BLADE = "Ps-00 Ps-01 Ps-02 Ps-03 Ps-04 Ps-05 Ps-07 Ps-08".split()
MAGIC = "Ms-00 Ms-01 Ms-02 Ms-03 Ms-04 Ms-05 Ms-06 Ms-07".split()
HAMMER = "Pb-00 Pb-01 Pb-02 Pb-03 Pb-04 Pb-05 Pb-07".split()
SPELL = "Mb-00 Mb-01 Mb-02 Mb-03 Mb-04 Mb-05 Mb-07 Mb-08".split()
GUARD = "D-00 D-01 D-02 D-03 D-04 D-05 D-06".split()


def character(side, i, boss=False):
    ally = side == "ally"
    magic = i % 2
    kits = [BLADE + MAGIC, MAGIC + SPELL, HAMMER + BLADE, SPELL + HAMMER,
            MAGIC + HAMMER, HAMMER + SPELL + BLADE + MAGIC]
    ids = kits[i] + GUARD if ally else (["E-01", "E-03", "E-04"] if magic else ["E-00", "E-02", "E-05"])
    if ally and i == 0:
        ids.append("Pb-14")
    params = {"筋力": 5, "生命力": 6, "体格": 4, "精神力": 5, "敏捷": 7 - i % 3,
              "直感": 4, "経験": 2, "行動回数": 2, "物理補正": 3 - magic, "魔法補正": 2 + magic}
    if boss:
        params["行動回数"] = 4
    unit = dict(name="遺跡の獣王" if boss else NAMES[side][i], hp=240 if boss else 58 - 12 * magic + i, mp=18 + 12 * magic,
                skills=[dict(id=k) for k in ids], passives=["Pa-04"] if ally else [],
                params=[dict(label=k, value=v) for k, v in params.items()],
                behavior=dict(auto_skill=not ally, auto_target=not ally, show_planned=True))
    c = build_character(unit, side, i, masters=all_skill_data)
    c.update(x=i, y=int(ally), kit=ids, boss=boss, art=(1 if ally else 2) + magic * 2)
    return c


def plain(text):
    return re.sub(r"\[\[[^|\]]+\|([^\]]+)\]\]", r"\1", text or "").strip()


def power_preview(state, actor, target, key):
    data = all_skill_data[key]
    context = dict(actor_skill_data=data, characters=state["characters"], battle_state=state["battle_state"])
    preview = calculate_skill_preview(actor, target, data, context=context)
    return [preview["min_damage"], preview["max_damage"]]


def card(state, actor, target, key):
    data = all_skill_data[key]
    rules = json.loads(data["特記処理"] or "{}")
    costs = {entry["type"]: entry["value"] for entry in rules.get("cost", [])}
    low, high = power_preview(state, actor, target, key)
    kind = data["分類"]
    sections = [[label, plain(data[field])] for label, field in
                [("消費", "コスト"), ("効果", "発動時効果"), ("特記", "特記")] if data.get(field)]
    art = {"防御": "盾", "回避": "月", "魔法": "炎"}.get(kind, "双剣" if data["属性"] == "打撃" else "剣")
    return dict(id=key, name=data["デフォルト名称"], category=kind, attribute=data["属性"],
                range=data["距離"], scope="enemy", art=art, min=low, normal=actor["normal_power"][key],
                max=high, cost=costs.get("MP", 0), fp=costs.get("FP", 0),
                effect=" ".join(x for _, x in sections), sections=sections or [["効果", "追加効果なし"]])


def profile(c):
    passive = [[p["name"], k, plain(p["description"])] for k in c["SPassive"]
               if (p := all_passive_data.get(k))]
    buffs = []
    for b in c["special_buffs"]:
        data = all_buff_data.get(b.get("buff_id") or b.get("id"), b)
        amount = f"{b['count']} スタック" if "count" in b else f"残り {b.get('lasting', '―')}"
        buffs.append([data.get("name", "効果"), amount,
                      plain(data.get("description"))])
    return dict(tags=["味方" if c["type"] == "ally" else "敵対者", f"所持技 {len(c['kit'])}"],
                params=[[r["label"], get_status_value(c, r["label"])] for r in c["params"]],
                passive=passive, buff=buffs)


def redirects(bs):
    # 敵AIの宣言を先に、味方を確定順に適用。対象は敵単体の技だけ。
    recalculate_redirect_state(ROOM, bs["battle_id"], bs,
                               ensure_intent_for_slot_fn=lambda b, s: b["intents"].get(s, {}),
                               infer_target_scope_fn=lambda _: "enemy",
                               server_ts_fn=lambda: int(time.time() * 1000))


def snapshot(state, key):
    bs = state["battle_state"]
    redirects(bs)
    slots = bs["slots"]
    chars = {c["id"]: c for c in state["characters"]}
    people, forecasts = [], {}
    for c in chars.values():
        ids = [s for s in bs["timeline"] if slots[s]["actor_id"] == c["id"]]
        if not ids:
            continue
        skills = [card(state, c, {}, k) for k in c["kit"]]
        states = [[s["name"], s["value"]] for s in c["states"] if s["name"] != "FP" and s["value"]]
        locks = {s: slots[s]["locked_by_slot"] for s in ids if slots[s].get("locked_target")}
        people.append(dict(id=c["id"], name=c["name"], side=c["type"], art=c["art"], boss=c["boss"], slots=ids, locks=locks,
                           seat=c["x"], form=c.get("form", ""),
                           speeds={s: slots[s]["initiative"] for s in ids}, skills=skills,
                           hp=c["hp"], max=c["maxHp"], mp=c["mp"], maxMp=c["maxMp"],
                           fp=get_status_value(c, "FP"), states=states, profile=profile(c)))
    for sid, intent in bs["intents"].items():
        if slots[sid]["team"] != "enemy" or not intent.get("committed"):
            continue
        target = intent["target"]["slot_id"]
        forecasts[sid] = dict(target=target, skill=card(state, chars[slots[sid]["actor_id"]],
                              chars[slots[target]["actor_id"]], intent["skill_id"]))
    glossary = {v["display_name"]: plain(v.get("long") or v.get("short"))
                for v in all_glossary_data.values() if v.get("category") == "状態異常"}
    return dict(key=key, round=state["round"], people=people, forecasts=forecasts, glossary=glossary,
                shift=state.get("shift", False))


def prepare_skills(state, chars):
    process_battle_start(None, chars, state=state)
    for c in chars:
        c["normal_power"] = {k: power_preview(state, c, {}, k) for k in c["kit"]}


def shift_events(state):
    """試遊専用のラウンド境界。戦闘の判定と別に記録し、再視聴では実行しない。"""
    chars = state["characters"]
    events = []

    def record(kind, c, line):
        events.append(dict(kind=kind, id=c["id"], line=line))

    if state["round"] == 1:
        # 戦闘不能になると配置座標が消える。交代先は戦闘開始時に記録した席から取る。
        outgoing, x, y = state.pop("reserve_seat")
        kai = next(c for c in chars if c["id"] == outgoing)
        king = next(c for c in chars if c["boss"])
        record("down", kai, "残響でカイが戦闘不能" if kai["hp"] > 0 else "カイが戦闘不能")
        kai["hp"] = 0
        king.update(form="awakened", name="獣王・紅蓮")
        record("phase", king, "獣王が紅蓮の姿に変化")
        guard = character("enemy", 1)
        spirit = character("ally", 3)
        spirit.update(form="spirit", art=4, name="晶霊ルチル")
        reserve = character("ally", 4)
        reserve.update(x=x, y=y)
        chars[chars.index(kai)] = reserve
        chars.extend([guard, spirit])
        arrivals = [guard, spirit, reserve]
        prepare_skills(state, arrivals)
        for c in arrivals:
            set_status_value(c, "FP", 3)
        record("reinforce", guard, "鋼の斥候が増援に到着")
        record("summon", spirit, "晶霊ルチルを召喚")
        record("reserve", reserve, "カイの位置に控えのユナが出撃")
    elif state["round"] == 2:
        spirit = next(c for c in chars if c.get("form") == "spirit")
        chars.remove(spirit)
        record("vanish", spirit, "晶霊ルチルの召喚が終了")
    return events


def new(request):
    size = request.json.get("size")
    encounters = {"boss": 1, "escort": 3, "outnumbered": 6, "swarm": 10}
    if type(size) is int and size in (1, 2, 3, 4, 6):
        allies = enemies = size
    elif size == "shift":
        allies, enemies = 3, 1
    elif isinstance(size, str) and size in encounters:
        allies, enemies = 4, encounters[size]
    else:
        return {"error": "編成を選んでください"}, 400
    key = secrets.token_hex(16)
    state = empty_room_state_for_presets()
    state["shift"] = size == "shift"
    chars = state["characters"] = [
        character(side, i, side == "enemy" and i == 0 and size in ("boss", "escort", "shift"))
        for i in range(max(allies, enemies))
        for side, count in (("ally", allies), ("enemy", enemies)) if i < count
    ]
    with _patched_headless_runtime(ROOM, state, "random"):
        prepare_skills(state, chars)
        common_manager.process_round_start(ROOM, "simulator")
        if state["shift"]:
            kai = next(c for c in chars if c["type"] == "ally" and c["x"] == 2)
            state["reserve_seat"] = (kai["id"], kai["x"], kai["y"])
            kai["hp"] = 5
        for c in chars:
            set_status_value(c, "FP", 3)
        set_status_value(chars[1], "出血", 3)
        set_status_value(chars[1], "破裂", 2)
        StatModBuff(all_buff_data["Bu-00"]).apply(chars[0], {})
        apply_buff(chars[0], "蓄力", 3, 0, count=6)
        data = snapshot(state, key)
    if len(sessions) >= 12:
        del sessions[next(iter(sessions))]
    sessions[key] = state
    return data


def commit(state, actions, *, partial=False):
    bs = state["battle_state"]
    slots = bs["slots"]
    pending = {k for k, slot in slots.items() if slot["team"] == "ally"}
    chars = {c["id"]: c for c in state["characters"]}
    left = {k: {"MP": c["mp"], "FP": get_status_value(c, "FP")} for k, c in chars.items()}
    now = int(time.time() * 1000)
    if not isinstance(actions, list):
        return "宣言を確認してください"
    for i, action in enumerate(actions):
        if not isinstance(action, dict) or not all(isinstance(action.get(k), str) for k in ("slot", "target", "skill")):
            return "宣言を確認してください"
        sid, target, skill = (action.get(k) for k in ("slot", "target", "skill"))
        if sid not in pending or slots.get(target, {}).get("team") != "enemy":
            return "速度と対象を確認してください"
        pending.remove(sid)
        if slots[sid].get("locked_target") and slots[sid]["locked_by_slot"] != target:
            return "引き寄せられた対象を確認してください"
        actor = slots[sid]["actor_id"]
        if skill not in chars[actor]["kit"]:
            return "未所持の技です"
        for cost in json.loads(all_skill_data[skill]["特記処理"] or "{}").get("cost", []):
            key = cost["type"]
            left[actor][key] -= cost["value"]
            if left[actor][key] < 0:
                return chars[actor]["name"] + "の" + key + "が不足しています"
        bs["intents"][sid] = dict(slot_id=sid, actor_id=actor, skill_id=skill,
                                  target=dict(type="single_slot", slot_id=target),
                                  tags=dict(instant=False, mass_type=None, no_redirect=False),
                                  committed=True, committed_at=now + i, intent_rev=i + 2,
                                  committed_by="試遊")
    if pending and not partial:
        return "未宣言の速度があります"
    redirects(bs)


def odds(request):
    body = request.json
    key = body.get("key")
    state = deepcopy(sessions.get(key)) if isinstance(key, str) else None
    if not state or body.get("round") != state["round"]:
        return {"error": "試遊が更新されました"}, 409
    slots = state["battle_state"]["slots"]
    source, target = body.get("source"), body.get("target")
    if not all(isinstance(s, str) and slots.get(s, {}).get("team") == team
               for s, team in [(source, "ally"), (target, "enemy")]):
        return {"error": "速度と対象を確認してください"}, 400
    actor = next(c for c in state["characters"] if c["id"] == slots[source]["actor_id"])
    candidates = body.get("candidates")
    if (not isinstance(candidates, list) or not 1 <= len(candidates) <= 25
            or not all(isinstance(k, str) and k in actor["kit"] for k in candidates)):
        return {"error": "技を確認してください"}, 400
    if slots[source].get("locked_target") and slots[source].get("locked_by_slot") != target:
        return {"odds": {}}
    with _patched_headless_runtime(ROOM, state, "random"):
        error = commit(state, body.get("actions"), partial=True)
        if error:
            return {"error": error}, 400
        chars = {c["id"]: c for c in state["characters"]}
        enemy = chars[slots[target]["actor_id"]]
        intent = state["battle_state"]["intents"][target]
        aim = body.get("opponentTarget", intent["target"]["slot_id"])
        if not isinstance(aim, str) or slots.get(aim, {}).get("team") != "ally":
            return {"error": "敵の対象を確認してください"}, 400
        opponent = power_preview(state, enemy, chars[slots[aim]["actor_id"]], intent["skill_id"])
        powers = {k: power_preview(state, actor, enemy, k) for k in candidates}
        rows = calculate_room_odds(state, source, target, candidates)
    return {"powers": powers, "opponent": opponent,
            "odds": {k: dict(advantage=r["advantage"], has_excluded_effects=r["has_excluded_effects"])
                     for k, r in rows.items()}}


def resources(c):
    return [c["hp"], c["mp"], get_status_value(c, "FP")]


def film_entry(step, intents, slots):
    solo = step["kind"] == "one_sided"
    if not solo and step["kind"] != "clash":
        return None
    rolls = step.get("rolls") or {}
    ids = [step.get("attacker_slot_id"), step.get("defender_slot_id")]
    pair = [step.get("attacker_actor_id"), step.get("defender_actor_id") or step.get("target_actor_id")]
    if not all(pair) or any(s not in intents for s in ids[:1 if solo else 2]):
        return None
    skills, powers, speeds, kinds = [], [], [], []
    for i, sid in enumerate(ids):
        if i and solo:
            skills.append(None)
            speeds.append(None)
            powers.append(None)
            break
        skill = all_skill_data[intents[sid]["skill_id"]]
        suffix = "" if solo else ("_a", "_b")[i]
        powers.append(rolls.get("base_damage" if solo else "power" + suffix))
        speeds.append(slots[sid]["initiative"])
        kinds.append(skill["分類"])
        skills.append([skill["デフォルト名称"], rolls.get("min_damage" + suffix), rolls.get("max_damage" + suffix)])
    if powers[0] is None or (not solo and powers[1] is None):
        return None
    defenses = [i for i, k in enumerate(kinds) if k in ("防御", "回避")]
    if len(defenses) == len(kinds):
        return None
    lead = 1 - defenses[0] if defenses else 0
    winner = {"attacker_win": 0, "defender_win": 1}.get(step["outcome"])
    kind = "solo" if solo else "draw" if winner is None else None
    if defenses:
        kind = "guard" if "防御" in kinds else "evade"
    damage = sum(max(0, d.get("hp", 0)) for d in step["applied"]["damage"]
                 if winner is not None and d.get("target_id") == pair[1 - winner])
    return dict(pair=pair, lead=pair[lead], winner=pair[winner] if winner is not None else None,
                kind=kind, slots=speeds, skills=skills, powers=powers, damage=damage)


def resolve(request):
    key = request.json.get("key")
    state = deepcopy(sessions.get(key)) if isinstance(key, str) else None
    if not state or request.json.get("round") != state["round"]:
        return {"error": "試遊が更新されました。やり直してください"}, 409
    with _patched_headless_runtime(ROOM, state, "random"):
        error = commit(state, request.json.get("actions", []))
        if error:
            return {"error": error}, 400
        bs = state["battle_state"]
        chars = state["characters"]
        before = [(c, c["name"], resources(c)) for c in chars]
        intents, slots = deepcopy(bs["intents"]), deepcopy(bs["slots"])
        bs["phase"] = "resolve_mass"
        core.run_select_resolve_auto(ROOM, bs["battle_id"])
        steps = []
        for step in bs["resolve"]["trace"]:
            lines = [html.unescape(re.sub("<[^>]+>", "", line.replace("<br>", "　")))
                     for line in step.get("lines", []) if not line.startswith("tie_break:")]
            steps.append(dict(kind=step["kind"], lines=lines, film=film_entry(step, intents, slots)))
        common_manager.process_full_round_end(ROOM, "simulator")
        events = shift_events(state) if state["shift"] else []
        changes = [dict(name=name, before=b, after=resources(c)) for c, name, b in before]
        result = estimate_battle_result(state)
        following = None
        if result == "in_progress":
            common_manager.process_round_start(ROOM, "simulator")
            following = snapshot(state, key)
            sessions[key] = state
        else:
            del sessions[key]
    return dict(steps=steps, changes=changes, result=result, next=following, events=events)


# Flask のアプリコンテキストを作らず、模擬戦のメモリ上のマスターだけを参照する。
@Request.application
def app(request):
    request.max_content_length = 16384
    request.trusted_hosts = ["127.0.0.1", "localhost"]
    try:
        if request.host.split(":")[0] not in request.trusted_hosts:
            return Response(status=403)
        if request.method == "GET" and request.path == "/":
            page = ROOT / "_local/battle_board_proto/play.html"
            return Response(page.read_bytes(), mimetype="text/html", headers={"Cache-Control": "no-store"})
        routes = {"/new": new, "/resolve": resolve, "/odds": odds}
        if request.method != "POST" or request.path not in routes:
            return Response(status=404)
        if not request.is_json or not isinstance(request.json, dict):
            return Response(status=400)
        with battle_lock:
            result = routes[request.path](request)
        data, status = result if isinstance(result, tuple) else (result, 200)
        return Response(json.dumps(data, ensure_ascii=False), status=status, mimetype="application/json")
    except HTTPException as error:
        return error


if __name__ == "__main__":
    from werkzeug.serving import make_server

    server = make_server("127.0.0.1", 8773, app, threaded=True)
    url = "http://127.0.0.1:8773/"
    print(url, flush=True)
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)
    server.serve_forever()
