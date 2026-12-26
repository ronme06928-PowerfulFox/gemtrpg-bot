// 探索判定の窓。GMは人物を選んで依頼し、プレイヤーは自分の人物で振る（E02「探索の判定」）。
window.openExplorationCheckWindow = (() => {
    // 続けて頼む時に入れ直さないよう、前の入力を覚えておく。
    const draft = { ids: [], skill: '', dice: 2, difficulty: '', hidden: false };
    const h = value => window.CatalogWorkspaceParts.h(value);

    // 配置済み・HP1以上で、期限の切れていない召喚体だけを候補にする。
    function isCandidate(char) {
        if (!(Number(char.hp) > 0) || !isPlacedCharacter(char)) return false;
        const timed = char.is_summoned && String(char.summon_duration_mode || '').toLowerCase() === 'duration_rounds';
        return !(timed && Number(char.remaining_summon_rounds) <= 0);
    }

    return function open() {
        const gm = currentUserAttribute === 'GM';
        const people = (battleState?.characters || []).filter(char => isCandidate(char)
            && (gm || (char.owner_id ? char.owner_id === currentUserId : char.owner === currentUsername)));
        const allies = people.filter(char => char.type === 'ally').map(char => char.id);
        let ids = draft.ids.filter(id => people.some(char => char.id === id));
        if (!ids.length && people.length && !gm) ids = [people[0].id];

        const modal = document.createElement('div');
        modal.id = 'exp-roll-modal';
        modal.className = 'modal-backdrop';
        modal.style.display = 'flex';
        modal.innerHTML = `<form class="modal-content check-window" novalidate>
            <header class="modal-header">${dockIconMarkup('dock-exploration-roll-icon')}<h3>探索判定</h3>
                <button type="button" id="exp-roll-close" aria-label="閉じる">×</button></header>
            <fieldset><legend>人物</legend><div class="check-people">${people.length ? people.map(char =>
                `<button type="button" class="btn-set" data-person="${h(char.id)}">${h(char.name)}</button>`).join('') : '対象の人物がいません。'}
                ${gm && allies.length > 1 ? '<button type="button" class="btn-set" data-everyone>味方全員</button>' : ''}</div></fieldset>
            <div class="check-fields">
                <label>技能<select name="skill">${EXPLORATION_PARAMS.map(skill => `<option${skill === draft.skill ? ' selected' : ''}>${skill}</option>`).join('')}</select></label>
                <label>ダイス数<input name="dice" type="number" min="1" max="10" value="${draft.dice}"></label>
                <label>目標値（任意）<input name="difficulty" type="number" min="1" max="99" placeholder="なし" value="${draft.difficulty}"></label>
            </div>
            ${gm ? `<label class="check-hidden"><input name="secret" type="checkbox"${draft.hidden ? ' checked' : ''}>目標値を非公開（プレイヤーには出目と合計だけを見せる）</label>` : ''}
            <footer><span class="check-note"></span>${gm ? '<button type="button" class="btn-set" data-now>この場で振る</button>' : ''}
                <button type="submit" class="btn-set is-primary">${gm ? '依頼する' : '振る'}</button></footer></form>`;
        const form = modal.firstElementChild, { secret } = form.elements, find = selector => form.querySelector(selector);
        applySystemWindow(form);

        function refresh() {
            const busy = gm && window.ExplorationCheck.isWaiting();
            form.querySelectorAll('[data-person]').forEach(el => el.setAttribute('aria-pressed', ids.includes(el.dataset.person)));
            find('[type="submit"]').disabled = !ids.length || !!busy;
            if (gm) find('[data-now]').disabled = ids.length !== 1 || secret.checked;
            find('.check-note').textContent = busy ? '前の依頼が終わるか、取り消すと依頼できます。' : '';
        }

        function read() {
            const { skill, dice, difficulty } = form.elements;
            Object.assign(draft, { ids, skill: skill.value, dice: dice.value, difficulty: difficulty.value, hidden: gm && secret.checked });
            const goal = draft.difficulty === '' ? null : Number(draft.difficulty), count = Number(draft.dice);
            const wrong = !Number.isInteger(count) || count < 1 || count > 10 ? 'ダイス数は1〜10にしてください。'
                : goal !== null && (!Number.isInteger(goal) || goal < 1 || goal > 99) ? '目標値は1〜99にするか、空にしてください。'
                    : draft.hidden && goal === null ? '非公開にする目標値を入れてください。' : '';
            if (wrong) { window.showAppNotice(wrong, { kind: 'error' }); return null; }
            return { room: currentRoomName, skill: draft.skill, dice_count: count, difficulty: goal };
        }

        function send(event, extra) {
            const body = read();
            if (!body) return;
            socket.emit(event, { ...body, ...extra() });
            modal.remove();
        }
        const rollNow = () => send('request_exploration_roll', () => ({ char_id: ids[0] }));

        form.addEventListener('input', refresh);
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (gm) send('request_exploration_check', () => ({ char_ids: ids, hidden: draft.hidden }));
            else rollNow();
        });
        modal.addEventListener('click', event => {
            const person = event.target.closest('[data-person]')?.dataset.person;
            if (event.target === modal || event.target.closest('#exp-roll-close')) modal.remove();
            else if (event.target.closest('[data-now]')) rollNow();
            else if (event.target.closest('[data-everyone]')) ids = allies.every(id => ids.includes(id)) ? [] : allies;
            else if (person && !gm) ids = [person];
            else if (person) ids = ids.includes(person) ? ids.filter(id => id !== person) : [...ids, person];
            refresh();
        });
        modal.addEventListener('keydown', event => { if (event.key === 'Escape') modal.remove(); });
        refresh();
        document.body.append(modal);
        find('button[data-person]')?.focus();
    };
})();
