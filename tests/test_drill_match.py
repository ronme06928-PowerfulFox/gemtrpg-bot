"""演習場の見込み。勝率とダメージの数え方は test_clash_odds.py で確かめる。"""
import copy
import os
from fractions import Fraction

os.environ['GEMTRPG_SKIP_IMPORT_STARTUP'] = '1'

import pytest

from manager.drill.match import calculate_match, advantage
from extensions import all_skill_data


def skill(category='物理', tags=(), base=0, dice='1d2', effects=()):
    return {'id':'TEST', 'name':'test', '分類':category, 'tags':list(tags),
            '基礎威力':base, 'ダイス威力':dice, 'チャットパレット':f'{base}+{dice} 【TEST test】',
            'rule_data':{'effects':list(effects)}, 'rule_data_json':'{}'}


@pytest.mark.parametrize('rate,label', [(0,'非常に不利'),(.2,'非常に不利'),
    (.20001,'不利'),(.4,'不利'),(.40001,'拮抗'),(.59999,'拮抗'),
    (.6,'有利'),(.79999,'有利'),(.8,'非常に有利'),(1,'非常に有利')])
def test_advantage_boundaries(rate,label):
    assert advantage(rate)==label


def test_advantage_uses_exact_ratio_before_json_rounding():
    assert advantage(Fraction(4,5)-Fraction(1,10**100))=='有利'
    assert advantage(Fraction(4,5))=='非常に有利'


@pytest.fixture
def masters(monkeypatch):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(base=1))
    monkeypatch.setitem(all_skill_data,'TEST-D',skill(dice='1d3'))


def character(**extra):
    return {'id':'test','hp':100,'mp':10,'params':[],'states':[], 'special_buffs':[],**extra}


def test_result_shape_and_untouched_input(masters):
    actor,target=character(),character(id='target')
    before=copy.deepcopy((actor,target,all_skill_data))
    result=calculate_match(actor,target,'TEST-A','TEST-D')  # 1+1d2 と 1d3
    assert result['probabilities']==pytest.approx({'win':.5,'draw':2/6,'lose':1/6})
    assert result['win_rate']==pytest.approx(2/3) and result['advantage']=='有利'
    assert result['commands']=={'actor':'1+1d2','target':'0+1d3'}
    assert [row['value'] for row in result['power_distributions']['actor']]==[2,3]
    assert result['damage_distributions']['on_win']['actor']==[{'value':0,'probability':1.0}]
    assert sum(row['probability'] for row in result['damage_distributions']['on_win']['target'])==pytest.approx(1)
    assert not result['has_excluded_effects']
    assert (actor,target,all_skill_data)==before


def test_one_sided_fissure_and_multiplier(masters,monkeypatch):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(base=5,dice='0'))
    target=character(states=[{'name':'亀裂','value':2}],
        special_buffs=[{'name':'boost','data':{'incoming_damage_multiplier':1.5}}])
    result=calculate_match(character(),target,'TEST-A')
    assert result['probabilities']=={'win':1,'draw':0,'lose':0}
    # 5×1.5 の切り捨てに、倍率の掛からない亀裂2。
    assert result['damage_distributions']['on_win']['target']==[{'value':9,'probability':1.0}]


def test_guard_barrier_and_swapped_sides(masters,monkeypatch):
    """守備の側から見ても、同じ対決の裏返しになる。防御が負けても、得たバリアで減る。"""
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(base=5,dice='0'))
    monkeypatch.setitem(all_skill_data,'TEST-G',skill('防御',base=2,dice='0'))
    one,two=calculate_match(character(),character(),'TEST-A','TEST-G'),calculate_match(character(),character(),'TEST-G','TEST-A')
    assert one['probabilities']=={'win':1,'draw':0,'lose':0} and two['probabilities']=={'win':0,'draw':0,'lose':1}
    assert one['damage_distributions']['target']==two['damage_distributions']['actor']==[{'value':3,'probability':1.0}]


@pytest.mark.parametrize('a,d',[('防御','防御'),('回避','防御'),('回避','回避'),('防御',None)])
def test_two_defensive_skills_do_nothing(masters,monkeypatch,a,d):
    for key,kind in (('TEST-A',a),('TEST-G',d)):
        monkeypatch.setitem(all_skill_data,key,skill(kind or '物理',base=9))
    result=calculate_match(character(),character(),'TEST-A',d and 'TEST-G')
    assert result['probabilities']=={'win':0,'draw':1,'lose':0} and result['advantage']=='拮抗'
    assert result['damage_distributions']['actor']==result['damage_distributions']['target']==[{'value':0,'probability':1.0}]


def test_unmatchable_skills_hit_each_other(masters,monkeypatch):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(tags=['マッチ不可'],base=2,dice='0'))
    monkeypatch.setitem(all_skill_data,'TEST-D',skill(base=8,dice='0'))
    result=calculate_match(character(),character(),'TEST-A','TEST-D')
    assert result['probabilities']['draw']==1
    assert [result['damage_distributions'][side][0]['value'] for side in ('actor','target')]==[8,2]
    monkeypatch.setitem(all_skill_data,'TEST-D',skill('防御',base=8,dice='0'))
    result=calculate_match(character(),character(),'TEST-A','TEST-D')
    assert [result['damage_distributions'][side][0]['value'] for side in ('actor','target')]==[0,2]


