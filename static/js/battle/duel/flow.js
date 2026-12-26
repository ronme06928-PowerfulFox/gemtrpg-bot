/**
 * 解決の再生の進行。サーバーが配る「今の段・経過時間・停止」だけから、出す絵を決める。
 * 段を進めるのは進行役の端末が送る合図で、各端末は受け取った状態に合わせるだけにする。
 */

import { RATE, frameOf, lengthMs } from './clock.js';
import { facesOf, openingHp, playlist } from './record.js';

const RESEND = 2500; // 送った合図に反応がない時、もう一度送るまで（ms）
const PLAIN_LENGTH = 1500; // 絵を出せない段で待つ長さ（ms）
const LATE = 20; // これより遅れた音は鳴らさない（コマ）
const EARLY = 200; // 段の終わりにこれより早く移ったら、途中で移ったとみなす（ms）
const KEYS = { ArrowLeft: 'prev', ArrowRight: 'next', Escape: 'skip' };

/** この端末の人が進行役か、引き継げるか。 */
export function roleOf(state, { userId, isGm }) {
    const { controller_user_id: controller, claim_user_ids: claims } = state.resolvePresentation || {};
    const drives = !!controller && String(controller) === String(userId);
    return { drives, claims: !drives && (state.play_mode === 'hollow' ? !!claims?.includes(userId) : isGm) };
}

/** store・socket・events・board は battle/core の物、film は盤面の映像（film.js）、bar は操作の帯、user() はこの端末の人。 */
export class ResolveFlow {
    constructor({ store, socket, events, board, film, bar, user, ready, now = () => performance.now() }) {
        Object.assign(this, { store, socket, events, board, film, bar, user, ready, now });
        this.got = null;  // 最後に届いた進行の状態と、届いた時刻
        this.gotAt = 0;
        this.past = null; // 終えた時の状態。同じ状態が残っていても、もう一度始めない
        this.reset();
    }

    reset() {
        clearTimeout(this.timer);
        cancelAnimationFrame(this.frame);
        Object.assign(this, { key: null, seen: null, revision: null, startedAt: null, frozenAt: null, until: 0, steps: [],
            reel: null, timer: 0, frame: 0, heard: null });
    }

    initialize() {
        this.store.subscribe(state => this.sync(state));
        this.events.on('battle:connection:lost', () => this.finish(true));
        document.addEventListener('keydown', event => this.press(event));
    }

    get playing() { return this.key !== null; }

    sync(state) {
        const now = state.resolvePresentation;
        const live = now?.status === 'playing' && (state.mode || 'battle') === 'battle';
        const key = live ? `${state.battle_id}:${state.round}` : null;
        if (this.playing && key !== this.key) this.finish(!!key || now?.status !== 'completed');
        if (!live) return;
        if (now !== this.got) Object.assign(this, { got: now, gotAt: this.now() });
        // 盤面の部品がまだ無ければ待つ。部品がそろった時に、もう一度呼ばれる。
        if (now === this.past || !this.ready()) return;
        if (!this.playing) {
            this.key = key;
            this.board.freeze('resolve-flow');
        }
        this.seen = now;
        if (now.revision !== this.revision) {
            const moved = this.revision !== null;
            this.revision = now.revision;
            // 止めた時と、段の途中で移った時は、鳴っている音も止める。
            if (now.paused_at || (moved && this.now() < this.until - EARLY)) window.SoundFx?.stopNamed?.();
            this.adopt(now, state);
            if (moved) this.events.emit('battle:resolve:flow:step', { index: now.current_step_index });
        }
        this.bar.show(state, this);
    }

    // 配られた経過時間に、端末の時計を合わせる。
    adopt(now, state) {
        this.frozenAt = now.paused_at ? now.elapsed_ms : null;
        this.startedAt = now.elapsed_ms === null ? null : this.gotAt - now.elapsed_ms;
        if (this.startedAt === null) return;
        if (!this.steps.length) this.open(state);
        this.until = this.startedAt + this.length;
        this.arm();
        this.frame ||= requestAnimationFrame(() => this.tick());
    }

    // 段が全てそろってから1回だけ、盤面をラウンドの始めへ戻して映像を用意する。
    open(state) {
        this.steps = playlist(state.resolveTrace || []);
        this.opening = openingHp(this.steps);
        this.board.rewind(this.opening, facesOf(this.steps));
        this.unroll(state);
        this.events.emit('battle:resolve:flow:opened');
    }

