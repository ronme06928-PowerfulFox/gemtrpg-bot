/** 宝石の加護の演出を、段の時刻に合わせて盤面へ重ねる。絵は Fx の gem-blessing をそのまま使う。 */

export const GEM = { lead: 24, full: 96, band: 72 }; // 最初の1件までの間・全体の演出・段の中の帯（コマ）

/** その時刻に出す加護と、始まってからのコマ数。なければ undefined。 */
export function gemAt(gems, f) {
    const gem = gems.findLast(({ at }) => at <= f);
    return gem && f - gem.at < (gem.name ? GEM.full : GEM.band) ? { gem, age: f - gem.at } : undefined;
}

/** gems は時間割の加護（全体は name と id、帯は side を持つ）。personOf(id) は使った人の { name, side, image }。 */
export function openGems(host, gems, personOf) {
    let shown = null, fx = null, root = null;
    const clear = () => {
        root?.remove();
        shown = fx = root = null;
    };
    function mount(gem) {
        const { clientWidth: width, clientHeight: height } = host, half = width / 2;
        root = Object.assign(document.createElement('div'), { className: 'fx-root' });
        Object.assign(root.style, { left: `${gem.side ? half : 0}px`, top: '0' });
        host.append(root);
        fx = Object.create(window.Fx.get('gem-blessing'));
        const level = window.Fx.getLevel();
        if (!gem.name) return fx.mount(root, { mode: 'band', width: half, height, level, target: { x: half / 2, y: height * .45 } });
        const { name, side, image } = personOf(gem.id);
        return fx.mount(root, { mode: 'full', width, height, level, actorName: name, skillName: gem.name, team: side, image });
    }
    return {
        draw(f) {
            const now = gemAt(gems, f);
            if (now?.gem !== shown) {
                clear();
                if (now) {
                    shown = now.gem;
                    mount(shown);
                }
            }
            if (now) fx.render(now.age / 60);
        },
        close: clear,
    };
}
