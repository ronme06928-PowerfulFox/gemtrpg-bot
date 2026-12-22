"""複数ダイスの対決を1段だけ進める計算。乱数・部屋・DB・通信を持たず、HPや状態も変えない。

出目と順番をここで決め、HP・状態・スキルの効果は呼び出し側（host）が処理する。
host の関数と解決記録の形は、計画74 §6 を参照。ダイスの番号は1から数え、割れても元の位置を保つ。
"""
from dataclasses import dataclass, field
from typing import NamedTuple

SIDES = ("attacker", "defender")
FEAR_LIMIT = 3  # 戦慄が1個のダイスから減らせる面数
CURB_OUTGOING = -50  # 牽制で負けた攻撃への与ダメージ増減（％）


@dataclass(eq=False)
class Skill:
    """1回の使用。`live` は残ったダイス、`restored` は割れたあと攻撃の時に出目0で戻る強硬ダイス。"""

    actor_id: str
    role: str
    base: int
    dice: list
    stat_faces: int
    match_power: int
    hard: list
    curb: bool
    fear: int
    live: list = field(init=False)
    restored: list = field(init=False, default_factory=list)

    def __post_init__(self):
        self.live = list(range(1, len(self.dice) + 1))

    @property
    def blows(self):
        return sorted(self.live + self.restored)

    def heading(self):
        return {"actor_id": self.actor_id, "role": self.role, "base": self.base,
                "dice": [faces if die in self.live else None for die, faces in enumerate(self.dice, 1)],
                "stat_faces": self.stat_faces, "match_power": self.match_power,
                "hard": list(self.hard), "curb": self.curb, "fear": self.fear}


class Blow(NamedTuple):
    die: int
    roll: int
    power: int
    restored: bool
    reused: bool
    outgoing: int  # この打にだけ加える与ダメージ増減（％）


class Reaction(NamedTuple):
    """一方攻撃に反応する技。`source` は待機なら reserved、再回避なら again。"""

    skill: Skill
    source: str
    slot: object = None


class Draw(NamedTuple):
    rolls: list  # 位置ごとの出目。割れたダイスは None
    stat: int
    power: int


class Log:
    """解決記録の出来事。host は damage・barrier・status だけを使う。"""

    def __init__(self):
        self.events = []

    def add(self, kind, **fields):
        self.events.append({"type": kind, **fields})

    def damage(self, target, source, amount, absorbed, hp_after, barrier_after):
        self.add("damage", target=target, source=source, amount=amount, absorbed=absorbed,
                 hp_after=hp_after, barrier_after=barrier_after)

    def barrier(self, target, amount, barrier_after):
        self.add("barrier", target=target, amount=amount, barrier_after=barrier_after)

    def status(self, target, name, value_after):
        self.add("status", target=target, name=name, value_after=value_after)


def fear_faces(faces, fear):
    """戦慄で減らした後の面数と、使った量。後ろのダイスから1面ずつ順に減らす。"""
    result = list(faces)
    left = max(0, min(fear, sum(min(FEAR_LIMIT, value) for value in faces)))
    spent = left
    while left:
        for index in reversed(range(len(result))):
            if left and result[index] and faces[index] - result[index] < FEAR_LIMIT:
                result[index] -= 1
                left -= 1
    return result, spent


def prepare(actor_id, role, *, base, dice, stat_faces=0, match_power=0, hard=(), curb=False, fear=0):
    """技を1回の使用の形にする。`fear` は使う人の戦慄。技ダイスがなければ面数0の1個とする。"""
    faces, spent = fear_faces([max(0, value) for value in dice] or [0], fear)
    return Skill(actor_id, role, max(0, base), faces, max(0, stat_faces), match_power, list(hard), curb, spent)


def resolve(attacker, target_id, defender=None, *, roll, host, summation=False):
    """1段を最後まで進め、解決記録の `exchange` を返す。

    `roll(faces)` は1〜facesの目を返す関数で、面数0では呼ばない。`summation` は広域合算。
    """
    return _Exchange(attacker, target_id, defender, roll, host, summation).run()


