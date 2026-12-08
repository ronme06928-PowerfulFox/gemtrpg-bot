"""Side-effect-free first-duel decisions, shared by live combat and the drill."""
from typing import NamedTuple

from manager.battle.skill_rules import (
    _collect_skill_tags,
    _has_skill_tag,
    _is_feint_skill as is_feint_skill,
    _is_hard_skill as is_hard_skill,
    _is_normal_skill as is_normal_skill,
    _resolve_skill_role,
)
from manager.skill_tag_names import Tag


def is_unmatchable_skill(skill):
    return _has_skill_tag(skill, Tag.UNMATCHABLE)


def is_defense_or_evasion_skill(skill):
    return _resolve_skill_role(skill) in {'defense', 'evade'}


def is_damage_reducing_defense_skill(skill):
    return _resolve_skill_role(skill) == 'defense'


def damage_from_rolls(winner_total, loser_total, loser_skill_data):
    def number(value):
        try:
            return int(value or 0)
        except (ValueError, TypeError, OverflowError):
            return 0
    winner, loser = number(winner_total), number(loser_total)
    if is_damage_reducing_defense_skill(loser_skill_data):
        return _power_damage(winner, loser, 'defense'), '差分ダメージ'
    return _power_damage(winner, loser, 'attack'), 'ダイスダメージ'


def _power_damage(winner, loser, loser_role):
    return max(0, int(winner) - int(loser) if loser_role == 'defense' else int(winner))


def scale_damage(raw, multiplier):
    return int(int(raw or 0) * float(multiplier or 1.0))


def finish_damage(damage, *, feint=False):
    damage = int(damage or 0)
    return 0 if damage <= 0 else damage // 2 if feint else damage


def feint_damage(damage, winner_skill, loser_skill):
    return finish_damage(damage, feint=is_feint_skill(winner_skill) and is_normal_skill(loser_skill))


class MatchDecision(NamedTuple):
    branch: str
    winner: int  # 1: attacker, -1: defender, 0: no comparative winner
    damage_a: int = 0
    damage_d: int = 0
    hit_a: bool = False
    hit_d: bool = False
    feint_a: bool = False
    feint_d: bool = False


class MatchRules:
    """Resolve many power pairs without repeatedly parsing the same skill metadata."""

    def __init__(self, skill_a, skill_d, *, one_sided=False,
                 incapacitated_a=False, incapacitated_d=False):
        self.a, self.d = skill_a or {}, skill_d or {}
        self.tags_a, self.tags_d = _collect_skill_tags(self.a), _collect_skill_tags(self.d)
        self.cat_a = str(self.a.get('分類') or self.a.get('attribute') or '')
        self.cat_d = str(self.d.get('分類') or self.d.get('attribute') or '')
        self.role_a, self.role_d = _resolve_skill_role(self.a), _resolve_skill_role(self.d)
        self.one_sided = one_sided or skill_d is None
        self.incap_a, self.incap_d = incapacitated_a, incapacitated_d
        self.unmatchable = Tag.UNMATCHABLE in self.tags_a or Tag.UNMATCHABLE in self.tags_d
        self.half_a = Tag.FEINT in self.tags_d and Tag.HARD not in self.tags_a and Tag.FEINT not in self.tags_a
        self.half_d = Tag.FEINT in self.tags_a and Tag.HARD not in self.tags_d and Tag.FEINT not in self.tags_d
        self.no_damage_a = self.role_a in ('defense', 'evade')
        self.no_damage_d = self.role_d in ('defense', 'evade')

    def resolve(self, power_a, power_d):
        a, d = power_a, power_d
        if Tag.FREE_COST in self.tags_a or Tag.FREE_COST in self.tags_d:
            return MatchDecision('effects_only', 0)
        if self.incap_a:
            return MatchDecision('incapacitated', -1, d, 0, True)
        if self.incap_d:
            return MatchDecision('incapacitated', 1, 0, a, False, True)
        if self.one_sided:
            hit = Tag.GUARD not in self.tags_a
            return MatchDecision('one_sided', 1, 0, a if hit else 0, False, hit,
                                 False, self.half_d)
        if self.unmatchable:
            return MatchDecision('unmatchable', 0, 0 if self.no_damage_d else d,
                                 0 if self.no_damage_a else a, True, True)
        if self.cat_a == self.cat_d == '防御':
            return MatchDecision('defense_defense', 0)
        if {self.cat_a, self.cat_d} == {'防御', '回避'}:
            return MatchDecision('defense_evade', 0)
        if self.cat_a == self.cat_d == '回避':
            return MatchDecision('evade_evade', 0)
        if Tag.GUARD in self.tags_d and self.cat_d in ('防御', '回避'):
            branch = 'guard_defense' if self.cat_d == '防御' else 'guard_evade'
            return MatchDecision(branch, 1 if a > d else -1, 0,
                                 (a - d if self.cat_d == '防御' else a) if a > d else 0,
                                 False, a > d, False, self.half_d)
        if self.cat_a == '回避':
            return MatchDecision('attacker_evade', 1 if a >= d else -1,
                                 d if a < d else 0, 0, a < d, False, self.half_a)
        if a > d or (a == d and self.role_a in ('defense', 'evade')):
            hit = self.role_a not in ('defense', 'evade')
            damage = _power_damage(a, d, self.role_d) if hit else 0
            return MatchDecision('compare_attacker', 1, 0, damage, False, hit, False, self.half_d)
        if d > a or (d == a and self.role_d in ('defense', 'evade')):
            hit = self.role_d not in ('defense', 'evade')
            damage = _power_damage(d, a, self.role_a) if hit else 0
            return MatchDecision('compare_defender', -1, damage, 0, hit, False, self.half_a)
        return MatchDecision('draw', 0)


def decide_match(skill_a, skill_d, power_a, power_d, **options):
    return MatchRules(skill_a, skill_d, **options).resolve(power_a, power_d)
