"""1段の処理と記録。単体と広域が共有する（計画74 §6「広域の接続」）。"""
from manager.battle.reaction_slots import declared_skill, select_reaction
from manager.battle.resolve_queue_helpers import prepare_normal_slot_usage
from manager.battle.skill_reuse import reuse_label, schedule_reuse
from manager.battle.skill_rules import is_defense_or_evasion_skill, is_unmatchable_skill


def mirror_core(names):
    """core の名前を写す。テストが core を差し替えても効くように、呼び出しのたびに行う。"""
    from manager.battle import core

    names.update({name: value for name, value in vars(core).items() if not name.startswith('__')})


class ResolveSteps:
    def __init__(self, room, battle_id, state, battle_state, intents, characters_by_id):
        mirror_core(globals())
        self.room, self.battle_id = room, battle_id
        self.state, self.battle_state, self.intents = state, battle_state, intents
        self.characters_by_id = characters_by_id
        self.slots = battle_state.setdefault('slots', {})
        self.resolve = battle_state.setdefault('resolve', {})
        self.board = (state, self.slots, intents)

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

    def usage(self, slot_id):
        """属性の使用を数える処理。段の効果で持ち主が変わる前に作り、使った後に呼ぶ。"""
        return prepare_normal_slot_usage(self.state, slot_id, self.intents[slot_id], self.char(slot_id),
                                         self.skill(slot_id))

    def user_problem(self, slot_id):
        """使う側がもう動けない理由。動けるなら None。"""
        from manager.battle.action_slot_mode import get_action_unavailable_reason

        actor_id = self.actor_id(slot_id)
        if not actor_id or not _is_actor_placed(self.state, actor_id):
            return 'attacker_unplaced'
        inactive = get_action_unavailable_reason(self.char(slot_id))
        return f'attacker_{inactive}' if inactive else None

    # ---- 1段 ----
    def reaction_for(self, slot_id, used):
        """この枠の攻撃に反応する枠を選ぶ関数。反応できない技なら None。"""
        skill = self.skill(slot_id)
        if is_defense_or_evasion_skill(skill) or is_unmatchable_skill(skill):
            return None

        def choose(char, evade_only):
            choice = select_reaction(self.state, self.battle_state, self.intents, char['id'],
                                     evade_only=evade_only, skills=all_skill_data)
            if choice and choice.source == 'reserved' and choice.slot:
                used.append(self.usage(choice.slot))
                _consume_resolve_slot(self.battle_state, choice.slot)
            return choice
        return choose

    def resolve_step(self, slot_id, target_slot, partner, *, queue, index, mass=None, target=None):
        """1段を解決して記録する。`partner` は対決する枠。広域は `mass` と、狙うキャラ `target` を渡す。

        再使用の枠は、`queue` の `index` の次に足す。
        """
        attacker, defender = self.char(slot_id), target or self.char(target_slot)
        intent = self.intents[slot_id]
        used = [self.usage(slot) for slot in ((partner,) if mass else (slot_id, partner)) if slot]
        foes = not _is_same_team_slot_pair(self.slots, slot_id, target_slot)
        sides = dict(room=self.room, state=self.state, attacker_char=attacker, defender_char=defender,
                     attacker_skill_data=declared_skill(self.intents, slot_id, all_skill_data),
                     attacker_apply_cost=not (intent.get('reuse_virtual') or intent.get('cost_consumed_at_resolve_start')),
                     reactions=self.reaction_for(slot_id, used) if foes else None, mass=mass)
        if partner:
            delegated = _resolve_clash_by_existing_logic(
                **sides, defender_skill_data=declared_skill(self.intents, partner, all_skill_data))
        else:
            delegated = _resolve_one_sided_by_existing_logic(
                **sides, defender_skill_data=self.skill(target_slot) or None)
        ok = bool(delegated.get('ok'))
        summary = dict(delegated.get('summary') or {})
        exchange, evading = summary.pop('exchange', None), summary.pop('evading', None)
        reacted = summary.get('reacted_slots') or []
        opponent = summary.pop('opponent_skill', None) or {}
        self.keep_evading(evading, partner)
        label = reuse_label(intent)
        manner = 'clash' if partner else 'one_sided'
        done = [slot for slot in (slot_id, partner) if slot and not (mass and mass.more() and slot == slot_id)]
        entry = self.emit_step(
            mass.kind if mass else manner, slot_id, target_slot, summary, ok=ok, target_id=defender.get('id'),
            log_slot=partner or next(filter(None, reacted), target_slot),
            log_kind='clash' if summary.get('match_log') else 'one_sided',
            outcome=delegated.get('outcome', 'attacker_win') if ok else 'no_effect',
            notes=None if ok else delegated.get('reason'),
            display_label=label, exchange=exchange, auto_defense=None in reacted,
            defender_skill_id=_extract_skill_id_from_data(opponent), defender_skill_name=opponent.get('デフォルト名称'),
            self_destructed=self_destruct_ids(*((self.char(slot), self.skill(slot)) for slot in done)),
            **({'resolution_kind': manner} if mass else {}))
        for update in filter(None, used if ok else ()):
            update()
        destroyed = {slot for slot in done if _apply_self_destruct_if_needed(self.room, self.char(slot), self.skill(slot))}
        for slot in done:
            requests = [row for row in summary.get('reuse_requests') or []
                        if row.get('actor_id', attacker.get('id')) == self.actor_id(slot)]
            if requests and slot not in destroyed:
                schedule_reuse(self.slots, queue, self.intents, self.char(slot), slot, requests, index,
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
            _emit_stat_updates_from_applied(self.room, applied, self.characters_by_id, source=f'resolve_{kind}')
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
