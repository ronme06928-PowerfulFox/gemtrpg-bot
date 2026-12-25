/** 音の案の選び方。どの音にどの素材を当てるかを決める。 */

export const LIVE = '本番'; // static/audio/ に入っている音
export const MUTE = '無音';

/** plans は案の名前 → 音の名前 → URLの並び、live は本番の対応表。turn は、案に替える音の名前。null なら全部。 */
export class Choice {
    constructor(plans, live) {
        Object.assign(this, { plans, live, own: {}, plan: LIVE, turn: null });
    }

    /** 全部をこの案にする。案にない音は、本番の音のまま。 */
    all(plan) {
        this.plan = plan;
        this.own = {};
    }

    /** 1つの音だけを、別の案にする。 */
    one(name, plan) { this.own[name] = plan; }

    /** この音で選べる案。 */
    options(name) {
        return [...(this.live[name] ? [LIVE] : []), ...Object.keys(this.plans).filter(plan => this.plans[plan][name]), MUTE];
    }

    /** いま当たっている案。 */
    of(name) {
        const want = this.own[name] ?? (this.turn?.includes(name) ?? true ? this.plan : LIVE);
        return this.options(name).includes(want) ? want : this.live[name] ? LIVE : MUTE;
    }

    /** SoundFx の対応表に入れる中身。無音の音は入れない。 */
    table(names) {
        const rows = names.map(name => [name, this.of(name) === LIVE ? this.live[name] : this.plans[this.of(name)]?.[name]]);
        return Object.fromEntries(rows.filter(([, url]) => url));
    }
}
