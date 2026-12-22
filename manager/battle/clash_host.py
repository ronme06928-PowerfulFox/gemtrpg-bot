"""複数ダイスの計算（clash_engine）とアプリをつなぐ。HP・状態・スキルの効果を実際に動かす側。

1段の順序と1打の処理は、計画74 §6「アプリへの接続」を参照。
"""
from dataclasses import dataclass, field
from typing import Callable, NamedTuple

from manager.battle import barrier
from manager.battle.clash_engine import Log, Reaction, prepare, resolve
from manager.battle.condition_eval import check_condition
from manager.battle.damage_context import build_damage_context
from manager.battle.duel_log_utils import _extract_skill_id_from_data, format_duel_result_lines
from manager.battle.effect_presentation import start_step_effects
from manager.battle.field_effects import get_stage_damage_dealt_mod
from manager.battle.match_losses import record_match_loss, reduce_match_loss_damage
from manager.battle.origin_effects import get_effective_origin_id
from manager.battle.runtime_actions import format_skill_display_from_command
from manager.battle.skill_rules import (
    _extract_rule_data_from_skill, _is_feint_skill, _resolve_skill_category, _resolve_skill_role, _skill_deals_damage,
)
from manager.battle.system_skills import is_auto_defense_skill_data, queue_selected_power_recovery
from manager.battle.timed_buffs import (
    collect_timed_buff_logs, confirm_hit, log_timed_buff_effect, on_damage_context, records_hit_targets,
)
from manager.buffs.stats import clear_newly_applied_flags
from manager.granted_skills.service import consume_granted_skill_use
from manager.constants import DamageSource, THORNS_DAMAGE_CATS
from manager.room_manager import broadcast_log, collect_clash_logs

FEAR, FISSURE, THORNS, TANGLE = "戦慄", "亀裂", "荊棘", "荊棘重絡"
ENGINE_ROLES = {"attack": "attack", "defense": "guard", "evade": "evade"}
COUNTER_STONE_ORIGIN = 8  # ギァン・バルフ「反撃の石」

# テストの差し替えが効くように、core が呼び出しのたびに自分の関数を入れる。
DEPENDENCIES = (
    "calculate_skill_preview", "process_skill_effects", "compute_damage_multipliers", "build_power_result_snapshot",
    "roll_dice", "get_status_value", "_update_char_stat", "_record_used_skill_for_actor", "_snapshot_for_outcome",
    "_diff_snapshot", "_apply_effect_changes_like_duel", "process_on_damage_buffs", "process_on_hit_buffs",
)
calculate_skill_preview = process_skill_effects = compute_damage_multipliers = build_power_result_snapshot = None
roll_dice = get_status_value = _update_char_stat = _record_used_skill_for_actor = _snapshot_for_outcome = None
_diff_snapshot = _apply_effect_changes_like_duel = process_on_damage_buffs = process_on_hit_buffs = None


class Choice(NamedTuple):
    """一方攻撃に反応する枠。`saved` は再回避で引き継ぐダイスの状態。"""

    source: str
    slot: object
    skill: dict
    saved: dict = None


@dataclass(eq=False)
class MassUse:
    """広域の1回の使用。対象ごとの段が分け合うものを持つ。`more()` は、狙う相手がまだ残っているか。"""

    kind: str
    more: Callable
    opened: bool = False
    fired: dict = field(default_factory=dict)
    bonus: tuple = (0, 0)  # 使用時効果で得た自分の威力補正
    fear: tuple = None
    spent: dict = field(default_factory=dict)


@dataclass(eq=False)
class Use:
    """1回のスキル使用。`fired` は、技とバフの効果の行ごとの発動回数。"""

    char: dict
    data: dict
    slot: object = None
    again: bool = False
    mass: MassUse = None
    fired: dict = field(default_factory=dict)
    skill: object = None
    preview: dict = field(default_factory=dict)

    def __post_init__(self):
        self.id = self.char["id"]
        self.role = ENGINE_ROLES[_resolve_skill_role(self.data)]
        self.rule = _extract_rule_data_from_skill(self.data)
        self.effects = self.rule.get("effects") or []
        self.deals_damage = _skill_deals_damage(self.data)


