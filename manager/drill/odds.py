"""1段の対決の勝敗とダメージを、乱数を使わずに数える（計画74 §6「威力の見込みと戦況予測」）。

ダイスは末尾から割れるので、残りの個数の組（攻撃側, 守備側）だけで途中の状態が決まる。
その組をたどる確率を求め、最後の衝突の出目を条件にして、続く攻撃のダメージを合計する。
途中で倒れることと、スキルやバフの効果の発動は考えない。
"""
from collections import Counter, defaultdict
from fractions import Fraction
from typing import NamedTuple

from manager.battle.clash_engine import CURB_OUTGOING, Skill
from manager.battle.clash_host import blow_damage

MAX_WORK = 300_000  # 1段で足し合わせる回数の上限


class Side(NamedTuple):
    """1人の技と、相手に攻撃する時の値。`rates`・`fissure`・`barrier` は、相手の軽減・亀裂・バリアを含む。"""

    skill: Skill
    rates: dict
    fissure: int = 0
    barrier: int = 0
    deals_damage: bool = True


def exchange_odds(attacker, defender, *, summation=False):
    """（攻撃側から見た勝敗, 攻撃側が受けるダメージ, 守備側が受けるダメージ）ごとの確率。"""
    return _Odds(attacker, defender, summation).run()


def power_counts(skill):
    """最初の衝突の威力ごとの出目の数。回避判定には能力補正を使わない。"""
    odds = _Odds(None, None, False)
    return odds.sums(skill, len(skill.dice), stat=skill.role != "evade")


