"""Prices and payouts for the expedition currency."""

BATTLE_BASE = 10
BATTLE_PER_TIER = 5
BATTLE_MULTIPLIERS = {"battle": 1, "elite": 2, "boss": 4}
SKIP_MULTIPLIER = 2
RELIC_PRICES = (30, 50, 80, 120, 170)
SELL_DIVISOR = 3
REST_PRICE = 25
REST_RECOVERY_PERCENT = 30
REROLL_PRICE_STEP = 10
WISH_PRICE = 40


def battle_amount(tier, kind):
    return (tier * BATTLE_PER_TIER + BATTLE_BASE) * BATTLE_MULTIPLIERS[kind]


def require_balance(run, cost):
    if run["shards"] < cost:
        raise ValueError(f"核片が足りません（必要 {cost}、所持 {run['shards']}）")


def gain_message(value, balance):
    return f"核片 +{value}（所持 {balance}）"