@pytest.mark.parametrize('distance,hits',[('広域-個別',(0,20)),('広域-合算',(0,20))])
def test_wide_skill_keeps_the_attacker_side(masters,monkeypatch,distance,hits):
    """広域合算は衝突1回で全損し、受けた側は勝っても反撃しない。どちらから見ても同じ。"""
    wide=skill(tags=['広域'],base=9,dice='1d1+1d1'); wide['距離']=distance
    monkeypatch.setitem(all_skill_data,'TEST-W',wide)
    monkeypatch.setitem(all_skill_data,'TEST-D',skill(base=20,dice='0'))
    result=calculate_match(character(),character(),'TEST-D','TEST-W')
    assert result['probabilities']['win']==1
    assert result['damage_distributions']['target'][0]['value']==(0 if distance=='広域-合算' else 20)
    assert calculate_match(character(),character(),'TEST-W','TEST-D')['probabilities']['lose']==1


def test_excluded_effect_reasons(masters,monkeypatch):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(effects=[
        {'timing':'PRE_MATCH','type':'MODIFY_BASE_POWER','value':100}]))
    result=calculate_match(character(),character(),'TEST-A','TEST-D')
    assert result['has_excluded_effects']
    assert result['notice']=='見込みに含まない効果あり'
    reasons=str(result['excluded_effects'])
    assert 'PRE_MATCH' in reasons


def test_base_power_never_goes_below_zero(masters,monkeypatch):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(base=-3,dice='0'))
    result=calculate_match(character(),character(),'TEST-A')
    assert result['power_distributions']['actor']==[{'value':0,'probability':1.0}]


@pytest.mark.parametrize('power,expected', [(-3,0),(0,0),(1,1),(2,2)])
def test_valwaire_does_not_change_one_sided_damage(masters,monkeypatch,power,expected):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(base=power,dice='0'))
    target=character(params=[{'label':'出身','value':13}])
    result=calculate_match(character(),target,'TEST-A')
    assert result['power_distributions']['actor']==[{'value':expected,'probability':1.0}]


def test_snapshot_power_rules_buff_faces_and_fear(masters,monkeypatch):
    entry=skill(tags=['攻撃'],dice='1d6')
    entry['rule_data']['power_bonus']=[{'operation':'PER_N_BONUS','source':'target',
        'param':'亀裂','per_N':2,'value':3,'apply_to':'base'}]
    monkeypatch.setitem(all_skill_data,'TEST-A',entry)
    actor=character(states=[{'name':'戦慄','value':2}],special_buffs=[{
        'name':'faces','data':{'power_bonus':[{'operation':'FIXED','value':2,'apply_to':'dice'}]}}])
    result=calculate_match(actor,character(states=[{'name':'亀裂','value':4}]),'TEST-A')
    # Faces 6+2-2, and a target-dependent fixed bonus of 6.
    assert [row['value'] for row in result['power_distributions']['actor']]==list(range(7,13))
    assert not result['has_excluded_effects']


def test_on_damage_buff_is_flagged_but_not_executed(masters):
    target=character(special_buffs=[{'name':'reaction','data':{'on_damage_state':{'stat':'HP','value':5}}}])
    result=calculate_match(character(),target,'TEST-A')
    assert result['has_excluded_effects']
    assert 'on_damage_state' in str(result['excluded_effects'])


def test_cost_is_not_silently_applied_to_input(masters,monkeypatch):
    entry=skill()
    entry['rule_data']['cost']=[{'type':'FP','value':1}]
    monkeypatch.setitem(all_skill_data,'TEST-A',entry)
    actor=character(states=[{'name':'FP','value':3}])
    result=calculate_match(actor,character(),'TEST-A')
    assert 'cost_state' in str(result['excluded_effects'])
    assert actor['states'][0]['value']==3


def test_excessive_work_is_rejected(masters,monkeypatch):
    for key in ('TEST-A','TEST-D'):
        monkeypatch.setitem(all_skill_data,key,skill(dice='1d99999'))
    with pytest.raises(ValueError, match='計算量'):
        calculate_match(character(),character(),'TEST-A','TEST-D')


def test_known_pair_origin_bonus_and_missing_peers_warning(masters,monkeypatch):
    monkeypatch.setitem(all_skill_data,'TEST-A',skill(category='回避',tags=['守備','回避']))
    actor=character(type='ally',x=0,y=0,params=[{'label':'出身','value':14}])
    target=character(type='enemy',x=0,y=0,params=[{'label':'出身','value':13}])
    result=calculate_match(actor,target,'TEST-A')
    # 面数2に自分と相手の出身で+2。相手の出身で基礎−1（0で止まる）。
    assert [row['value'] for row in calculate_match(actor,target,'TEST-A','TEST-D')['power_distributions']['actor']]==[1,2,3,4]
    assert 'origin_room' in str(result['excluded_effects'])
