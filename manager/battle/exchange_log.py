"""解決の記録1段を、戦闘ログの1件（本文と、詳細の窓に出す内容）にする（B03 付録A-4）。"""
import re
from html import escape

from extensions import all_skill_data
from manager.battle.skill_names import skill_name_from_commands

KINDS = {"clash": "マッチ", "one_sided": "一方攻撃", "fizzle": "不発", "mass_individual": "広域個別", "mass_summation": "広域合算"}
SOURCES = {"normal": "", "fissure": "亀裂 ", "thorns": "荊棘 ", "rupture": "破裂 "}
REASONS = {
    "target_unplaced": "対象がいない", "invalid_target": "対象がいない", "attacker_unplaced": "使う人が盤面にいない",
    "attacker_confusion": "混乱で動けない", "attacker_immobilized": "行動不能",
    "defense_evade_fizzle": "防御と回避の組み合わせ", "evade_evade_fizzle": "回避どうし", "defense_defense_fizzle": "防御どうし",
}
_VALUE_CHANGE = re.compile(r"\([^()]*\) -> \([^()]*\)")  # 増減は、記録の値から書くので使わない


def step_log(step, state):
    """［本文（行は <br> で区切る）, 詳細］。宣言していない枠の不発は None。"""
    chars = {row.get("id"): row for row in state.get("characters") or []}
    slots = (state.get("battle_state") or {}).get("slots") or {}
    payload, exchange = step.get("outcome_payload") or {}, step.get("exchange") or {}
    if step["kind"] == "fizzle" and not payload.get("skill_id"):
        return None

    def name(actor_id):
        return (chars.get(actor_id) or {}).get("name") or str(actor_id or "対象なし")

    def side(role, skill_id, skill):
        actor_id = step.get(f"{role}_actor_id")
        data = all_skill_data.get(skill_id) or {}
        return {
            "name": name(actor_id), "skill_id": skill_id,
            "skill_name": skill_id and (skill_name_from_commands(chars.get(actor_id), skill_id)
                                        or data.get("デフォルト名称") or data.get("name") or step.get(f"{role}_skill_name") or skill_id),
            "speed": (slots.get(step.get(f"{role}_slot_id")) or {}).get("initiative"),
            **{key: skill.get(key) for key in ("base", "dice", "match_power") if key in skill},
        }

    waited = next((event["skill"] for event in exchange.get("events", ()) if event["type"] == "wait"), None)
    attacker = side("attacker", payload.get("skill_id"), exchange.get("attacker") or {})
    defender = side("defender", step.get("defender_skill_id"), exchange.get("defender") or waited or {})
    rows = [_headline(step, attacker, defender, exchange, name), *_events(exchange, attacker, defender, name)]
    applied = step.get("applied") or {}
    statuses = [(row, row["name"].removeprefix("buff:")) for row in applied.get("statuses") or ()]
    rows += [f"{name(row['target_id'])} {label} {row['before']} → {row['after']}" for row, label in statuses]
    rows += [f"発動　{row['name']}（{name(row['target_id'])}）" for row in applied.get("fired_effects") or () if row["kind"] == "effect"]
    # 増減として書いたバフの、付与の知らせは繰り返さない。
    told = tuple(f"[{label}" for row, label in statuses if label != row["name"])
    notes = (re.sub("<[^>]+>", "", str(line)) for line in (payload.get("delegate_summary") or {}).get("logs") or ())
    rows += [line for line in notes if not _VALUE_CHANGE.search(line) and not line.startswith(told)]
    detail = {"kind_label": KINDS[step["kind"]], "outcome": step["outcome"], "attacker": attacker, "defender": defender}
    return "<br>".join(escape(row) for row in dict.fromkeys(rows)), detail


def _headline(step, attacker, defender, exchange, name):
    own = f"{attacker['name']}「{attacker['skill_name']}」"
    if exchange.get("defender"):
        winner = {"attacker_win": attacker, "defender_win": defender}.get(step["outcome"])
        text = f"{own} 対 {defender['name']}「{defender['skill_name']}」 → {winner['name'] + ' の勝利' if winner else '引き分け'}"
    else:
        text = f"{own} → {defender['name']}"
    lost = {}
    for event in exchange.get("events", ()):
        if event["type"] == "damage":
            lost[event["target"]] = lost.get(event["target"], 0) + event["amount"] - event["absorbed"]
    total = "、".join(f"{name(key)} {value}" for key, value in lost.items())
    reason = REASONS.get(step.get("notes"), "使えない状態") if step["kind"] == "fizzle" else ""
    return f"[{KINDS[step['kind']]}] {text}" + (f"／ダメージ {total}" if total else "") + (f"／{reason}" if reason else "")


def _events(exchange, attacker, defender, name):
    """出来事を1行ずつにする。衝突と打の間に起きた増減は、その行の続きに書く。"""
    rows, clashes, blows = [], 0, 0
    sides = {"attacker": attacker, "defender": defender}
    for event in exchange.get("events", ()):
        kind = event["type"]
        if kind == "clash":
            clashes += 1
            result = f"{sides[event['winner']]['name']} の勝ち" if event["winner"] else "相打ち"
            rows.append([f"衝突{clashes}　{event['power'][0]} 対 {event['power'][1]}　{result}"])
        elif kind == "blow":
            blows += 1
            mark = "（強硬）" if event["restored"] else "（再使用）" if event["reused"] else ""
            rows.append([f"{blows}打目　威力{event['power']}{mark}　"])
        elif kind == "wait":
            rows.append([f"{sides[event['side']]['name']} が「{sides[event['side']]['skill_name']}」で応じる"])
        text = _change(event, name)
        if text:
            if not rows:
                rows.append([""])
            rows[-1].append(text)
    return [_join(row) for row in rows]


def _join(row):
    head, *changes = row
    gap = "　" if head and not head.endswith("　") and changes else ""
    text = head + gap
    for number, change in enumerate(changes):
        # 同じ人が続けて受けた分は、名前を繰り返さない。
        who, what = change
        same = number and changes[number - 1][0] == who and who
        text += ("、" if number else "") + (what if same else who + what)
    return text


def _change(event, name):
    kind = event["type"]
    if kind == "damage":
        barrier = f"（バリア {event['absorbed']}）" if event["absorbed"] else ""
        return f"{name(event['target'])} に ", f"{SOURCES.get(event['source'], '追加 ')}{event['amount'] - event['absorbed']}{barrier}"
    if kind == "heal":
        return f"{name(event['target'])} が ", f"{event['amount']} 回復"
    if kind == "barrier" and event["amount"] > 0:
        return f"{name(event['target'])} に ", f"バリア {event['amount']}"
    if kind == "evade":
        return "", f"回避 {event['power']} {'成功' if event['evaded'] else '失敗'}"
    return None
