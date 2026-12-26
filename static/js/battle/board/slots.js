/** 駒の頭上に並べる速度の円。押すと枠か対象を選び、相手の円へドラッグすると狙う。 */

import { accepts, actorOf, canUse, declared, inactive } from '../core/declare_rules.js';
import { pullView } from './camera.js';
import { declaration } from './declaration.js';
import { closeDetail } from './detail.js';
import { showAim } from './overlay.js';

const DRAG = 6; // これより動かしたら、押した操作ではなくドラッグにする（px）
const REASONS = { non_action_object: '行動しないキャラクター', behavior_no_action: '行動チャート：行動しない', confusion: '混乱により行動不能' };

let state = null;
const badges = new Map(); // 枠 → 円。描き直しでは使い回し、ドラッグを途切れさせない

function titleOf(id, slot) {
    const { name } = actorOf(state, id);
    return inactive(slot) ? `${name} / ${REASONS[slot.inactive_reason] || '行動不能'}（攻撃対象には指定可能）`
        : `${name} #${(slot.index_in_actor ?? 0) + 1} / 速度 ${slot.initiative}`;
}

/** 円に付ける印。 */
export function marks(next, id) {
    const slot = next.slots[id], { source, skillId, targetSlotId, committed } = declared(next);
    const waiting = source && !committed && !targetSlotId && accepts(next, source, id, skillId);
    return {
        'is-committed': !!next.intents?.[id]?.committed,
        'is-locked': !!slot.locked_target,
        'is-source': id === source,
        'is-target-candidate': !!waiting && (!!skillId || slot.team !== next.slots[source].team),
        'is-target-selected': id === targetSlotId,
        'is-inactive': inactive(slot),
        'is-confused': slot.inactive_reason === 'confusion',
    };
}

const slotAt = ([x, y]) => document.elementFromPoint(x, y)?.closest('.slot-badge')?.dataset.slotId;

function bindDrag(badge, id) {
    badge.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary || !canUse(state, id)) return;
        const start = [event.clientX, event.clientY];
        let point = start, frame = 0, moved = false;
        const target = () => {
            const under = slotAt(point), { skillId } = declaration.current();
            return accepts(state, id, under, skillId) || accepts(state, id, under, null) ? under : null;
        };
        // 端では視点が動き続けるので、指が止まっていても毎コマ引き直す。
        const follow = () => {
            if (!badge.isConnected) return stop();
            pullView(...point);
            showAim({ from: id, to: target(), at: point });
            frame = requestAnimationFrame(follow);
        };
        const stop = () => {
            if (!frame) return;
            cancelAnimationFrame(frame);
            frame = 0;
            window.removeEventListener('keydown', escape, true);
            showAim(null);
        };
        const escape = key => {
            if (key.key !== 'Escape') return;
            key.stopPropagation();
            stop();
        };
        badge.setPointerCapture(event.pointerId);
        badge.onpointermove = ({ clientX, clientY }) => {
            point = [clientX, clientY];
            if (moved || Math.hypot(clientX - start[0], clientY - start[1]) < DRAG) return;
            moved = true;
            closeDetail();
            if (declaration.current().source !== id) declaration.select(id);
            window.addEventListener('keydown', escape, true);
            frame = requestAnimationFrame(follow);
        };
        badge.onpointerup = badge.onpointercancel = ({ type, clientX, clientY }) => {
            badge.onpointermove = badge.onpointerup = badge.onpointercancel = null;
            if (!moved) return;
            point = [clientX, clientY];
            const aimed = frame && type === 'pointerup' ? target() : null;
            stop();
            if (aimed) declaration.aim(aimed);
            // 離した時の click を、円を押した操作として扱わない。
            const ignore = click => click.stopImmediatePropagation();
            badge.addEventListener('click', ignore, { capture: true, once: true });
            setTimeout(() => badge.removeEventListener('click', ignore, { capture: true }));
        };
    });
}

function createBadge(id) {
    const badge = document.createElement('button'), number = document.createElement('span');
    badge.type = 'button';
    badge.className = 'slot-badge';
    badge.dataset.slotId = id;
    number.className = 'slot-badge-num';
    badge.append(number);
    badge.addEventListener('click', () => {
        closeDetail(); // 手札へ戻る
        declaration.press(id);
    });
    bindDrag(badge, id);
    return badge;
}

/** 盤面にいる人物の頭上へ、宣言中だけ円を並べる。 */
export function renderSlots(next) {
    state = next;
    const slots = state.phase === 'select' ? state.slots || {} : {};
    for (const [id, badge] of badges) if (!slots[id]) { badge.remove(); badges.delete(id); }
    const rows = Map.groupBy(Object.keys(slots), id => String(slots[id].actor_id));
    for (const piece of document.querySelectorAll('#map-token-layer .map-token')) {
        const own = rows.get(piece.dataset.id) || [];
        let box = piece.querySelector('.slot-badge-container');
        if (!own.length) { box?.remove(); continue; }
        if (!box) {
            box = document.createElement('div');
            box.className = 'slot-badge-container';
            piece.append(box);
        }
        box.style.setProperty('--slots', own.length);
        own.sort((a, b) => (slots[a].index_in_actor ?? 0) - (slots[b].index_in_actor ?? 0) || slots[b].initiative - slots[a].initiative);
        own.forEach((id, i) => {
            if (!badges.has(id)) badges.set(id, createBadge(id));
            const badge = badges.get(id);
            if (box.children[i] !== badge) box.insertBefore(badge, box.children[i] || null);
            for (const [name, on] of Object.entries(marks(state, id))) badge.classList.toggle(name, on);
            badge.title = titleOf(id, slots[id]);
            badge.setAttribute('aria-label', badge.title);
            badge.firstChild.textContent = slots[id].initiative ?? '—';
        });
    }
}
