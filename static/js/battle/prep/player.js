/** プレイヤーの準備画面。味方の陣形・自分の中身・準備完了。敵は GM が見せている分だけ。 */

import { button, chips, esc, itemRows, passives, profileHead, seg, skillRow, skillsOf } from './parts.js';

export function createPlayer({ send, refresh }) {
    let focus = null, tab = 'skills';
    const mine = char => window.canControlCharacter(char.id);

    function panel(char) {
        if (!char) return '<p class="prep-none">味方を配置すると、ここに中身が出ます。</p>';
        const skills = skillsOf(char, false), items = itemRows(char.inventory);
        const count = (char.SPassive?.length || 0) + (char.hidden_passive_count || 0);
        const body = {
            skills: () => (skills.length ? `<ul>${skills.map(skillRow).join('')}</ul>` : '<p class="prep-none">スキルはありません。</p>'),
            items: () => items.html,
            passives: () => passives(char),
        }[tab]();
        return `${profileHead({ ...char, image: char.imageOriginal || char.image }, mine(char) ? '自分' : '')}
            ${chips(char.params)}
            <nav>${seg('tab', { skills: `スキル ${skills.length}`, items: `持ち物 ${items.count}`, passives: `パッシブ ${count}` }, tab)}
            ${button('detail', '詳細', { key: char.id })}</nav>${body}`;
    }

    return {
        view({ prep, allies, players }) {
            const char = allies.find(row => row.id === focus) || allies.find(mine) || allies[0];
            const ready = prep.ready.includes(currentUserId), hidden = prep.reveal === 'hidden';
            return {
                background: prep.background,
                top: `<p>${esc(prep.place)}</p><div class="prep-count" role="status">準備完了 <b>${players.filter(row => row.ready).length}<small> / ${players.length}</small></b></div>`,
                field: `${hidden ? '<div class="prep-unknown"><span>敵影</span><small>戦闘突入まで不明</small></div>' : ''}
                    ${allies.length ? '' : '<p class="prep-empty">味方が配置されていません</p>'}
                    <p class="prep-hint">自分の駒をドラッグして立ち位置を入れ替え</p>`,
                panel: { subject: `${char?.id}-${tab}`, html: panel(char) },
                foot: `<span>${ready ? 'GMの戦闘突入を待っています' : '準備ができたら押してください'}</span>
                    ${button('close', 'ルームへ戻る', { tone: 'record' })}
                    ${button('ready', ready ? '準備完了を取り消す' : '準備完了', { tone: ready ? 'record' : 'progress', 'data-big': true, 'aria-pressed': String(ready) })}`,
                stage: { foes: prep.foes.map((foe, index) => ({ key: `${prep.reveal}${index}`, char: foe })), boss: prep.boss,
                    shade: prep.reveal === 'shade', picked: char?.id, mine: row => row.ally && mine(row.char) },
            };
        },
        act: {
            tab: key => { tab = key; refresh(); },
            detail: id => window.showCharacterDetail(id),
            ready: (key, el) => send('request_battle_prep_ready', { ready: el.getAttribute('aria-pressed') !== 'true' }),
        },
        canMove: row => row.ally && mine(row.char),
        onPick: row => { if (row.ally) { focus = row.key; refresh(); } },
        onSwap: () => {},
    };
}
