"""広域の処理。敵1人ごとに、単体と同じ1段を解決する（計画74 §6「広域の接続」）。"""
from manager.battle.clash_host import MassUse
from manager.battle.reaction_slots import mass_partner
from manager.battle.resolve_steps import ResolveSteps, mirror_core


def run_mass_phase(room, battle_id, state, battle_state, resolve_intents, characters_by_id):
    mirror_core(globals())
    if battle_state.get('phase') != 'resolve_mass':
        return
    phase = _MassPhase(room, battle_id, state, battle_state, resolve_intents, characters_by_id)
    for slot_id in battle_state['resolve'].get('mass_queue', []):
        phase.take_turn(slot_id)
    phase.close()


class _MassPhase(ResolveSteps):
    def __init__(self, *args):
        super().__init__(*args)
        self.reused = []  # 応じた技の再使用。単体の先頭で動く

    def take_turn(self, slot_id):
        problem = self.user_problem(slot_id)
        if problem:
            self.emit_fizzle(slot_id, None, None, problem)
        else:
            used = self.usage(slot_id)
            self.attack_everyone(slot_id)
            if used:
                used()
        _consume_resolve_slot(self.battle_state, slot_id)

    def attack_everyone(self, slot_id):
        user_id, targets = self.actor_id(slot_id), _enemy_actor_ids_for_team(self.state, self.slots[slot_id].get('team'))

        def more():
            return _is_actor_placed(self.state, user_id) and any(_is_actor_placed(self.state, who) for who in targets)

        mass = MassUse(self.intents[slot_id]['tags']['mass_type'], more)
        while more():
            target_id = targets.pop(0)
            if not _is_actor_placed(self.state, target_id):
                continue
            clear_newly_applied_flags(self.state)
            partner = mass_partner(*self.board, slot_id, target_id, skills=all_skill_data)
            self.resolve_step(slot_id, partner, partner, queue=self.reused, index=len(self.reused) - 1,
                              mass=mass, target=self.characters_by_id[target_id])

    def close(self):
        from manager.battle.common_manager import build_select_resolve_state_payload

        self.battle_state['phase'] = 'resolve_single'
        resolve_random_intents(self.state, self.battle_state, self.intents)
        _build_resolve_queues(self.battle_state, intents_override=self.intents)
        queue = self.resolve['single_queue']
        self.resolve['single_queue'] = self.reused + [slot_id for slot_id in queue if slot_id not in self.reused]
        changed = {'room_id': self.room, 'battle_id': self.battle_id, 'round': self.battle_state.get('round', 0),
                   'from': 'resolve_mass', 'to': 'resolve_single'}
        _log_battle_emit('battle_phase_changed', self.room, self.battle_id, changed)
        socketio.emit('battle_phase_changed', changed, to=self.room)
        payload = build_select_resolve_state_payload(self.room, battle_id=self.battle_id)
        if payload:
            _log_battle_emit('battle_state_updated', self.room, self.battle_id, payload)
            socketio.emit('battle_state_updated', payload, to=self.room)
