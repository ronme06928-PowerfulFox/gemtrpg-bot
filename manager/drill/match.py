"""演習場と戦況予測が使う、1段の対決の見込み。効果は動かさない。"""
from collections import Counter, defaultdict
from copy import deepcopy
from fractions import Fraction
import math

from extensions import all_skill_data
from manager.battle import barrier
from manager.battle.clash_host import FEAR, FISSURE, prepare_skill
from manager.battle.skill_rules import (
    _extract_rule_data_from_skill, _infer_mass_type_from_skill_data, _skill_deals_damage, is_defense_or_evasion_skill,
    is_unmatchable_skill,
)
from manager.game_logic import calculate_skill_preview, compute_damage_multipliers, get_status_value
from .exclusions import excluded_effects
from .odds import Side, exchange_odds, power_counts
from .validation import validate_snapshot, skill_id as validate_skill_id

OPPOSITE = {'win': 'lose', 'draw': 'draw', 'lose': 'win'}


def advantage(rate):
    if not math.isfinite(rate) or not 0 <= rate <= 1:
        raise ValueError('勝率は0〜1で指定してください。')
    rate = rate if isinstance(rate, Fraction) else Fraction(str(rate))
    if rate >= Fraction(4,5):
        return '非常に有利'
    if rate >= Fraction(3,5):
        return '有利'
    if rate > Fraction(2,5):
        return '拮抗'
    if rate > Fraction(1,5):
        return '不利'
    return '非常に不利'


def _skill(key):
    if key is None:
        return None
    if key not in all_skill_data:
        raise ValueError(f'スキルがありません: {key}')
    return {**deepcopy(all_skill_data[key]), 'id':key}


def _side(actor, target, skill):
    """技の用意と表示用の式。技がない側は None を持つ。"""
    if skill is None:
        return Side(None, {}), '0'
    # 前の行動で付いた一時補正は数えない。
    actor['_base_power_bonus'] = actor['_match_power_bonus'] = 0
    context = {'actor_skill_data': skill, 'characters': [actor, target]}
    preview = calculate_skill_preview(actor, target, skill, rule_data=_extract_rule_data_from_skill(skill), context=context)
    rates = compute_damage_multipliers(actor, target, context=context)
    if not all(math.isfinite(rates[key]) for key in ('outgoing', 'incoming')):
        raise ValueError('ダメージ倍率が範囲外です。')
    prepared = prepare_skill(actor['id'], skill, preview['dice_spec'], int(get_status_value(actor, FEAR) or 0))
    return Side(prepared, rates, int(get_status_value(target, FISSURE) or 0), barrier.amount(target),
                _skill_deals_damage(skill)), preview['final_command']


def _joint(sides, skills):
    """（使う人から見た勝敗, 使う人が受けるダメージ, 相手が受けるダメージ）ごとの確率。"""
    defensive = [skill is None or is_defense_or_evasion_skill(skill) for skill in skills]
    if all(defensive):
        return {('draw', 0, 0): Fraction(1)}
    if any(skill and is_unmatchable_skill(skill) for skill in skills):
        hits = [{(0, 0): 1} if idle else _totals(exchange_odds(side, Side(None, {})), 2)
                for side, idle in zip(sides, defensive)]
        return {('draw', taken, dealt): first * second
                for (dealt, _), first in hits[0].items() for (taken, _), second in hits[1].items()}
    wide = [bool(skill) and _infer_mass_type_from_skill_data(skill) for skill in skills]
    # 攻撃側の席には、広域の技か、守備ではない技を置く。
    if defensive[0] or (wide[1] and not wide[0]):
        flipped = exchange_odds(sides[1], sides[0], summation=wide[1] == 'mass_summation')
        return {(OPPOSITE[outcome], second, first): chance for (outcome, first, second), chance in flipped.items()}
    return exchange_odds(sides[0], sides[1], summation=wide[0] == 'mass_summation')


def _totals(joint, index):
    result = defaultdict(Fraction)
    for key, chance in joint.items():
        result[key[index], 0] += chance
    return result


def _rows(counts, total):
    return [{'value': value, 'probability': float(Fraction(ways) / total)} for value, ways in sorted(counts.items())]


def _powers(side):
    counts = power_counts(side.skill) if side.skill else Counter({0: 1})
    return _rows(counts, counts.total())


def _damage(joint, outcome=None):
    """使う人と相手が受けるダメージの分布。`outcome` を渡すと、その結果になった場合だけを見る。"""
    counts = [defaultdict(Fraction), defaultdict(Fraction)]
    for (result, *amounts), chance in joint.items():
        if outcome in (None, result):
            for side, amount in enumerate(amounts):
                counts[side][amount] += chance
    return {name: _rows(rows, sum(rows.values())) for name, rows in zip(('actor', 'target'), counts)}


def calculate_match(actor, target, skill_id, target_skill_id=None, *, trusted=False):
    # 入力の大きさの上限は外から受けた値のためのもの。ルームの値（trusted）には掛けない。
    if not trusted:
        validate_snapshot(actor)
        validate_snapshot(target)
        validate_skill_id(skill_id)
        validate_skill_id(target_skill_id, optional=True)
    actor, target = deepcopy(actor), deepcopy(target)
    if not actor.get('id') or not target.get('id') or actor.get('id') == target.get('id'):
        actor['id'], target['id'] = '__drill_actor', '__drill_target'
    skills = _skill(skill_id), _skill(target_skill_id)
    try:
        (side_a, command_a), (side_d, command_d) = _side(actor, target, skills[0]), _side(target, actor, skills[1])
        joint = _joint((side_a, side_d), skills)
        chances = {outcome: sum((chance for key, chance in joint.items() if key[0] == outcome), Fraction(0))
                   for outcome in ('win', 'draw', 'lose')}
        rate = chances['win'] + chances['draw'] / 2
        reasons = excluded_effects(actor, target, *skills)
        return {
            'probabilities': {outcome: float(chance) for outcome, chance in chances.items()},
            'win_rate': float(rate), 'advantage': advantage(rate),
            'commands': {'actor': command_a, 'target': command_d},
            'power_distributions': {'actor': _powers(side_a), 'target': _powers(side_d)},
            'damage_distributions': {**_damage(joint), **{'on_' + outcome: _damage(joint, outcome) for outcome in chances}},
            'has_excluded_effects': bool(reasons), 'notice': '見込みに含まない効果あり' if reasons else '',
            'excluded_effects': reasons,
        }
    except (TypeError, AttributeError, ArithmeticError) as error:
        raise ValueError('キャラクターの値・効果・式を計算できません。') from error
