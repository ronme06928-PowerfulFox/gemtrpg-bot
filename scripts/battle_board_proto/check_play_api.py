"""第16回の試遊だけを対象に、DB不要のローカルAPIを通す。"""
import unittest

from serve import app
from werkzeug.test import Client


class TrialTest(unittest.TestCase):
    def setUp(self):
        self.client = Client(app)
        self.start(2)

    def start(self, size):
        self.use_round(self.client.post('/new', json={'size': size}).get_json())

    def use_round(self, data):
        self.data = data
        self.people = self.data['people']
        self.friends = [p for p in self.people if p['side'] == 'ally']
        self.enemies = [p for p in self.people if p['side'] == 'enemy']
        self.actions = [
            dict(slot=slot, target=p['locks'].get(slot, self.enemies[0]['slots'][0]), skill=p['skills'][0]['id'])
            for p in self.friends for slot in p['slots']
        ]

    def resolve(self):
        return self.client.post('/resolve', json={
            'key': self.data['key'], 'round': self.data['round'], 'actions': self.actions,
        })

    def test_odds_are_read_only(self):
        from copy import deepcopy
        from serve import sessions
        key = self.data['key']
        before = deepcopy(sessions[key])
        for target, plan in self.data['forecasts'].items():
            source = plan['target']
            actor = next(p for p in self.friends if source in p['slots'])
            if actor['locks'].get(source, target) != target:
                continue
            payload = dict(key=key, round=self.data['round'], source=source, target=target,
                           actions=[], candidates=[actor['skills'][0]['id']])
            response = self.client.post('/odds', json=payload)
            self.assertEqual(response.status_code, 200)
            rows = response.get_json()['odds']
            if rows:
                break
        self.assertTrue(rows)
        row = next(iter(rows.values()))
        self.assertIn(row['advantage'], ['非常に有利', '有利', '拮抗', '不利', '非常に不利'])
        self.assertEqual(set(row), {'advantage', 'has_excluded_effects'})
        for patch, code in [(dict(round=0), 409), (dict(target=source), 400),
                            (dict(candidates=['unknown']), 400)]:
            self.assertEqual(self.client.post('/odds', json={**payload, **patch}).status_code, code)
        self.assertEqual(sessions[key], before)

    def test_power_for_each_target_and_stack(self):
        from serve import sessions, apply_buff, StatModBuff, all_buff_data
        from copy import deepcopy
        state = sessions[self.data['key']]
        source = self.friends[0]['slots'][0]
        state['battle_state']['slots'][source]['locked_target'] = False
        ids = ['Ps-08', 'Ms-06', 'Pb-14']
        base = {s['id']: [s['min'], s['max']] for s in self.friends[0]['skills']}
        for skill in self.friends[0]['skills']:
            self.assertNotIn('note', skill)
            if skill['id'] in ids:
                bonus = 3 if skill['id'] == 'Pb-14' else 1
                self.assertEqual(base[skill['id']], [n + bonus for n in skill['normal']])
        for plan in self.data['forecasts'].values():
            skill = plan['skill']
            self.assertEqual(skill['normal'], [skill['min'], skill['max']])

        def ranges(enemy):
            target = self.enemies[enemy]['slots'][0]
            before = deepcopy(state)
            data = self.client.post('/odds', json=dict(key=self.data['key'], round=self.data['round'],
                actions=[], source=source, target=target, candidates=ids)).get_json()
            self.assertEqual(before, state)
            self.assertNotIn('notes', data)
            self.assertNotIn('opponentNote', data)
            return data['powers'], data['opponent']

        clean, foe = ranges(1)
        bleeding, _ = ranges(0)
        for key, bonus in zip(ids, [1, 2, 0]):
            self.assertEqual(clean[key], base[key])
            self.assertEqual(bleeding[key], [n + bonus for n in clean[key]])
        actor, enemy = state['characters'][0], state['characters'][3]
        apply_buff(actor, '蓄力', 3, 0, count=3)
        StatModBuff(all_buff_data['Bu-00']).apply(enemy, {})
        buffed, boosted = ranges(1)
        self.assertEqual(boosted, [n + 1 for n in foe])
        self.assertEqual(buffed['Pb-14'], [n + 1 for n in clean['Pb-14']])
        self.assertEqual(buffed['Ps-08'], clean['Ps-08'])

    def test_encounters(self):
        for mode, count in [(4, 4), ('outnumbered', 6), ('boss', 1), ('escort', 3), ('swarm', 10)]:
            with self.subTest(mode=mode):
                self.start(mode)
                self.assertEqual((len(self.friends), len(self.enemies)), (4, count))
                self.assertEqual(len({p['id'] for p in self.people}), len(self.people))
                if mode in ('boss', 'escort'):
                    boss = self.enemies[0]
                    self.assertTrue(boss['boss'])
                    self.assertEqual((boss['hp'], len(boss['slots'])), (240, 4))
                out = self.resolve().get_json()
                self.assertTrue(any(s.get('film') for s in out['steps']))
                self.assertEqual(out['next']['round'], 2)
                if mode == 'boss':
                    self.assertTrue(any(p['boss'] for p in out['next']['people']))
                    for step in out['steps']:
                        if step.get('film'):
                            self.assertIn(boss['id'], step['film']['pair'])

    def test_reserve_inherits_the_post_even_after_knockout_clears_it(self):
        from serve import sessions, shift_events
        self.start('shift')
        state = sessions[self.data['key']]
        kai = state['characters'][-1]
        old = kai['post']
        kai.update(hp=0, post=None)
        events = shift_events(state)
        reserve = next(c for c in state['characters'] if c['id'] == events[-1]['id'])
        self.assertEqual(reserve['post'], old)

    def test_shift(self):
        self.start("shift")
        king = self.enemies[0]
        kai = self.friends[2]
        self.assertEqual(kai["hp"], 5)
        out = self.resolve().get_json()
        self.assertEqual(self.resolve().status_code, 409)
        self.assertEqual([e["kind"] for e in out["events"]], ["down", "phase", "reinforce", "summon", "reserve"])
        self.assertEqual(out["events"][0]["id"], kai["id"])
        self.assertEqual(next(c for c in out["changes"] if c["name"] == "カイ")["after"][0], 0)
        self.use_round(out["next"])
        self.assertEqual(self.enemies[0]["id"], king["id"])
        self.assertEqual(self.enemies[0]["form"], "awakened")
        self.assertEqual(self.friends[2]["name"], "ユナ")
        self.assertEqual(self.friends[2]["seat"], kai["seat"])
        self.assertNotIn(kai["id"], [p["id"] for p in self.people])
        self.assertEqual((len(self.friends), len(self.enemies)), (4, 2))
        spirit = self.friends[-1]
        self.assertEqual(spirit["form"], "spirit")
        self.assertTrue(all(p["slots"] for p in self.people))
        again = self.resolve().get_json()
        self.assertIn("vanish", [e["kind"] for e in again["events"]])
        self.assertNotIn(spirit["id"], [p["id"] for p in again["next"]["people"]])
        self.assertFalse(set(spirit["slots"]) & set(again["next"]["forecasts"]))

    def test_party(self):
        self.start(6)
        self.assertEqual(len(self.people), 12)
        self.assertTrue(self.data['forecasts'])
        self.assertEqual(len({a['slot'] for a in self.actions}), len(self.actions))
        hero = self.friends[0]
        self.assertTrue(hero['profile']['passive'])
        self.assertTrue(hero['profile']['buff'])
        self.assertEqual(hero['fp'], 3)
        strike = next(s for s in hero['skills'] if s['id'] == 'Ps-01')
        self.assertEqual((strike['name'], strike['fp']), ('横振り', 1))
        self.assertIn('出血', strike['effect'])
        self.assertNotIn('[[', strike['effect'])
        self.assertGreater(strike['max'], strike['min'])
        self.assertTrue(self.resolve().get_json()['steps'])

    def test_bad_actions_are_atomic(self):
        first = self.actions[0]
        for patch in [dict(skill='unknown'), dict(target=first['slot']),
                      dict(skill='Ps-05'), dict(slot=self.actions[-1]['slot'])]:
            self.actions[0] = {**first, **patch}
            self.assertEqual(self.resolve().status_code, 400)
        self.actions[0] = first
        self.assertEqual(self.resolve().status_code, 200)

    def test_resolution(self):
        self.actions[0]['skill'] = 'Ps-01'
        out = self.resolve().get_json()
        self.assertTrue(out['steps'])
        self.assertTrue(any(s.get('film') for s in out['steps']))
        for film in (s['film'] for s in out['steps'] if s.get('film')):
            self.assertEqual(len(film['pair']), 2)
            self.assertTrue(film['skills'][0])
            self.assertEqual({*film['arts'][0]}, {'category', 'distance', 'attribute'})
            self.assertEqual(bool(film['arts'][1]), bool(film['skills'][1]))
            self.assertTrue(any(e['type'] in ('clash', 'blow') for e in film['exchange']['events']))
            if film['exchange']['defender']:
                self.assertTrue(film['skills'][1] and film['slots'][1])
        self.assertEqual(out['next']['round'], 2)
        for before, after in zip(self.people, out['next']['people']):
            self.assertEqual([s['normal'] for s in before['skills']], [s['normal'] for s in after['skills']])
        self.assertNotEqual(out['next']['people'][0]['slots'], self.people[0]['slots'])
        self.assertEqual(self.resolve().status_code, 409)


if __name__ == '__main__':
    unittest.main()
