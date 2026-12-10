"""Merchant stock, transactions, and the participant view."""

from random import Random

from manager.hollow import relics, shards
from manager.hollow.floor_events import recover_party
from manager.hollow.runtime import available, get_reward, relic_card

MERCHANT_NAME = "灯を提げた先人"
MERCHANT_TEXT = "灯りの下に淵遺物が並んでいる。"


def _stock(run, rerolls):
    layout = run["map"]
    area = get_reward("hollow_map", layout["map_id"]) or {}
    rng = Random(f"{run['seed']}:shop:{run['floor']}:{layout['current']}:{rerolls}")
    definitions = available("relic")
    weights = relics.reward_rank_weights(layout["tier"], "elite")
    keys = relics.draw_candidates(definitions, area.get("category_weights", {}), weights, rng)
    return [{"relic_id": key, "price": shards.RELIC_PRICES[definitions[key]["rank"] - 1], "sold": False}
            for key in keys]


def open_shop(run):
    return {"type": "merchant", "resolved": False, "name": MERCHANT_NAME, "text": MERCHANT_TEXT,
            "shop": {"stock": _stock(run, 0), "rest_bought": False, "rerolls": 0}}


def pending_shop(event):
    return event.get("shop") if not event.get("resolved") else None


def _sell_price(definition):
    return shards.RELIC_PRICES[definition["rank"] - 1] // shards.SELL_DIVISOR


def _reroll_price(shop):
    return shards.REROLL_PRICE_STEP * (shop["rerolls"] + 1)


def project_shop(run):
    if run.get("status") == "in_progress" and (shop := pending_shop(run.get("current_event") or {})):
        shop["stock"] = [
            {**offer, "card": relic_card(definition)}
            for offer in shop["stock"] if relics.is_normal_relic(definition := get_reward("relic", offer["relic_id"]))
        ]
        shop.update(rest_price=shards.REST_PRICE, reroll_price=_reroll_price(shop),
                    sell_prices={key: _sell_price(definition) for key in run["relics"]
                                 if (definition := get_reward("relic", key)) is not None})


def transact(state, run, shop, action, relic_id, rerolls):
    if action in ("buy", "reroll") and (type(rerolls) is not int or rerolls != shop["rerolls"]):
        raise ValueError("今の品ぞろえを確認してください")
    balance_before = run["shards"]
    match action:
        case "buy":
            offer = next((row for row in shop["stock"] if row["relic_id"] == relic_id), None)
            if offer is None or offer["sold"]:
                raise ValueError("売約済みでない品を指定してください")
            definition = get_reward("relic", relic_id)
            if not relics.is_normal_relic(definition):
                raise ValueError("この品の淵遺物がありません")
            shards.require_balance(run, offer["price"])
            load_before = run["mana_load"]
            result = relics.acquire(run, relic_id, definition)
            run["shards"] -= offer["price"]
            offer["sold"] = True
            detail = "を買い汎用素材を得た" if result["material"] else "を買った"
            rank = "ⅠⅡⅢⅣⅤ"[definition["rank"] - 1]
            return (f"{definition['name']} {rank} {detail}"
                    f"（核片 {balance_before}→{run['shards']}、魔力負荷 {load_before}→{run['mana_load']}）")
        case "rest":
            if shop["rest_bought"]:
                raise ValueError("この店ではすでに休息しました")
            shards.require_balance(run, shards.REST_PRICE)
            recover_party(state, run, shards.REST_RECOVERY_PERCENT, shards.REST_RECOVERY_PERCENT)
            run["shards"] -= shards.REST_PRICE
            shop["rest_bought"] = True
            detail = "休息した"
        case "reroll":
            cost = _reroll_price(shop)
            shards.require_balance(run, cost)
            stock = _stock(run, rerolls + 1)
            run["shards"] -= cost
            shop.update(stock=stock, rerolls=rerolls + 1)
            run.pop("pins", None)
            detail = "品ぞろえを引き直した"
        case "sell":
            if relic_id not in run["relics"] or (definition := get_reward("relic", relic_id)) is None:
                raise ValueError("売る淵遺物を所持品から指定してください")
            run["relics"].remove(relic_id)
            run["shards"] += _sell_price(definition)
            detail = f"{definition['name']} を売った"
        case _:
            raise ValueError("店の操作を指定してください")
    return f"{detail}（核片 {balance_before}→{run['shards']}）"
