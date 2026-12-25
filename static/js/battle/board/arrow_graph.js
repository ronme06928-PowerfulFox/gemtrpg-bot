/** 宣言と引き寄せから、誰が誰を狙っているかを求める。描画はしない。 */

import { declared, targetTypeOf } from '../core/declare_rules.js';

function normalizeTargetType(raw) {
    const t = String(raw || '').trim();
    if (t === 'single_slot' || t === 'mass_individual' || t === 'mass_summation' || t === 'none') {
        return t;
    }
    return 'single_slot';
}

function isMassTargetType(type) {
    const t = normalizeTargetType(type);
    return t === 'mass_individual' || t === 'mass_summation';
}

function toSlotArray(rawSlots) {
    if (Array.isArray(rawSlots)) {
        return rawSlots.map((slot) => ({
            ...(slot || {}),
            slot_id: (slot && (slot.slot_id || slot.id)) || null
        })).filter((slot) => !!slot.slot_id);
    }
    const map = rawSlots || {};
    return Object.entries(map).map(([sid, slot]) => ({
        ...(slot || {}),
        slot_id: (slot && (slot.slot_id || slot.id)) || sid
    })).filter((slot) => !!slot.slot_id);
}

function canonicalSide(raw) {
    const v = String(raw || '').toLowerCase();
    if (!v) return null;
    if (v === 'ally' || v === 'player' || v === 'friend' || v === 'friends') return 'ally';
    if (v === 'enemy' || v === 'boss' || v === 'foe' || v === 'opponent' || v === 'npc') return 'enemy';
    return null;
}

function getActorSide(actorId, slot, charById) {
    const slotSide = canonicalSide(slot?.team || slot?.side || slot?.faction);
    if (slotSide) return slotSide;
    const char = charById.get(String(actorId || ''));
    const charSide = canonicalSide(char?.team || char?.side || char?.faction || char?.type);
    return charSide || null;
}

function isSlotUsable(slot) {
    if (!slot) return false;
    return !(
        slot.disabled
        || slot.spent
        || slot.consumed
        || slot.done
        || slot.removed
        || slot.locked
    );
}

function pickRepresentativeSlot(slots) {
    if (!Array.isArray(slots) || slots.length === 0) return null;
    const usable = slots.filter(isSlotUsable);
    const pool = usable.length > 0 ? usable : slots.slice();
    pool.sort((a, b) => {
        const ai = Number(a?.initiative ?? 0);
        const bi = Number(b?.initiative ?? 0);
        if (ai !== bi) return bi - ai;
        return String(a?.slot_id || '').localeCompare(String(b?.slot_id || ''));
    });
    return pool[0] || null;
}

function parseRedirect(record) {
    if (!record || typeof record !== 'object') return null;
    const from = record.from_slot || record.from_slot_id || record.slot_id || record.source_slot || null;
    const oldTo = record.old_target_slot || record.old_slot || record.prev_target_slot || null;
    const newTo = record.new_target_slot || record.target_slot || record.to_slot || record.redirect_to_slot || null;
    if (!from || !newTo) return null;
    return {
        from: String(from),
        oldTo: oldTo ? String(oldTo) : null,
        newTo: String(newTo),
        reason: String(record.reason || record.kind || 'redirect')
    };
}

function buildLatestRedirectMap(redirects) {
    const latest = new Map();
    const arr = Array.isArray(redirects) ? redirects : [];
    for (const raw of arr) {
        const parsed = parseRedirect(raw);
        if (!parsed) continue;
        latest.set(parsed.from, parsed);
    }
    return latest;
}

function applyDeclareOverlay(state, intentBySource) {
    const { source, skillId, targetSlotId, committed, draft } = declared(state);
    if (!draft && (committed || !(skillId || targetSlotId))) return;
    intentBySource.set(source, {
        sourceSlotId: source,
        skillId,
        targetType: skillId ? targetTypeOf(skillId) : 'single_slot',
        targetSlotId,
        committed: false,
        isLocalOverlay: true
    });
}

