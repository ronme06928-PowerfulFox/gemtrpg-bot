/** 始まりの演出を、いつ・どの順に流すか。盤面が変わる時を見た人にだけ、1回ずつ流す。 */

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
