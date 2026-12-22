import copy
import os
os.environ['GEMTRPG_SKIP_IMPORT_STARTUP']='1'

import pytest
from flask import Flask, request
from extensions import active_room_states, all_skill_data, user_sids
from events.battle.match_odds_routes import battle_match_odds
from manager.drill import room_odds


@pytest.fixture
def scene(monkeypatch):
    from extensions import socketio
    monkeypatch.setattr(socketio,'sleep',lambda _:None)
    actor={'id':'a','name':'hero','hp':20,'x':0,'y':0,'params':[],'states':[],'special_buffs':[]}
    target={**copy.deepcopy(actor),'id':'b','name':'secret'}
    battle={'battle_id':'battle','phase':'select','timeline':['a1','b1'],'slots':{
        'a1':{'actor_id':'a','team':'ally'},'b1':{'actor_id':'b','team':'enemy'}},
        'intents':{'b1':{'skill_id':'def','committed':False,'target':{'type':'single_slot','slot_id':'a1'}}}}
    state={'characters':[actor,target],'battle_state':battle}
    monkeypatch.setitem(active_room_states,'room',state)
    monkeypatch.setitem(user_sids,'sid',{'room':'room'})
    for key in ('atk','def','broken'):
        monkeypatch.setitem(all_skill_data,key,{'id':key,'target_scope':'enemy'})
    def calculate(a,b,skill,other,*,trusted):
        assert a == actor and b == target and trusted
        assert other=='def'
        if skill=='broken': raise RuntimeError('cannot calculate')
        return {'advantage':'有利','win_rate':.7,'has_excluded_effects':True,'excluded_effects':['secret']}
    monkeypatch.setattr(room_odds,'calculate_match',calculate)
    yield state


def call(**extra):
    with Flask(__name__).test_request_context('/'):
        request.sid='sid'
        return battle_match_odds({'room_id':'room','battle_id':'battle','slot_id':'a1',
            'target_slot_id':'b1','skill_ids':['atk','broken'],**extra})


def test_reads_server_values_skips_failures_and_never_mutates(scene):
    before=copy.deepcopy(scene)
    result=call(actor={'hp':999},target={'hp':1})
    assert result=={'odds':{'atk':{'advantage':'有利','win_rate':.7,'has_excluded_effects':True}}}
    assert scene==before


@pytest.mark.parametrize('change',[{'room_id':'away'},{'battle_id':'stale'},
    {'skill_ids':['atk']*101},{'skill_ids':'atk'},{'slot_id':'missing'},{'target_slot_id':[] }])
def test_rejects_bad_requests(scene,change):
    before=copy.deepcopy(scene)
    assert call(**change).get('error')
    assert scene==before


def test_requires_select_and_room_membership(scene,monkeypatch):
    scene['battle_state']['phase']='resolve_single'
    assert call().get('error')
    scene['battle_state']['phase']='select'
    monkeypatch.setitem(user_sids,'sid',{'room':'another'})
    assert call().get('error')


@pytest.mark.parametrize('mode',['one_sided','mass','self','unmatchable','disabled','same_team_enemy_skill'])
def test_only_real_match_candidates(scene,mode,monkeypatch):
    if mode=='one_sided': scene['battle_state']['intents']['b1']['target']['slot_id']='other'
    if mode=='mass': monkeypatch.setitem(all_skill_data,'atk',{'tags':['全体攻撃'],'target_scope':'enemy','mass_type':'mass_individual'})
    if mode=='self': monkeypatch.setitem(all_skill_data,'atk',{'target_scope':'self'})
    if mode=='unmatchable': monkeypatch.setitem(all_skill_data,'atk',{'tags':['マッチ不可']})
    if mode=='disabled': scene['battle_state']['slots']['b1']['disabled']=True
    if mode=='same_team_enemy_skill': scene['battle_state']['slots']['b1']['team']='ally'
    assert call(skill_ids=['atk'])=={'odds':{}}


def test_waiting_guard_is_forecast_only_while_its_match_is_broken(scene,monkeypatch):
    """相手の守備が別の人を狙っていても、その対決が成立しないなら、待機としてこちらの攻撃に応じる。"""
    battle=scene['battle_state']
    monkeypatch.setitem(all_skill_data,'def',{'id':'def','分類':'防御','tags':['防御'],'target_scope':'enemy'})
    scene['characters'].append({**copy.deepcopy(scene['characters'][0]),'id':'c'})
    battle['slots']['third']={'actor_id':'c','team':'ally'}
    battle['intents']['b1']['target']['slot_id']='third'
    battle['intents']['b1'].setdefault('tags',{})['no_redirect']=True
    assert 'atk' in call(skill_ids=['atk'])['odds']
    battle['intents']['third']={'skill_id':'atk','target':{'type':'single_slot','slot_id':'b1'}}
    assert call(skill_ids=['atk'])=={'odds':{}}


@pytest.mark.parametrize('kind',['mass_individual','mass_summation'])
def test_answer_to_a_wide_attack_is_forecast_for_the_fastest_slot(scene,monkeypatch,kind):
    battle=scene['battle_state']
    monkeypatch.setitem(all_skill_data,'def',{'id':'def','tags':['広域'],'target_scope':'enemy','mass_type':kind})
    battle['intents']['b1'].update(target={'type':kind,'slot_id':None},tags={'mass_type':kind})
    battle['slots']['a1']['initiative']=3
    assert 'atk' in call(skill_ids=['atk'])['odds']
    battle['slots']['a2']={'actor_id':'a','team':'ally','initiative':8}
    assert 'atk' in call(skill_ids=['atk'])['odds']
    battle['intents']['a2']={'skill_id':'atk','target':{'type':'single_slot','slot_id':'b1'}}
    assert call(skill_ids=['atk'])=={'odds':{}}


@pytest.mark.parametrize('initiative,opponent_locked,expected',[(5,False,True),(3,False,False),(5,True,False)])
def test_faster_declaration_steals_the_match(scene,initiative,opponent_locked,expected):
    # 相手が別の人を狙っていても、速ければ確定時の引き寄せでマッチを奪える（B03 §6、2026-11-26）。
    battle=scene['battle_state']
    battle['slots']['third']={'actor_id':'third','team':'ally','initiative':1}
    battle['slots']['a1']['initiative']=initiative
    battle['slots']['b1']['initiative']=3
    battle['intents']['b1']['target']['slot_id']='third'
    if opponent_locked:
        battle['intents']['b1'].setdefault('tags', {})['no_redirect'] = True
    before=copy.deepcopy(scene)
    assert ('atk' in call(skill_ids=['atk'])['odds'])==expected
    assert scene==before


def test_room_values_skip_the_api_size_limits():
    # デバッグ用キャラは全スキルのパレットを持ち、API の文字数の上限を超える（2026-11-19 本番で予測が出なかった）。
    from manager.drill.match import calculate_match
    skill={'id':'long','tags':[],'チャットパレット':'2+1d6 【long】'}
    original=all_skill_data.get('long')
    all_skill_data['long']=skill
    try:
        def char(key):
            return {'id':key,'name':key,'hp':10,'maxHp':10,'params':[],'states':[],'special_buffs':[],
                    'commands':'x'*4000}
        with pytest.raises(ValueError):
            calculate_match(char('a'),char('b'),'long','long')
        assert calculate_match(char('a'),char('b'),'long','long',trusted=True)['advantage']=='拮抗'
    finally:
        if original is None:
            all_skill_data.pop('long',None)
        else:
            all_skill_data['long']=original