def prepare_skill(actor_id, data, spec, fear):
    """スキルのデータと `dice_spec` から、計算に渡す技を作る。見込みも同じものを使う。"""
    return prepare(actor_id, ENGINE_ROLES[_resolve_skill_role(data)], **spec,
                   hard=_extract_rule_data_from_skill(data).get("hard_dice") or (), curb=_is_feint_skill(data), fear=fear)


def blow_damage(power, rates, outgoing=0):
    """本体の1打のダメージ。`outgoing` は、この打にだけ加える与ダメージ増減（％）。"""
    return int(max(0, power) * max(0, rates["outgoing"] + outgoing / 100) * rates["incoming"] + 1e-9)


def _aims_at_target(effect):
    return (effect.get("target") or "target") == "target" and effect.get("target_select") != "RANDOM"


@records_hit_targets
def resolve_exchange(room, state, attacker_char, defender_char, attacker_skill, defender_skill=None, *,
                     pay=True, reactions=None, opposed_skill=None, mass=None):
    """1段を解決し、要約と勝敗を返す。

    `defender_skill` は宣言どおりに対決する技。`reactions(char, evade_only)` は一方攻撃に反応する枠を返す。
    `opposed_skill` は対決しない相手が宣言していた技で、効果の条件だけが見る。
    `mass` は広域の技が対象をまたいで分け合うもの。
    """
    if not attacker_char or not defender_char or not attacker_skill:
        return {"ok": False, "reason": "missing_actor_or_skill"}
    host = _Host(room, state, attacker_char, defender_char, reactions, opposed_skill, mass)
    with collect_clash_logs(room) as effect_logs, collect_timed_buff_logs() as timed_logs:
        exchange = host.run(attacker_skill, defender_skill, pay)
    log_timed_buff_effect(room, timed_logs)
    clear_newly_applied_flags(state)
    return host.result(exchange, effect_logs)


