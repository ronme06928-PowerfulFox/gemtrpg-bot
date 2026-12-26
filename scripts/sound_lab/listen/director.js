/**
 * サーバーの代わりに、記録した1ラウンドを本番と同じ知らせの順で画面へ送る。
 * 段の進め方は manager/battle/resolve_presentation.py と同じにする。
 */

const HIDDEN = ['redirect', 'redirect_cancelled_by_no_redirect', 'fizzle'];
const REWIND = 1250; // これより進んでいたら、「前へ」は今の段の頭へ戻す（ms）

export class Director {
    /** send(知らせの名前, 中身) が画面へ届ける。user は進行役のID。 */
    constructor({ send, user, now = () => performance.now() }) {
        Object.assign(this, { send, user, now, loop: false, revision: 0 });
    }

    /** ラウンドの始め（ROUND N が出る所）から。 */
    openRound({ before }) {
        const { slots, intents, timeline, room_id, battle_id, round } = before;
        this.head = { room_id, battle_id, round };
        this.show = null;
        this.send('battle_round_started', { ...this.head, phase: 'select', slots, intents, timeline, presentation: this.presentation() });
    }

    /** 計算の前に届く、解決の始まりの知らせ。 */
    begin({ after }) {
        this.steps = after.resolveTrace.filter(row => !HIDDEN.includes(row.kind)).map(row => row.step_index);
        this.show = { status: 'playing', current_step_index: 0, startedAt: null, pausedAt: null, skipped: false };
        this.send('battle_phase_changed', { ...this.head, to: 'resolve_single' });
        this.publish();
    }

    /** 計算が終わった所から。結果は先に全て届き、画面は段の順に見せる。 */
    resolve({ after }) {
        this.send('battle_resolve_trace_appended', { ...this.head, trace: after.resolveTrace });
        this.send('state_updated', { characters: after.characters });
        this.jump(this.steps[0]);
    }

    jump(step) {
        Object.assign(this.show, { status: 'playing', current_step_index: step, startedAt: this.now(), pausedAt: null, skipped: false });
        this.publish();
    }

    control({ action, expected_revision: revision }) {
        const { show, steps } = this, now = this.now();
        if (show?.status !== 'playing' || revision !== this.revision) return;
        let at = steps.indexOf(show.current_step_index);
        if (action === 'pause') show.pausedAt ??= now;
        else if (action === 'resume') {
            show.startedAt += now - (show.pausedAt ?? now);
            show.pausedAt = null;
        } else if (action === 'next' && this.loop && !show.skipped) return this.jump(show.current_step_index);
        else if ((action === 'next' && at === steps.length - 1) || (action !== 'prev' && show.skipped)) {
            Object.assign(show, { status: 'completed', pausedAt: null });
        } else {
            if (action === 'next') at += 1;
            else if (action === 'skip') at = steps.length - 1;
            else if (!show.skipped && this.elapsed() <= REWIND) at = Math.max(0, at - 1);
            Object.assign(show, { current_step_index: steps[at], startedAt: now, skipped: action === 'skip',
                pausedAt: show.pausedAt !== null && action !== 'skip' ? now : null });
        }
        this.publish();
        if (show.status === 'completed') this.send('battle_round_finished', this.head);
    }

    elapsed() {
        const { startedAt, pausedAt } = this.show;
        return startedAt === null ? null : (pausedAt ?? this.now()) - startedAt;
    }

    presentation() {
        this.revision += 1;
        const base = { round: this.head.round, revision: this.revision, controller_user_id: this.user, controller_username: '試聴' };
        if (!this.show) return { ...base, status: 'idle', current_step_index: 0, elapsed_ms: null, paused_at: null, skipped: false };
        const { status, current_step_index, pausedAt, skipped } = this.show;
        return { ...base, status, current_step_index, skipped, elapsed_ms: this.elapsed(), paused_at: pausedAt === null ? null : 1 };
    }

    publish() {
        this.send('battle_resolve_presentation_updated', { ...this.head, presentation: this.presentation() });
    }
}
