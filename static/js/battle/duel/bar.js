/** 下の帯に出す、再生の操作。 */

import { roleOf } from './flow.js';

const BUTTONS = [['prev', '前へ', '前の件へ（←）'], ['toggle', '停止', '止める・動かす（空白）'], ['next', '次へ', '次の件へ（→）'], ['skip', 'スキップ', '終わりまで飛ばす（Esc）']];

let root = null;

function build() {
    const bar = document.getElementById('battle-bar');
    root = document.createElement('div');
    root.id = 'battle-replay';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', '再生の操作');
    const count = document.createElement('span'), who = document.createElement('span');
    count.className = 'replay-count';
    who.className = 'replay-who';
    who.setAttribute('role', 'status');
    const button = (act, text, title) => Object.assign(document.createElement('button'), { type: 'button', className: 'room-op room-op--record', textContent: text, title, name: act });
    root.append(count, ...BUTTONS.map(row => button(...row)), who, button('claim', '進行役を引き継ぐ', ''));
    bar.insertBefore(root, document.getElementById('battle-prep-actions'));
}

const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export const replayBar = {
    show(state, flow) {
        if (!root?.isConnected) build();
        const now = state.resolvePresentation, waiting = flow.startedAt === null, paused = !!now.paused_at;
        const { drives, claims } = roleOf(state, flow.user()), [number, total] = flow.current?.order ?? [0, 0];
        write(root.querySelector('.replay-count'), waiting ? '解決中' : number ? `${number} / ${total}` : '');
        for (const [act] of BUTTONS) {
            const el = root.querySelector(`[name="${act}"]`);
            el.hidden = !drives;
            el.disabled = waiting;
            el.onclick = () => (act === 'toggle' ? flow.toggle() : flow.send(act));
        }
        write(root.querySelector('[name="toggle"]'), paused ? '再開' : '停止');
        write(root.querySelector('.replay-who'), [!drives && `進行：${now.controller_username || '不在'}`, paused && '停止中'].filter(Boolean).join('　'));
        const claim = root.querySelector('[name="claim"]');
        claim.hidden = !claims;
        claim.onclick = () => flow.claim();
    },
    hide() {
        root?.remove();
        root = null;
    },
};
