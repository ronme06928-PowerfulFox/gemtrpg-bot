"""単体の処理。枠を速度の順に取り出し、1段ずつ解決する。"""
from manager.battle.skill_rules import is_defense_or_evasion_skill
from manager.battle.reaction_slots import is_waiting, match_partner
from manager.battle.resolve_steps import ResolveSteps, mirror_core
from manager.battle.system_skills import grant_auto_defense_charge, is_auto_defense_skill_data


def run_single_phase(room, battle_id, state, battle_state, resolve_intents, characters_by_id):
    mirror_core(globals())
    if battle_state.get('phase') != 'resolve_single':
        return
    phase = _SinglePhase(room, battle_id, state, battle_state, resolve_intents, characters_by_id)
    phase.run()
    phase.close()


class _SinglePhase(ResolveSteps):
    def __init__(self, *args):
        super().__init__(*args)
        self.queue = self.resolve['single_queue'] = list(self.resolve.get('single_queue') or [])

    def run(self):
        index = 0
        while index < len(self.queue):
            slot_id = self.queue[index]
            clear_newly_applied_flags(self.state)
            if not self.slots.get(slot_id, {}).get('disabled'):
                self.take_turn(slot_id, index)
            index += 1
        for slot_id in self.queue:
            if not self.slots.get(slot_id, {}).get('disabled'):
                self.discard(slot_id)
                broadcast_log(self.room, f"[待機] {self.char(slot_id).get('name')} の"
                                         f"{format_skill_name_for_log(self.skill_id(slot_id), self.skill(slot_id), self.char(slot_id))}"
                                         "は使われなかった。", 'info')
        self.resolve['evading'] = {}

    # ---- 1つの枠の番 ----
    def unusable_reason(self, slot_id, target_slot):
        """使えない理由と、記録に載せる相手。使えるなら理由は None。"""
        target_id = self.actor_id(target_slot)
        problem = self.user_problem(slot_id)
        if problem:
            return problem, self.actor_id(slot_id)
        if not self.skill_id(slot_id):
            return 'no_intent', None
        if not target_slot:
            return 'invalid_target', None
        if is_waiting(*self.board, slot_id, skills=all_skill_data):
            return None, target_id
        if not target_id or not _is_actor_placed(self.state, target_id):
            return 'target_unplaced', target_id
        return None, target_id

    def take_turn(self, slot_id, index):
        target_slot = _intent_single_target_slot(self.intents.get(slot_id))
        reason, target_id = self.unusable_reason(slot_id, target_slot)
        if reason:
            self.emit_fizzle(slot_id, None, target_id, reason)
            self.discard(slot_id)
            return
        if is_waiting(*self.board, slot_id, skills=all_skill_data):
            return  # 対決しない防御・回避は、一方攻撃に反応するまで待つ
        skill = self.skill(slot_id)
        if target_slot == slot_id and is_auto_defense_skill_data(skill):
            rule = skill.get('auto_defense') or (skill.get('rule_data') or {}).get('auto_defense') or {}
            grant_auto_defense_charge(self.battle_state, self.actor_id(slot_id), self.skill_id(slot_id),
                                      count=int(rule.get('count_per_use', 1) or 1))
            _consume_resolve_slot(self.battle_state, slot_id)
            return
        partner = match_partner(*self.board, slot_id, skills=all_skill_data)
        if partner:
            cancelled = _get_inherent_skill_cancel_reason(skill, self.skill(partner))
            if cancelled:
                self.emit_fizzle(slot_id, partner, self.actor_id(partner), cancelled)
                self.discard(slot_id)
                self.discard(partner)
                return
            if is_defense_or_evasion_skill(skill):
                slot_id, partner = partner, slot_id  # 計算と記録は、攻撃の技を攻撃側にする
        self.resolve_step(slot_id, partner or target_slot, partner, queue=self.queue, index=index)

    # ---- 終わり ----
    def close(self):
        from manager.battle.common_manager import build_select_resolve_state_payload

        try:
            _apply_phase_timing_for_committed_intents(
                room=self.room, state=self.state, battle_state=self.battle_state,
                characters_by_id=self.characters_by_id, timing='RESOLVE_END', intents_override=self.intents)
        except Exception as e:
            logger.warning("[timing_effect] RESOLVE_END failed room=%s battle=%s error=%s",
                           self.room, self.battle_id, e)
        self.battle_state.update(phase='round_end', intents={}, resolve_snapshot_intents={}, resolve_snapshot_at=None)
        self.resolve.update(timing_marks={}, auto_defense_charges={})
        for entry in self.state.get('timeline', []) or []:
            if isinstance(entry, dict):
                entry['acted'] = True
        finished = {
            'room_id': self.room, 'battle_id': self.battle_id, 'round': self.battle_state.get('round', 0),
            'phase': 'round_end', 'timeline': self.battle_state.get('timeline', []), 'slots': self.slots, 'intents': {},
        }
        _log_battle_emit('battle_round_finished', self.room, self.battle_id, finished)
        socketio.emit('battle_round_finished', finished, to=self.room)
        payload = build_select_resolve_state_payload(self.room, battle_id=self.battle_id)
        if payload:
            _log_battle_emit('battle_state_updated', self.room, self.battle_id, payload)
            socketio.emit('battle_state_updated', payload, to=self.room)
