"""スキルの再使用（USE_SKILL_AGAIN）の枠を、使った枠の直後に足す。"""
import time

from manager.labels import normalize_buff_name

MAX_CHAIN = 20


def _count(buff):
    return int(buff.get("count", (buff.get("data") or {}).get("count", 0)) or 0)


def _pay_stacks(actor, costs):
    """再使用に要るスタックを払う。1つでも足りなければ何も減らさず False。"""
    buffs = actor.get("special_buffs") or []
    plan = []
    for cost in costs:
        left, name = cost["value"], cost["buff_name"]
        for buff in buffs:
            same = normalize_buff_name(buff.get("name")) == normalize_buff_name(name) or name == (
                buff.get("buff_id") or (buff.get("data") or {}).get("buff_id"))
            if same and left and int(buff.get("delay") or 0) <= 0 and _count(buff) > 0:
                take = min(left, _count(buff))
                plan.append((buff, take))
                left -= take
        if left:
            return False
    for buff, take in plan:
        buff["count"] = _count(buff) - take
        if isinstance(buff.get("data"), dict):
            buff["data"]["count"] = buff["count"]
    spent = [buff for buff, _ in plan if buff["count"] <= 0]
    actor["special_buffs"] = [buff for buff in buffs if not any(buff is row for row in spent)]
    return True


def reuse_label(intent):
    """段に付ける「元の段-EX」の名前。再使用でなければ None。"""
    if not (intent or {}).get("reuse_virtual"):
        return None
    depth = int(intent["reuse_depth"])
    suffix = "EX" if depth == 1 else f"EX{depth}"
    return "-".join(filter(None, (intent.get("reuse_origin_label"), suffix)))


def schedule_reuse(slots, queue, intents, actor, slot_id, requests, queue_index, origin_label):
    """要求が通れば、同じ技と相手の枠を `queue_index` の次に足して、その枠を返す。"""
    intent = intents[slot_id]
    depth = int(intent.get("reuse_depth") or 0) + 1
    limit = min(MAX_CHAIN, max(int(intent.get("reuse_chain_limit") or 0),
                               *(int(request["max_reuses"]) for request in requests)))
    costs = next((request["stack_reuse_cost"] for request in requests if request.get("stack_reuse_cost")), [])
    if depth > limit or (intent.get("target") or {}).get("type") != "single_slot" or not _pay_stacks(actor, costs):
        return None
    origin = str(intent.get("reuse_origin_slot") or slot_id)
    new_id = f"{origin}__EX{depth}"
    slots[new_id] = {**slots[slot_id], "slot_id": new_id, "disabled": False, "status": "queued_reuse",
                     "virtual_reuse": True, "reuse_origin_slot": origin, "reuse_depth": depth}
    intents[new_id] = {
        "slot_id": new_id, "actor_id": intent.get("actor_id"), "skill_id": intent["skill_id"],
        "target": dict(intent["target"]), "tags": dict(intent.get("tags") or {}),
        "committed": True, "committed_at": int(time.time()), "intent_rev": int(intent.get("intent_rev") or 0) + 1,
        "reuse_virtual": True, "reuse_origin_slot": origin, "reuse_depth": depth, "reuse_chain_limit": limit,
        "reuse_origin_label": str(intent.get("reuse_origin_label") or origin_label or ""),
    }
    queue.insert(queue_index + 1, new_id)
    return new_id
