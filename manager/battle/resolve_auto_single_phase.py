"""単体の処理。枠を速度の順に取り出し、1段ずつ clash_host に渡して記録する。"""
from manager.battle.match_rules import is_defense_or_evasion_skill, is_unmatchable_skill
from manager.battle.reaction_slots import declared_skill, is_waiting, match_partner, select_reaction
from manager.battle.resolve_queue_helpers import prepare_normal_slot_usage
from manager.battle.skill_reuse import reuse_label, schedule_reuse
from manager.battle.system_skills import grant_auto_defense_charge, is_auto_defense_skill_data


def _sync_from_core():
    from manager.battle import core as core_mod
    g = globals()
    # Mirror symbols from core so monkeypatches in tests remain effective.
    for name, value in core_mod.__dict__.items():
        if name.startswith("__"):
            continue
        g[name] = value


def run_single_phase(room, battle_id, state, battle_state, resolve_intents, characters_by_id):
    _sync_from_core()
    if battle_state.get('phase') != 'resolve_single':
        return
    phase = _SinglePhase(room, battle_id, state, battle_state, resolve_intents, characters_by_id)
    phase.run()
    phase.close()


class _SinglePhase:
    def __init__(self, room, battle_id, state, battle_state, intents, characters_by_id):
        self.room, self.battle_id = room, battle_id
        self.state, self.battle_state, self.intents = state, battle_state, intents
        self.characters_by_id = characters_by_id
        self.slots = battle_state.setdefault('slots', {})
        self.resolve = battle_state.setdefault('resolve', {})
        self.queue = self.resolve['single_queue'] = list(self.resolve.get('single_queue') or [])
        self.board = (state, self.slots, intents)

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

    # ---- 枠の情報 ----
    def actor_id(self, slot_id):
        return self.slots.get(slot_id, {}).get('actor_id')

    def char(self, slot_id):
        return self.characters_by_id.get(self.actor_id(slot_id)) or {}

    def skill_id(self, slot_id):
        return (self.intents.get(slot_id) or {}).get('skill_id')

    def skill(self, slot_id):
        return all_skill_data.get(self.skill_id(slot_id)) or {}

    def discard(self, slot_id):
        _consume_resolve_slot(self.battle_state, slot_id)
        _mark_slot_cancelled_without_use(self.battle_state, slot_id)

    # ---- 1つの枠の番 ----
    def unusable_reason(self, slot_id, target_slot):
        """使えない理由と、記録に載せる相手。使えるなら理由は None。"""
        from manager.battle.action_slot_mode import get_action_unavailable_reason

        actor_id, target_id = self.actor_id(slot_id), self.actor_id(target_slot)
        if not actor_id or not _is_actor_placed(self.state, actor_id):
            return 'attacker_unplaced', actor_id
        inactive = get_action_unavailable_reason(self.char(slot_id))
        if inactive:
            return f'attacker_{inactive}', actor_id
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
        self.resolve_step(slot_id, partner or target_slot, partner, index)

    def reaction_for(self, slot_id, used):
        """この枠の攻撃に反応する枠を選ぶ関数。反応できない技なら None。"""
        skill = self.skill(slot_id)
        if is_defense_or_evasion_skill(skill) or is_unmatchable_skill(skill):
            return None

        def choose(char, evade_only):
            choice = select_reaction(self.state, self.battle_state, self.intents, char['id'],
                                     evade_only=evade_only, skills=all_skill_data)
            if choice and choice.source == 'reserved' and choice.slot:
                used.append(prepare_normal_slot_usage(self.state, choice.slot, self.intents[choice.slot], char,
                                                      self.skill(choice.slot)))
                _consume_resolve_slot(self.battle_state, choice.slot)
            return choice
        return choose

    def resolve_step(self, slot_id, target_slot, partner, index):
        attacker, defender = self.char(slot_id), self.char(target_slot)
        skill, intent = self.skill(slot_id), self.intents[slot_id]
        used = [prepare_normal_slot_usage(self.state, slot, self.intents[slot], self.char(slot), self.skill(slot))
                for slot in filter(None, (slot_id, partner))]
        foes = not _is_same_team_slot_pair(self.slots, slot_id, target_slot)
        sides = dict(room=self.room, state=self.state, attacker_char=attacker, defender_char=defender,
                     attacker_skill_data=declared_skill(self.intents, slot_id, all_skill_data),
                     reactions=self.reaction_for(slot_id, used) if foes else None)
        if partner:
            delegated = _resolve_clash_by_existing_logic(
                **sides, defender_skill_data=declared_skill(self.intents, partner, all_skill_data))
        else:
            delegated = _resolve_one_sided_by_existing_logic(
                **sides, defender_skill_data=self.skill(target_slot) or None,
                attacker_apply_cost=not intent.get('reuse_virtual'))
        ok = bool(delegated.get('ok'))
        summary = dict(delegated.get('summary') or {})
        exchange, evading = summary.pop('exchange', None), summary.pop('evading', None)
        reacted = summary.get('reacted_slots') or []
        self.keep_evading(evading, partner)
        label = reuse_label(intent)
        entry = self.emit_step(
            'clash' if partner else 'one_sided', slot_id, target_slot, summary, ok=ok,
            log_slot=partner or next(filter(None, reacted), target_slot),
            log_kind='clash' if summary.get('match_log') else 'one_sided',
            outcome=delegated.get('outcome', 'attacker_win') if ok else 'no_effect',
            notes=None if ok else delegated.get('reason'),
            display_label=label, exchange=exchange, auto_defense=None in reacted,
            self_destructed=self_destruct_ids((attacker, skill), *([(defender, self.skill(partner))] if partner else [])))
        for update in filter(None, used if ok else ()):
            update()
        destroyed = {slot for slot in filter(None, (slot_id, partner))
                     if _apply_self_destruct_if_needed(self.room, self.char(slot), self.skill(slot))}
        for slot in filter(None, (slot_id, partner)):
            requests = [row for row in summary.get('reuse_requests') or []
                        if row.get('actor_id', attacker.get('id')) == self.actor_id(slot)]
            if requests and slot not in destroyed:
                schedule_reuse(self.slots, self.queue, self.intents, self.char(slot), slot, requests, index,
                               reuse_label(self.intents[slot]) or str(entry.get('step') or ''))
            _consume_resolve_slot(self.battle_state, slot)

    def keep_evading(self, evading, partner):
        """残った回避のダイスを、次の敵の技まで持つ。使い切ったら消す。"""
        if not evading:
            return
        kept, actor_id = self.resolve.setdefault('evading', {}), str(evading['actor_id'])
        evading = {**evading, 'slot': evading['slot'] or partner}
        if evading['live']:
            kept[actor_id] = evading
        elif (kept.get(actor_id) or {}).get('slot') == evading['slot']:
            del kept[actor_id]

    # ---- 記録 ----
    def emit_fizzle(self, slot_id, partner, target_id, reason):
        self.emit_step('fizzle', slot_id, partner, {'rolls': {}, 'logs': []}, ok=False, log_slot=partner,
                       log_kind='fizzle', outcome='no_effect', notes=reason, target_id=target_id,
                       display_label=reuse_label(self.intents.get(slot_id)),
                       **({'resolution_kind': 'cancelled_clash'} if partner else {}))

    def emit_step(self, kind, slot_id, target_slot, summary, *, ok, log_slot, log_kind, outcome, notes,
                  target_id=None, **fields):
        target_id = target_id or self.actor_id(target_slot)
        payload = {
            'attacker_id': self.actor_id(slot_id), 'target_id': target_id, 'skill_id': self.skill_id(slot_id),
            'skill': self.skill(slot_id), 'apply_cost': False, 'delegate_applied': ok, 'delegate_summary': summary,
        }
        applied = _apply_outcome_to_state(payload, self.characters_by_id, room=self.room)
        if ok:
            _emit_stat_updates_from_applied(self.room, applied, self.characters_by_id, source=f'resolve_single_{kind}')
        rows = to_legacy_duel_log_input(outcome_payload=payload, state=self.state, intents=self.intents,
                                        attacker_slot=slot_id, defender_slot=log_slot, applied=applied,
                                        kind=log_kind, outcome=outcome, notes=notes)
        lines = format_duel_result_lines(
            rows['actor_name_a'], rows['skill_display_a'], rows['total_a'],
            rows['actor_name_d'], rows['skill_display_d'], rows['total_d'],
            rows['winner_message'], damage_report=rows['damage_report'], extra_lines=rows.get('extra_lines'))
        _log_match_result(lines)
        for holder in (payload, applied):
            holder['lines'] = holder['log_lines'] = lines
        cost = applied.get('cost') or {}
        return _append_trace(
            self.room, self.battle_id, self.battle_state, kind, slot_id, defender_slot=target_slot,
            target_actor_id=target_id, notes=notes, outcome=outcome, rolls=summary.get('rolls') or {},
            cost={name: int(cost.get(name, 0)) for name in ('mp', 'hp', 'fp')},
            extra_fields={**fields, 'outcome_payload': payload, 'applied': applied, 'lines': lines, 'log_lines': lines},
        ) or {}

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