class _Host:
    def __init__(self, room, state, attacker, defender, reactions, opposed_skill, mass):
        self.room, self.game = room, state
        self.mass = mass
        self.attacker, self.defender = attacker, defender
        self.reactions = reactions
        self.opposed_skill = opposed_skill
        self.chars = {char["id"]: char for char in (*state.get("characters", []), attacker, defender)}
        self.uses, self.attacks = {}, {}  # 計算部分の技 → 使用、人 → 攻撃技の使用
        self.pair = [None, None]
        self.matched = False
        self.unopposed = False
        self.losses = {}  # 敗者 → (勝者の使用, 敗者の使用)
        self.fear, self.spent = {}, mass.spent if mass else {}
        self.lost = {}  # この打で減ったHP
        self.cost = {"hp": 0, "mp": 0, "fp": 0}
        self.logs, self.reuses, self.reacted = [], [], []
        self.evading = None
        self.reuse_die = False
        self.reacting = False
        self.normal_total = 0
        self.first_reaction = None
        self.fired_effects = start_step_effects(attacker, defender)
        self.told = 0  # 解決記録へ書いた fired_effects の数
        self.before = [_snapshot_for_outcome(char) for char in (attacker, defender)]
        self.seen = {}
        self.log = Log()

    # ---- 1段の流れ ----
    def run(self, attacker_skill, defender_skill, pay):
        attacker = Use(self.attacker, attacker_skill, mass=self.mass, fired=self.mass.fired if self.mass else {})
        if defender_skill:
            opponent = Use(self.defender, defender_skill)
        else:
            opponent = self.first_reaction = self.choose(self.defender, evade_only=False)
        self.pair = [attacker, opponent]
        self.matched = bool(opponent) and opponent.role != "evade"
        self.unopposed = opponent is None
        self.open([(attacker, self.defender, pay)] + ([(opponent, self.attacker, True)] if opponent else []))
        self.seen = {char_id: self.view(char) for char_id, char in self.chars.items()}
        self.told = len(self.fired_effects)
        return resolve(attacker.skill, self.defender["id"], opponent.skill if defender_skill else None,
                       roll=lambda faces: int(roll_dice(f"1d{faces}")["total"]), host=self,
                       summation=bool(self.mass) and self.mass.kind == "mass_summation")

    def open(self, uses):
        """コスト、使用時効果、威力の確定。再回避は最初の使用で済んでいる。

        広域の2人目からは、対象に掛ける使用時効果だけを動かす。
        """
        fresh = [row for row in uses if not row[0].again]
        for use, _, pay in fresh:
            if not (use.mass and use.mass.opened):
                self.pay(use, pay)
        for char in {id(char): char for use, target, _ in fresh for char in (use.char, target)}.values():
            char["_base_power_bonus"] = char["_match_power_bonus"] = 0
        for use, _, _ in fresh:
            if use.mass:
                use.char["_base_power_bonus"], use.char["_match_power_bonus"] = use.mass.bonus
        for timing in ("PRE_MATCH", "BEFORE_POWER_ROLL"):
            for use, target, _ in fresh:
                if use.mass and use.mass.opened:
                    self.run_effects(timing, use, target, list(filter(_aims_at_target, use.effects)),
                                     skip=("skip_builtin_effects", "skip_timed_buffs"))
                else:
                    self.run_effects(timing, use, target)
        for use, target, _ in fresh:
            if use.mass:
                use.mass.bonus = use.char["_base_power_bonus"], use.char["_match_power_bonus"]
            self.set_power(use, target)
            if use.mass:
                use.mass.opened = True

    def pay(self, use, pay):
        from manager.battle.duel_solver import _consume_duel_skill_cost

        skill_id = _extract_skill_id_from_data(use.data)
        _record_used_skill_for_actor(use.char, skill_id)
        if pay:
            for name, value in _consume_duel_skill_cost(self.room, use.char, use.data).items():
                self.cost[name] += value
            if skill_id:
                consume_granted_skill_use(use.char, skill_id)

    def set_power(self, use, target):
        use.preview = calculate_skill_preview(use.char, target, use.data, context=self.context()) or {}
        fear, before = (use.mass and use.mass.fear) or (self.get(use.char, FEAR), self.spent.get(use.id, 0))
        if use.mass:
            use.mass.fear = fear, before
        use.skill = prepare_skill(use.id, use.data, use.preview["dice_spec"], fear)
        self.fear[use.skill] = fear, before
        self.register(use)
        if is_auto_defense_skill_data(use.data):
            queue_selected_power_recovery(
                use.char, (use.preview.get("power_breakdown") or {}).get("selected_power_param"))

    def register(self, use):
        self.uses[use.skill] = use
        if use.role == "attack":
            self.attacks[use.id] = use

    def choose(self, char, evade_only):
        choice = self.reactions(char, evade_only) if self.reactions else None
        if not choice:
            return None
        use = Use(char, choice.skill, slot=choice.slot, again=choice.source == "again")
        self.reacted.append(choice.slot)
        if use.again:
            saved = choice.saved
            use.fired = dict(saved["fired"])
            use.skill = prepare(use.id, use.role, base=saved["base"], dice=saved["dice"])
            use.skill.live = list(saved["live"])
            self.register(use)
        return use

    # ---- 値の読み書きと記録 ----
    @staticmethod
    def get(char, name):
        return int(get_status_value(char, name) or 0)

    def view(self, char):
        states = {row["name"]: row.get("value") for row in char.get("states") or [] if row.get("name")}
        names = [name for name in dict.fromkeys((*states, FISSURE, "FP", "MP")) if name != barrier.BARRIER]
        values = {name: self.get(char, name) for name in names}
        return {"hp": int(char.get("hp", 0)), "barrier": barrier.amount(char),
                "states": {name: value for name, value in values.items() if value}}

    def put(self, char, name, value, label):
        _update_char_stat(self.room, char, name, max(0, value), username=label)
        self.sync()

    def sync(self):
        """前回からの変化を、解決記録の出来事にする。"""
        for index in range(self.told, len(self.fired_effects)):
            self.log.add("effect", index=index)
        self.told = len(self.fired_effects)
        for char in self.game.get("characters", []):
            old, now = self.seen.get(char["id"]), self.view(char)
            self.chars[char["id"]] = char
            self.seen[char["id"]] = now
            if old is None or old == now:
                continue
            lost, absorbed = old["hp"] - now["hp"], old["barrier"] - now["barrier"]
            if absorbed < 0:
                self.log.barrier(char["id"], -absorbed, now["barrier"])
            if lost > 0 or absorbed > 0:
                absorbed = max(0, absorbed)
                self.log.damage(char["id"], "extra", max(0, lost) + absorbed, absorbed, now["hp"], now["barrier"])
                self.lost[char["id"]] = self.lost.get(char["id"], 0) + max(0, lost)
            if lost < 0:
                self.log.add("heal", target=char["id"], amount=-lost, hp_after=now["hp"])
            for name in dict.fromkeys((*old["states"], *now["states"])):
                value = now["states"].get(name, 0)
                if value != old["states"].get(name, 0):
                    self.log.status(char["id"], name, value)

    def hurt(self, char, source, amount, label, kind, use=None):
        """1回のダメージ。バリアが先に受け、HPが減れば双方の技の「HPが減った時」を動かす。"""
        amount = max(0, int(amount))
        self.sync()
        hp, shield = int(char.get("hp", 0)), barrier.amount(char)
        if amount:
            _update_char_stat(self.room, char, "HP", hp - amount, username=label, source=kind,
                              damage_context=build_damage_context(use and use.char, use and use.data, kind))
        absorbed = min(shield, amount)
        left, shield = max(0, hp - amount + absorbed), shield - absorbed
        self.log.damage(char["id"], source, amount, absorbed, left, shield)
        self.lost[char["id"]] = self.lost.get(char["id"], 0) + hp - left
        self.seen.setdefault(char["id"], self.view(char)).update(hp=left, barrier=shield)
        self.sync()
        if left < hp and not self.reacting:
            self.reacting = True
            for mine, target in zip(self.pair, (self.defender, self.attacker)):
                if mine:
                    self.run_effects("AFTER_DAMAGE_APPLY", mine, target, base=0 if mine.char is char else hp - left)
            self.reacting = False

    # ---- スキルとバフの効果 ----
    def context(self, **extra):
        return {"room": self.room, "room_state": self.game, "state": self.game,
                "battle_state": self.game.get("battle_state") or {}, "characters": self.game.get("characters", []),
                "timeline": self.game.get("timeline", []), "round": self.game.get("round", 0),
                "fired_effects": self.fired_effects, **extra}

    def skill_against(self, use):
        other = next((row for row in self.pair if row and row is not use), None)
        return other.data if other else self.opposed_skill if use.char is self.attacker else None

    def run_effects(self, timing, use, target, rows=None, *, base=0, skip=("skip_builtin_effects",)):
        """効果を動かし、変化を1件ずつ適用する。何かが起きたら True。"""
        rows = use.effects if rows is None else rows
        bonus, lines, changes = process_skill_effects(
            rows, timing, use.char, target, self.skill_against(use), base_damage=base,
            context=self.context(actor_skill_data=use.data, skill_use_counts=use.fired, **dict.fromkeys(skip, True)))
        self.logs.extend(lines or [])
        for change in changes:
            self.apply(change, use, target, base)
        self.sync()
        if bonus > 0 and use.deals_damage and "skip_builtin_effects" in skip:
            self.hurt(target, "extra", bonus, "[追加ダメージ]", DamageSource.SKILL_EFFECT, use)
        return bool(changes or bonus)

    def apply(self, change, use, target, base):
        char, kind, name, value = change
        if kind == "REUSE_DIE":
            self.reuse_die = True
        elif kind == "CUSTOM_DAMAGE":
            if use.deals_damage or char is not target or name == "DEAL_TARGET_MAX_HP_DAMAGE":
                rupture = name == "破裂爆発"
                self.hurt(char, "rupture" if rupture else "extra", value, f"[{name}]",
                          DamageSource.RUPTURE if rupture else DamageSource.SKILL_EFFECT, use)
        elif kind == "APPLY_SKILL_DAMAGE_AGAIN":
            self.hurt(char, "extra", base, "[追加ダメージ]", DamageSource.SKILL_EFFECT, use)
        elif kind == "APPLY_STATE" and name == "HP" and value < 0 and char is not use.char:
            self.hurt(char, "extra", -value, "[HP]", DamageSource.SKILL_EFFECT, use)
        else:
            requests = []
            _apply_effect_changes_like_duel(self.room, self.game, [change], use.char, target, base, self.logs,
                                            reuse_requests=requests, attacker_skill_data=use.data)
            self.reuses.extend({**request, "actor_id": use.id} for request in requests)
            self.sync()

    # ---- clash_engine から呼ばれる関数 ----
    def state(self, actor_id):
        return self.view(self.chars[actor_id])

    def is_down(self, actor_id):
        return int(self.chars[actor_id].get("hp", 0)) <= 0

    def react(self, actor_id, evade_only):
        char = self.chars[actor_id]
        if evade_only:
            use = self.choose(char, evade_only)
            if use:
                other = self.attacker if char is self.defender else self.defender
                self.open([(use, other, True)])
        else:
            use = self.first_reaction
        return Reaction(use.skill, "again" if use.again else "reserved", use.slot) if use else None

    def clashed(self, log, winner, loser):
        """衝突ごとの勝敗。今のデータに、この単位で動く効果はない。"""

    def guard(self, log, actor_id, amount):
        total = barrier.gain(self.room, self.chars[actor_id], amount)
        log.barrier(actor_id, amount, total)
        self.seen[actor_id]["barrier"] = total

    def decided(self, log, winner, loser):
        self.log = log
        won, lost = self.uses[winner], self.uses[loser]
        self.losses[lost.id] = (won, lost)
        if loser.role == "attack":
            self.put(won.char, "FP", self.get(won.char, "FP") + 1, "[マッチ勝利]")
        self.run_effects("WIN", won, lost.char)
        self.run_effects("LOSE", lost, won.char)
        record_match_loss(self.game, lost.char, lost.data)
        if winner.role == "guard" and get_effective_origin_id(won.char) == COUNTER_STONE_ORIGIN:
            powers = next(event["power"] for event in reversed(log.events) if event["type"] == "clash")
            gap = powers[1] - powers[0]
            if gap > 0:
                self.hurt(lost.char, "extra", gap, "[反撃の石]", DamageSource.SKILL_EFFECT, won)
                broadcast_log(self.room, f"[反撃の石] 反撃ダメージ: {gap}", "info")

    def hit(self, log, skill, target_id, blow):
        self.log = log
        use, target = self.uses[skill], self.chars[target_id]
        fissure = self.get(target, FISSURE)
        self.sync()
        self.lost, self.reuse_die = {}, False
        if self.unopposed:
            self.unopposed = False
            self.run_effects("UNOPPOSED", use, target)
        normal = self.strike_damage(use, target, blow, fissure) if use.deals_damage else 0
        self.run_effects("HIT", use, target, [], skip=("skip_timed_buffs",))
        for index, row in enumerate(use.effects):
            if self.may_fire(use, target, index, row, blow, fissure):
                row = {key: value for key, value in row.items() if key != "condition"} if _reads_fissure(row) else row
                if self.run_effects("HIT", use, target, [row], base=normal,
                                    skip=("skip_builtin_effects", "skip_timed_buffs")):
                    use.fired[str(index)] = use.fired.get(str(index), 0) + 1
        self.run_effects("HIT", use, target, [], base=normal)
        self.after_blow(use)
        confirm_hit(self.room, self.game, use.char, target, use.data, counts=use.fired)
        self.sync()
        return self.reuse_die

    def strike_damage(self, use, target, blow, fissure):
        """本体のダメージ。続けて、バフの追加ダメージと亀裂を別々に与える。"""
        rates = compute_damage_multipliers(use.char, target, context=self.context(actor_skill_data=use.data))
        normal = blow_damage(blow.power + get_stage_damage_dealt_mod(self.game, use.char), rates, blow.outgoing)
        won, lost = self.losses.get(target["id"], (None, None))
        if won is use:
            normal = reduce_match_loss_damage(lost.char, use.char, lost.data, normal, check_condition)
        kind = DamageSource.MATCH_LOSS if self.matched else DamageSource.ONE_SIDED
        self.hurt(target, "normal", normal, "[ダメージ]", kind, use)
        self.normal_total += normal
        extra = int(process_on_hit_buffs(use.char, target, normal, self.logs))
        if extra > 0:
            self.hurt(target, "extra", extra, "[追加ダメージ]", DamageSource.SKILL_EFFECT, use)
        if fissure:
            self.hurt(target, "fissure", fissure, "[亀裂]", DamageSource.FISSURE, use)
        return normal

    @staticmethod
    def may_fire(use, target, index, row, blow, fissure):
        if row.get("timing") != "HIT" or row.get("die", blow.die) != blow.die:
            return False
        if row.get("limit") and use.fired.get(str(index), 0) >= row["limit"]:
            return False
        # 亀裂の条件は、この打の亀裂ダメージと同じ「当たった時点の値」で見る。
        return not _reads_fissure(row) or check_condition(
            row["condition"], use.char, {"id": target["id"], "states": [{"name": FISSURE, "value": fissure}]})

    def after_blow(self, use):
        """この打でHPが減った人の、被弾時の反応。"""
        lost, self.lost = self.lost, {}
        for char_id, amount in lost.items():
            if amount > 0 and char_id != use.id:
                char = self.chars[char_id]
                process_on_damage_buffs(self.room, char, amount, "[被弾]", self.logs, attacker_char=use.char,
                                        context=on_damage_context(char, use.data, self.context(skill_use_counts=use.fired)))
        self.sync()

    def stat_damage(self, log, skill, target_id, amount):
        use = self.uses[skill]
        if use.deals_damage:
            self.hurt(self.chars[target_id], "stat", amount, "[能力補正]", DamageSource.SKILL_EFFECT, use)

    def recoil(self, log, actor_id):
        self.log = log
        use = self.attacks.get(actor_id)
        if use is None:
            return  # 自分や味方に使う防御・回避
        amount = self.get(use.char, THORNS)
        if amount > 0 and _resolve_skill_category(use.data) in THORNS_DAMAGE_CATS:
            self.hurt(use.char, "thorns", amount, "[荊棘自傷]", DamageSource.THORNS, use)
            self.wither(use.char)

    def wither(self, char):
        tangle = self.get(char, TANGLE)
        if tangle > 0:
            self.put(char, TANGLE, tangle - 1, "[荊棘重絡消費]")
        else:
            self.put(char, THORNS, 0, "[荊棘消滅]")

    def finish(self, log, skill):
        self.log = log
        use = self.uses[skill]
        other = self.defender if use.char is self.attacker else self.attacker
        if self.matched and use.role != "evade":
            self.run_effects("END_MATCH", use, other)
        if not use.again and not (use.mass and use.mass.more()):
            if self.get(use.char, THORNS) > 0 and (
                    use.role != "attack" or _resolve_skill_category(use.data) not in THORNS_DAMAGE_CATS):
                self.wither(use.char)
            self.spend_fear(use)
        if use.role == "evade" and use is not self.pair[0]:
            self.evading = {"actor_id": use.id, "slot": use.slot, "skill_id": _extract_skill_id_from_data(use.data),
                            "base": skill.base, "dice": list(skill.dice), "live": list(skill.live),
                            "fired": dict(use.fired)}

    def spend_fear(self, use):
        """面数を減らした分の戦慄を消す。使っている間に付いた分は残す。"""
        had, before = self.fear[use.skill]
        spent = min(use.skill.fear, max(0, had - (self.spent.get(use.id, 0) - before)))
        if spent:
            self.spent[use.id] = self.spent.get(use.id, 0) + spent
            self.put(use.char, FEAR, self.get(use.char, FEAR) - spent, "[戦慄消費]")

    # ---- 要約 ----
    def result(self, exchange, effect_logs):
        events = exchange["events"]
        decision = next((event for event in events if event["type"] == "decision"), None)
        if decision:
            outcome = {"attacker": "attacker_win", "defender": "defender_win"}.get(decision["winner"], "draw")
        else:
            outcome = "attacker_win" if any(event["type"] == "strike" for event in events) else "no_effect"
        deltas = [_diff_snapshot(before, _snapshot_for_outcome(char), damage_source="ダメージ")
                  for before, char in zip(self.before, (self.attacker, self.defender))]
        if self.attacker is self.defender:
            deltas = deltas[:1]
        summary = {key: [row for delta in deltas for row in delta.get(key, [])]
                   for key in ("damage", "statuses", "flags")}
        logs = [*effect_logs, *self.logs]
        summary.update(
            fired_effects=self.fired_effects, cost=self.cost, hit=bool(summary["damage"]), win=outcome != "draw",
            opponent_skill=self.pair[1] and self.pair[1].data,
            logs=logs, reuse_requests=self.reuses, reacted_slots=self.reacted, evading=self.evading,
            exchange=exchange, rolls=self.rolls(exchange, outcome, summary["damage"]))
        if self.pair[1]:
            summary["match_log"] = self.headline(summary["rolls"], outcome)
            summary["legacy_log_lines"] = [summary["match_log"], *logs]
        return {"ok": True, "summary": summary, "outcome": outcome}

    def headline(self, rolls, outcome):
        names = [use.char.get("name", str(use.id)) for use in self.pair]
        winner = {"attacker_win": 0, "defender_win": 1}.get(outcome)
        displays = [format_skill_display_from_command(use.preview.get("final_command"),
                                                      _extract_skill_id_from_data(use.data), use.data, use.char)
                    for use in self.pair]
        message = "<strong> → 引き分け</strong>" if winner is None else f"<strong> → {names[winner]} の勝利</strong>"
        return format_duel_result_lines(names[0], displays[0], rolls["power_a"], names[1], displays[1],
                                        rolls["power_b"], message)[0]

    def rolls(self, exchange, outcome, damage):
        """チャットの記録と計画73の試作が読む形。計画73の画面をつなぐ時に消す。"""
        events = exchange["events"]
        clash = next((event for event in reversed(events) if event["type"] in ("clash", "evade")), None)
        blow = next((event for event in reversed(events) if event["type"] == "blow"), None)
        strike = next((event for event in events if event["type"] == "strike"), None)
        attacker, opponent = self.pair
        if opponent is None:
            power = blow["power"] if blow else 0
            draw = (strike["rolls"], strike["stat"]) if strike else ([], 0)
            view = self.power_view(attacker, draw, power)
            total = sum(row["hp"] for row in damage if row["target_id"] == self.defender["id"])
            return {**view, "base_damage": power, "final_damage": self.normal_total, "total_damage": total,
                    "deals_damage": attacker.deals_damage}
        if clash is None:
            powers, draws = [0, 0], [([], 0), ([], 0)]
        elif clash["type"] == "clash":
            powers, draws = clash["power"], list(zip(clash["rolls"], clash["stat"]))
        else:
            powers = [blow["power"], clash["power"]]
            draws = [(strike["rolls"], strike["stat"]), (clash["rolls"], 0)]
        views = [self.power_view(use, draw, power) for use, draw, power in zip(self.pair, draws, powers)]
        return {"power_a": powers[0], "power_b": powers[1], "tie_break": "draw" if outcome == "draw" else None,
                "command": views[0]["command"], "command_b": views[1]["command"],
                **{f"{key}_{side}": view[key] for side, view in zip("ab", views) for key in view if key != "command"}}

    @staticmethod
    def power_view(use, draw, power):
        rolls, stat = draw
        dice = sum(value for value in rolls if value is not None)
        breakdown = use.preview.get("power_breakdown") or {}
        stat_kind = next((kind for kind in breakdown.get("dice_term_sources") or [] if kind != "dice"), "dice")
        roll = {"total": power, "breakdown": {
            "dice_total": dice + stat, "constant_total": power - dice - stat, "final_total": power,
            "dice_terms": [{"sign": 1, "sum": dice}, {"sign": 1, "sum": stat}]}}
        preview = {**use.preview, "power_breakdown": {**breakdown, "dice_term_sources": ["dice", stat_kind]}}
        return {"command": use.preview.get("final_command") or "0", "min_damage": use.preview.get("min_damage"),
                "max_damage": use.preview.get("max_damage"), "power_breakdown": breakdown,
                "power_snapshot": build_power_result_snapshot(preview, roll), "roll_breakdown": roll["breakdown"]}


def _reads_fissure(row):
    condition = row.get("condition") or {}
    return condition.get("source") == "target" and condition.get("param") == FISSURE