/** 枠ごとの宣言。選択中の枠は、確定していない内容を上に重ねる。 */
export function readIntents(state) {
    const raw = state?.intents || {};
    const bySource = new Map();
    const entries = Array.isArray(raw)
        ? raw.map((v, idx) => [String(v?.slot_id || idx), v])
        : Object.entries(raw);

    for (const [sid, intent] of entries) {
        if (!intent || typeof intent !== 'object') continue;
        const sourceSlotId = String(intent.slot_id || sid || '');
        if (!sourceSlotId) continue;

        const skillId = intent.skill_id || intent.skillId || null;
        const targetObj = intent.target || {};
        let targetType = normalizeTargetType(
            targetObj.type
            || intent.target_type
            || intent.targetType
            || 'single_slot'
        );

        const inferredType = targetTypeOf(skillId);
        if (!isMassTargetType(targetType) && isMassTargetType(inferredType)) {
            targetType = inferredType;
        }

        let targetSlotId = targetObj.slot_id || intent.target_slot_id || intent.targetSlotId || null;
        if (isMassTargetType(targetType)) {
            targetSlotId = null;
        } else if (targetType === 'none') {
            targetSlotId = null;
        }

        bySource.set(sourceSlotId, {
            sourceSlotId,
            skillId,
            targetType,
            targetSlotId: targetSlotId ? String(targetSlotId) : null,
            committed: !!intent.committed,
            isLocalOverlay: false
        });
    }

    applyDeclareOverlay(state, bySource);

    return bySource;
}

function getOpponentActorIds(sourceSlot, actorSlotsByActorId, charById) {
    const sourceActorId = String(sourceSlot?.actor_id ?? sourceSlot?.actor_char_id ?? '');
    const sourceSide = getActorSide(sourceActorId, sourceSlot, charById);

    const actorIds = Array.from(actorSlotsByActorId.keys())
        .filter((id) => String(id) !== sourceActorId);
    if (!sourceSide) return actorIds;

    return actorIds.filter((actorId) => {
        const slots = actorSlotsByActorId.get(actorId) || [];
        const sample = slots[0] || null;
        const side = getActorSide(actorId, sample, charById);
        if (!side) return true;
        return side !== sourceSide;
    });
}