class _Exchange:
    def __init__(self, attacker, target_id, defender, roll, host, summation):
        self.skills = {"attacker": attacker, "defender": defender}
        self.actors = {"attacker": attacker.actor_id, "defender": target_id}
        self.roll = roll
        self.host = host
        self.summation = summation
        self.log = Log()

    def run(self):
        attacker, defender = self.skills["attacker"], self.skills["defender"]
        record = {
            "attacker": attacker.heading(),
            "defender": defender.heading() if defender else None,
            "start": {actor_id: self.host.state(actor_id) for actor_id in self.actors.values()},
            "events": self.log.events,
        }
        defender = defender or self.react("defender")
        if self.is_down():
            pass  # コストや使用時効果で倒れていたら、衝突も攻撃もしない
        elif defender and defender.role != "evade":
            self.clash()
        else:
            self.strike("attacker", self.draw(attacker), evader=defender)
        self.host.finish(self.log, attacker)
        if defender:
            self.host.finish(self.log, defender)
        return record

    # ---- ダイスと勝敗 ----
    def die(self, faces):
        return self.roll(faces) if faces else 0

    def draw(self, skill, with_stat=True):
        rolls = [self.die(faces) if die in skill.live else None for die, faces in enumerate(skill.dice, 1)]
        stat = self.die(skill.stat_faces) if with_stat else 0
        return Draw(rolls, stat, skill.base + sum(value for value in rolls if value is not None) + stat)

    def lose(self, skill, enemy, all_dice=False):
        """末尾のダイスを割り、割れた番号を返す。牽制を受けた強硬は戻らない。"""
        count = len(skill.live) if all_dice else 1
        lost = skill.live[-count:]
        del skill.live[-count:]
        if not enemy.curb:
            skill.restored += [die for die in lost if die in skill.hard]
        return lost

    def is_down(self):
        return any(self.host.is_down(actor_id) for actor_id in self.actors.values())

    def stands(self, side):
        """マッチの終わりに立っているか。誰かが倒れていれば、残りのダイスにかかわらず倒れた側の負け。"""
        return not self.host.is_down(self.actors[side]) if self.is_down() else bool(self.skills[side].live)

    def decide(self, winner):
        self.log.add("decision", winner=winner)
        if winner:
            self.host.decided(self.log, self.skills[winner], self.skills[_other(winner)])

    def react(self, side, evade_only=False):
        reaction = self.host.react(self.actors[side], evade_only)
        if not reaction:
            return None
        self.skills[side] = reaction.skill
        heading = reaction.skill.heading()
        if reaction.source == "again":
            heading["fear"] = 0  # 戦慄は最初の使用で済んでいる
        self.log.add("wait", side=side, source=reaction.source, slot=reaction.slot, skill=heading)
        return reaction.skill

    # ---- 衝突 ----
    def clash(self):
        skills = [self.skills[side] for side in SIDES]
        while True:
            draws = [self.draw(skill) for skill in skills]
            power = [draw.power + skill.match_power for draw, skill in zip(draws, skills)]
            lost = [self.lose(skill, enemy, self.summation) if mine <= theirs else []
                    for skill, enemy, mine, theirs in zip(skills, reversed(skills), power, reversed(power))]
            winner = None if power[0] == power[1] else SIDES[power[1] > power[0]]
            self.log.add("clash", rolls=[draw.rolls for draw in draws], stat=[draw.stat for draw in draws],
                         power=power, winner=winner, lost=lost)
            if winner:
                self.host.clashed(self.log, self.skills[winner], self.skills[_other(winner)])
            for skill in skills:
                if skill.role == "attack":
                    self.host.recoil(self.log, skill.actor_id)
            if self.is_down() or not all(skill.live for skill in skills):
                break
        if skills[1].role == "guard":
            self.host.guard(self.log, skills[1].actor_id, draws[1].power)
        standing = [side for side in SIDES if self.stands(side)]
        winner = standing[0] if len(standing) == 1 else None
        self.decide(winner)
        if winner:
            self.after_clash(winner, dict(zip(SIDES, draws)))

    def after_clash(self, winner, draws):
        """勝者の攻撃と、敗者の強硬攻撃。広域合算を受けた側は、どちらも行わない。"""
        loser = _other(winner)
        skill, beaten = self.skills[winner], self.skills[loser]
        may_strike = {side: not (self.summation and side == "defender") for side in SIDES}
        if skill.role == "attack" and skill.blows and may_strike[winner]:
            if self.is_down():
                self.log.add("stop", side=winner, unused=skill.blows)
            else:
                halved = skill.curb and beaten.role == "attack" and not beaten.hard
                self.strike(winner, draws[winner], outgoing=CURB_OUTGOING if halved else 0)
        if beaten.restored and may_strike[loser] and not self.is_down():
            evader = self.react(winner, evade_only=True)
            self.strike(loser, draws[loser], evader=evader, hard=True)
            if evader:
                self.host.finish(self.log, evader)

    # ---- 攻撃 ----
    def strike(self, side, draw, *, evader=None, outgoing=0, hard=False):
        skill, target_id = self.skills[side], self.actors[_other(side)]
        queue, rolls = skill.blows, {die: draw.rolls[die - 1] if die in skill.live else 0 for die in skill.blows}
        self.log.add("strike", side=side, dice=list(queue), rolls=list(rolls.values()), stat=draw.stat, hard=hard)
        power, landed, reused = skill.base, False, False
        while queue:
            die = queue.pop(0)
            restored = die in skill.restored
            value = self.die(skill.dice[die - 1]) if reused and not restored else rolls[die]
            power += value
            blow = Blow(die, value, power, restored, reused, outgoing)
            self.log.add("blow", die=die, roll=value, power=power, restored=restored, reused=reused)
            reused = False
            if not self.evades(side, power, evader):
                landed = True
                reused = bool(self.host.hit(self.log, skill, target_id, blow))
            self.host.recoil(self.log, skill.actor_id)
            if self.is_down():
                if queue:
                    self.log.add("stop", side=side, unused=queue)
                break
            if reused:
                queue.insert(0, die)
        if landed and draw.stat and not self.is_down():
            self.host.stat_damage(self.log, skill, target_id, draw.stat)
        if evader and evader.live:
            self.decide(_other(side))

    def evades(self, side, power, evader):
        """回避判定。能力補正とマッチ威力は含めず、同値は回避の成功。"""
        if not evader or not evader.live:
            return False
        skill = self.skills[side]
        draw = self.draw(evader, with_stat=False)
        evaded = draw.power >= power
        lost = [] if evaded else self.lose(evader, skill)
        self.log.add("evade", rolls=draw.rolls, power=draw.power, evaded=evaded, lost=lost)
        self.host.clashed(self.log, *((evader, skill) if evaded else (skill, evader)))
        if not evader.live:
            self.decide(side)
        return evaded


def _other(side):
    return SIDES[1 - SIDES.index(side)]