    unroll(state) {
        const last = this.reel;
        this.reel = null;
        try {
            last?.close(true);
            if (this.steps.length) this.reel = this.film(this.steps, this.opening, state);
        } catch (error) {
            this.fail(error);
        }
    }

    // 映像を作れない・描けない時は、絵を出さずに先へ進む。
    fail(error) {
        console.error('[resolve] 映像を出せません', error);
        const { reel } = this;
        this.reel = null;
        try { reel?.close(true); } catch (failure) { console.error(failure); }
    }

    get elapsed() { return this.frozenAt ?? this.now() - this.startedAt; }

    get current() {
        const { current_step_index: index } = this.store.state.resolvePresentation;
        return this.steps.find(step => step.index === index);
    }

    get range() {
        const range = this.reel?.ranges.get(this.current?.index);
        const { skipped } = this.store.state.resolvePresentation;
        return range && skipped ? [this.reel.reform, range[1]] : range;
    }

    /** 今の段を見せる長さ（ms）。飛ばした時は、駒が帰る間だけ。 */
    get length() {
        if (this.range) return lengthMs(this.range);
        return this.store.state.resolvePresentation.skipped ? 0 : PLAIN_LENGTH;
    }

    // 進行役の端末だけが、段の終わりに次へ進める。隠れたタブでも進むよう、描画とは別に計る。
    arm(wait = this.length - this.elapsed) {
        clearTimeout(this.timer);
        if (this.startedAt === null || this.frozenAt !== null || !roleOf(this.store.state, this.user()).drives) return;
        this.timer = setTimeout(() => this.send('next'), Math.max(0, wait));
    }

    send(action) {
        const { state } = this.store, now = state.resolvePresentation;
        if (!this.playing || this.startedAt === null || !roleOf(state, this.user()).drives) return;
        this.socket.sendResolveFlowControl({ room_id: state.room_id || state.room_name, battle_id: state.battle_id, round: state.round,
            action, expected_step_index: now.current_step_index, expected_revision: now.revision });
        if (action === 'next' || action === 'skip') this.arm(RESEND);
    }

    toggle() { this.send(this.frozenAt === null ? 'pause' : 'resume'); }

    claim() {
        const { state } = this.store;
        if (roleOf(state, this.user()).claims) {
            this.socket.sendResolveFlowClaim({ room_id: state.room_id || state.room_name, battle_id: state.battle_id, round: state.round });
        }
    }

    press(event) {
        if (!this.playing || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return;
        if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
        if (event.key === ' ' && event.target.closest?.('button, a, summary')) return;
        if (event.key !== ' ' && !KEYS[event.key]) return;
        if (!roleOf(this.store.state, this.user()).drives) return;
        event.preventDefault();
        if (event.key === ' ') this.toggle();
        else if (!event.repeat) this.send(KEYS[event.key]);
    }

    tick() {
        this.frame = 0;
        if (!this.playing || this.startedAt === null) return;
        if (this.reel?.stale()) this.unroll(this.store.state);
        this.draw();
        this.frame = requestAnimationFrame(() => this.tick());
    }

    draw() {
        const { range } = this;
        if (!range) return;
        const f = frameOf(range, this.elapsed);
        try {
            this.reel.draw(f);
        } catch (error) {
            this.fail(error);
            this.arm();
            return;
        }
        this.hear(this.current.index, f);
    }

    // 前のコマから今のコマまでの間に始まる音を、1回だけ鳴らす。
    hear(index, f) {
        const from = this.heard?.index === index ? this.heard.f : -Infinity;
        this.heard = { index, f };
        for (const { at, name, ...how } of this.reel.cues.get(index) ?? []) {
            if (this.frozenAt === null && at > from && at <= f && f - at < LATE) window.SoundFx?.playNamed?.(name, performance.now(), how);
        }
    }

    /** at は、続きの絵を見せずにすぐ片付ける時。 */
    finish(at = false) {
        if (!this.playing) return;
        const { reel } = this;
        if (at) window.SoundFx?.stopNamed?.();
        this.past = this.seen;
        this.reset();
        this.events.emit('battle:resolve:flow:completed'); // 盤面の固定が解ける
        try { reel?.close(at); } catch (error) { console.error(error); }
        this.bar.hide();
    }
}
