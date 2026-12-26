/** 始まりの演出を、いつ・どの順に流すか。盤面が変わる時を見た人にだけ、1回ずつ流す。 */

const FIRST = 380, SPAN = 620, STEP = 55; // 1つ目の円が降りるまで、最後の円までの上限、円どうしの間（ms）
const APART = 90; // 続けて聞かせる音の間（ms）

/** 「ROUND N」から、速い順に並べた速度の円が降り始めるまで（ms）。 */
export function landings(count) {
    const span = Math.min(SPAN, count * STEP);
    return Array.from({ length: count }, (_, i) => FIRST + span * i / Math.max(1, count - 1));
}

/** そのうち音を付ける円。最後の1つは必ず鳴らし、2種類目の音にする。 */
export function heardLandings(times) {
    const heard = [];
    for (const at of [...times].reverse()) {
        if (!heard.length || heard[0].at - at >= APART) heard.unshift({ at, take: heard.length ? 0 : 1 });
    }
    return heard;
}

const inBattle = state => (state.combat_phase || 'active') === 'active';

export class OpeningCues {
    /** show は 'enter'（戦闘突入）かラウンドの番号を受け取る。blocked の間は待つ。 */
    constructor(show, { blocked, later = run => requestAnimationFrame(run) }) {
        Object.assign(this, { show, blocked, later });
        this.reset();
    }

    /** 部屋に入る時・切れた時。次に届く状態は、覚えるだけにする。 */
    reset() {
        Object.assign(this, { active: null, round: 0, next: [] });
    }

    follow(state) {
        const active = inBattle(state);
        if (this.active === null) this.round = Number(state.round) || 0;
        else if (active && !this.active) this.ask('enter');
        else if (this.active && !active) this.drop(); // 決着した
        if (!state.round) this.round = 0;
        this.active = active;
    }

    start(round) {
        if (round === this.round) return;
        this.round = round;
        this.ask(round);
    }

    // 突入は、先に届いたラウンドより前に流す。
    ask(name) {
        this.next = name === 'enter' ? [name, ...this.next] : [...this.next, name];
        this.later(() => this.play());
    }

    play() {
        if (this.next.length && !this.blocked()) this.show(this.next.shift());
    }

    drop() { this.next = []; }
}