/** 矢印の両端とマッチの成立。互いに指定した2本は1本にまとめる。 */
export function computeArrowGraph(state) {
    const slots = toSlotArray(state.slots || {});
    const slotsById = new Map(slots.map((slot) => [String(slot.slot_id), slot]));
    const chars = Array.isArray(state.characters) ? state.characters : [];
    const charById = new Map(chars.map((c) => [String(c?.id || ''), c]));
    const actorSlotsByActorId = new Map();

    for (const slot of slots) {
        const actorId = String(slot?.actor_id ?? slot?.actor_char_id ?? '');
        if (!actorId) continue;
        if (!actorSlotsByActorId.has(actorId)) actorSlotsByActorId.set(actorId, []);
        actorSlotsByActorId.get(actorId).push(slot);
    }

    const intentBySource = readIntents(state);
    const redirectMap = buildLatestRedirectMap(state.redirects || []);
    const singleFinalTargetBySource = new Map();
    const massTargetsBySourceSlot = new Map();
    const arrows = [];

    const resolveTargetSlot = (sourceSlotId, targetSlotId) => {
        const redirect = redirectMap.get(String(sourceSlotId));
        if (!redirect) return { finalTargetSlotId: targetSlotId, redirect: null };
        return {
            finalTargetSlotId: redirect.newTo || targetSlotId,
            redirect
        };
    };

    for (const intent of intentBySource.values()) {
        const sourceSlotId = String(intent.sourceSlotId || '');
        const sourceSlot = slotsById.get(sourceSlotId);
        if (!sourceSlot) continue;

        const targetType = normalizeTargetType(intent.targetType);
        if (isMassTargetType(targetType)) {
            const opponentActorIds = getOpponentActorIds(sourceSlot, actorSlotsByActorId, charById);
            const targetActorSet = new Set();
            for (const actorId of opponentActorIds) {
                const rep = pickRepresentativeSlot(actorSlotsByActorId.get(actorId) || []);
                if (!rep || !rep.slot_id) continue;
                targetActorSet.add(String(actorId));
                arrows.push({
                    id: `intent:${sourceSlotId}:${actorId}`,
                    kind: 'intent',
                    fromSlotId: sourceSlotId,
                    toSlotId: String(rep.slot_id),
                    status: 'pending',
                    meta: {
                        draft: intent.isLocalOverlay,
                        massType: targetType,
                        actorId: String(actorId),
                        skillId: intent.skillId || null,
                        reason: 'mass_representative'
                    }
                });
            }
            massTargetsBySourceSlot.set(sourceSlotId, targetActorSet);
            continue;
        }

        if (targetType === 'none') continue;
        if (!intent.targetSlotId) continue;

        const requestedTarget = String(intent.targetSlotId);
        const resolved = resolveTargetSlot(sourceSlotId, requestedTarget);
        const finalTargetSlotId = String(resolved.finalTargetSlotId || requestedTarget);
        if (!slotsById.has(finalTargetSlotId)) continue;

        singleFinalTargetBySource.set(sourceSlotId, finalTargetSlotId);
        arrows.push({
            id: `intent:${sourceSlotId}`,
            kind: 'intent',
            fromSlotId: sourceSlotId,
            toSlotId: finalTargetSlotId,
            status: resolved.redirect ? 'redirected' : 'pending',
            meta: {
                draft: intent.isLocalOverlay,
                skillId: intent.skillId || null,
                prevToSlotId: resolved.redirect?.oldTo || (resolved.redirect ? requestedTarget : null),
                reason: resolved.redirect?.reason || null
            }
        });
    }

    for (const arrow of arrows) {
        const fromSlot = slotsById.get(String(arrow.fromSlotId));
        const fromActorId = String(fromSlot?.actor_id ?? fromSlot?.actor_char_id ?? '');
        let matched = false;
        let matchedBySlot = null;

        if (arrow.meta?.massType) {
            const defendActorId = String(arrow.meta.actorId || '');
            const defenderSlots = actorSlotsByActorId.get(defendActorId) || [];
            for (const s of defenderSlots) {
                const sid = String(s?.slot_id || '');
                if (!sid) continue;
                if (singleFinalTargetBySource.get(sid) === String(arrow.fromSlotId)) {
                    matched = true;
                    matchedBySlot = sid;
                    break;
                }
            }
        } else {
            const reverseTarget = singleFinalTargetBySource.get(String(arrow.toSlotId));
            if (reverseTarget && String(reverseTarget) === String(arrow.fromSlotId)) {
                matched = true;
                matchedBySlot = String(arrow.toSlotId);
            } else {
                const massSet = massTargetsBySourceSlot.get(String(arrow.toSlotId));
                if (massSet && fromActorId && massSet.has(fromActorId)) {
                    matched = true;
                    matchedBySlot = String(arrow.toSlotId);
                }
            }
        }

        if (matched) {
            arrow.kind = 'match';
            arrow.status = 'matched';
            arrow.meta = {
                ...(arrow.meta || {}),
                matchedBySlot
            };
        }
    }

    // Collapse clutter:
    // 1) remove exact directional duplicates
    // 2) collapse reciprocal matched pairs (A->B and B->A) into one
    const scoreArrow = (arrow) => {
        if (arrow?.kind === 'match') return 3;
        if (arrow?.status === 'redirected') return 2;
        return 1;
    };
    const byDirectedPair = new Map();
    for (const arrow of arrows) {
        const from = String(arrow?.fromSlotId || '');
        const to = String(arrow?.toSlotId || '');
        if (!from || !to) continue;
        const key = `${from}=>${to}`;
        const prev = byDirectedPair.get(key);
        if (!prev || scoreArrow(arrow) > scoreArrow(prev)) {
            byDirectedPair.set(key, arrow);
        }
    }
    const directionalUnique = Array.from(byDirectedPair.values());
    const hiddenReciprocalKeys = new Set();
    for (const arrow of directionalUnique) {
        if (arrow?.kind !== 'match') continue;
        const from = String(arrow?.fromSlotId || '');
        const to = String(arrow?.toSlotId || '');
        if (!from || !to || from === to) continue;
        const reverseKey = `${to}=>${from}`;
        if (!byDirectedPair.has(reverseKey)) continue;
        const pairKey = [from, to].sort().join('<->');
        hiddenReciprocalKeys.add(pairKey);
    }
    const finalArrows = directionalUnique.filter((arrow) => {
        const from = String(arrow?.fromSlotId || '');
        const to = String(arrow?.toSlotId || '');
        if (!from || !to || from === to) return true;
        if (arrow?.kind !== 'match') return true;
        const pairKey = [from, to].sort().join('<->');
        if (!hiddenReciprocalKeys.has(pairKey)) return true;
        return from < to;
    });
    return finalArrows;
}