class _Odds:
    def __init__(self, attacker, defender, summation):
        self.sides = attacker, defender
        self.summation = summation
        self.work = 0
        self.result = defaultdict(Fraction)

    def run(self):
        attacker, defender = self.sides
        if defender.skill is None or defender.skill.role == "evade":
            self.unopposed()
        else:
            self.clashes()
        return dict(self.result)

    # ---- 出目 ----
    def spend(self, steps):
        self.work += steps
        if self.work > MAX_WORK:
            raise ValueError("計算量が多すぎるため、見込みを出せません。")

    def add_die(self, rows, faces, step):
        """`rows` のすべての場合に、1個のダイスの全部の目を足す。`step(場合, 目)` は新しい場合を返す。"""
        self.spend(len(rows) * max(1, faces))
        result = Counter()
        for row, ways in rows.items():
            for value in range(1, faces + 1) if faces else (0,):
                result[step(row, value)] += ways
        return result

    def sums(self, skill, count, stat):
        rows = Counter({skill.base: 1})
        for faces in (*skill.dice[:count], *([skill.stat_faces] if stat else [])):
            rows = self.add_die(rows, faces, lambda power, value: power + value)
        return rows

    @staticmethod
    def hit(side, power, outgoing=0):
        return blow_damage(power, side.rates, outgoing) + side.fissure if side.deals_damage else 0

    # ---- 衝突 ----
    def clashes(self):
        """残りの個数の組を、多い方から順にたどる。"""
        skills = [side.skill for side in self.sides]
        start = tuple(len(skill.dice) for skill in skills)
        sums = [[None] + [self.sums(skill, count, True) for count in range(1, len(skill.dice) + 1)] for skill in skills]
        reach = defaultdict(Fraction, {start: Fraction(1)})
        for state in sorted(((a, d) for a in range(1, start[0] + 1) for d in range(1, start[1] + 1)), reverse=True):
            if not reach[state]:
                continue
            rows = [sums[side][count] for side, count in enumerate(state)]
            total = rows[0].total() * rows[1].total()
            for winner, losers in ((0, (1,)), (1, (0,)), (None, (0, 1))):
                after = tuple((0 if self.summation else count - 1) if side in losers else count
                              for side, count in enumerate(state))
                if all(after):
                    ways = sum(first * second for _, first, second in self.paired(rows, winner))
                    reach[after] += reach[state] * ways / total
                else:
                    self.settle(state, after, winner, reach[state] / total)

    def paired(self, rows, winner):
        """勝つ側の値・その場合の数・負ける側の場合の数。`winner` が None なら同値。"""
        shift = [side.skill.match_power for side in self.sides]
        if winner is None:
            self.spend(len(rows[0]))
            return [(power, ways, rows[1][power + shift[0] - shift[1]]) for power, ways in rows[0].items()]
        loser = 1 - winner
        lower, below, count = sorted(rows[loser].items()), 0, 0
        self.spend(len(rows[0]) + len(rows[1]))
        result = []
        for power, ways in sorted(rows[winner].items()):
            while count < len(lower) and lower[count][0] + shift[loser] < power + shift[winner]:
                below += lower[count][1]
                count += 1
            result.append((power, ways, below))
        return result

    def settle(self, state, after, clash_winner, chance):
        """この衝突でマッチが終わる場合の、勝敗とダメージ。`clash_winner` が None なら同値。"""
        standing = [side for side in (0, 1) if after[side]]
        if not standing:
            ways = sum(first * second for _, first, second in self.paired([
                self.sums(side.skill, count, True) for side, count in zip(self.sides, state)], None))
            if ways:
                self.result["draw", 0, 0] += chance * ways
            return
        winner = standing[0]
        tables = [self.strikes(side, state[side], after[side], winner) for side in (0, 1)]
        for (x, y), ways in self.join(tables, clash_winner).items():
            self.add(("win", "lose")[winner], x, y, chance * ways)

    def join(self, tables, winner):
        """両者の（威力, 続く値）の組のうち、この勝敗になるものを数える。"""
        shift = [side.skill.match_power for side in self.sides]
        first = winner or 0  # 威力の高い側。同値ならどちらでもよい
        values = defaultdict(Counter)
        for (power, value), ways in tables[first].items():
            values[power + shift[first]][value] += ways
        waiting = sorted(values)
        result, above = Counter(), Counter()
        for (power, value), ways in sorted(tables[1 - first].items(), reverse=True):
            power += shift[1 - first]
            if winner is None:
                above = values.get(power, {})
            while winner is not None and waiting and waiting[-1] > power:
                above.update(values[waiting.pop()])
            self.spend(len(above) + 1)
            for top, count in above.items():
                result[(top, value) if first == 0 else (value, top)] += count * ways
        return result

    def add(self, outcome, attack, defense, chance):
        """`attack` は攻撃側が与える値。`defense` は守備側が与える値で、防御なら得るバリア。"""
        attacker, defender = self.sides
        shield = attacker.barrier
        if defender.skill.role == "guard":
            shield, defense = shield + defense, 0
        self.result[outcome, max(0, defense - defender.barrier), max(0, attack - shield)] += chance

    # ---- 攻撃 ----
    def strikes(self, index, before, after, winner):
        """最後の衝突の威力と、続く攻撃のダメージの合計。防御はダメージの代わりに、得るバリアを持つ。"""
        side, other = self.sides[index], self.sides[1 - index].skill
        skill = side.skill
        if skill.role == "guard":
            return Counter({(power, power): ways for power, ways in self.sums(skill, before, True).items()})
        may_strike = not (self.summation and index == 1)
        halved = index == winner and skill.curb and other.role == "attack" and not other.hard
        outgoing = CURB_OUTGOING if halved else 0
        restored = 0 if other.curb else sum(die > after for die in skill.hard if die <= len(skill.dice))
        blows = after + restored if may_strike else 0
        rows = Counter({(skill.base, 0): 1})

        def strike(row, value):
            power = row[0] + value
            return power, row[1] + (self.hit(side, power, outgoing) if may_strike else 0)

        for faces in skill.dice[:after]:
            rows = self.add_die(rows, faces, strike)
        if blows and restored:  # 強硬で戻ったダイスは出目0。威力は、残ったダイスまでの値
            rows = Counter({(power, damage + restored * self.hit(side, power, outgoing)): ways
                            for (power, damage), ways in rows.items()})
        for faces in skill.dice[after:before]:
            rows = self.add_die(rows, faces, lambda row, value: (row[0] + value, row[1]))
        adds_stat = bool(blows) and side.deals_damage
        return self.add_die(rows, skill.stat_faces,
                            lambda row, value: (row[0] + value, row[1] + (value if adds_stat else 0)))

    def unopposed(self):
        """一方攻撃。相手が回避なら、1打ごとに判定する。"""
        attacker, defender = self.sides
        skill, evader = attacker.skill, defender.skill
        count = len(evader.dice) if evader else 0
        checks = [None] + [self.sums(evader, left, False) for left in range(1, count + 1)]
        rows = {(skill.base, count, 0): Fraction(1)}
        for faces in skill.dice:
            self.spend(len(rows) * max(1, faces))
            landed = defaultdict(Fraction)
            for (power, left, damage), chance in rows.items():
                for value in range(1, faces + 1) if faces else (0,):
                    now = power + value
                    missed = self.evaded(checks[left], now) if left else 0
                    share = chance / max(1, faces)
                    if missed:
                        landed[now, left, damage] += share * missed
                    if missed != 1:
                        landed[now, max(0, left - 1), damage + self.hit(attacker, now)] += share * (1 - missed)
            rows = landed
        ends = defaultdict(Fraction)
        for (_, left, damage), chance in rows.items():
            ends[left, damage] += chance
        self.spend(len(ends) * max(1, skill.stat_faces))
        for (left, damage), chance in ends.items():
            outcome = "lose" if left else "win"
            faces = skill.stat_faces if attacker.deals_damage and (not evader or left < count) else 0
            for value in range(1, faces + 1) if faces else (0,):
                self.result[outcome, 0, max(0, damage + value - attacker.barrier)] += chance / max(1, faces)

    def evaded(self, check, power):
        self.spend(len(check))
        return Fraction(sum(ways for value, ways in check.items() if value >= power), check.total())
