// 判定の掲示。依頼と結果を舞台の上端に出し、誰を待っているかと、出目が目標に届くかを見せる（E02「探索の判定」）。
window.ExplorationCheck = (() => {
    const stage = window.CheckStage;
    const STAY = 5000, LEAVE = 500;   // 読み終えるまで残す時間と、消える時間（ミリ秒）
    const boards = new Map();   // 依頼のID → {check, pending, plays: 人物のID → 始めた時刻, el, key}
    const held = new Set();   // 成否が出るまで待たせているログ
    let host = null, raf = 0;

    const h = value => window.CatalogWorkspaceParts.h(value);
    const isGm = () => currentUserAttribute === 'GM';
    const personOf = id => battleState.characters.find(char => char.id === id);
    const canRoll = char => isGm() || (char.owner_id ? char.owner_id === currentUserId : char.owner === currentUsername);
    const calm = () => window.Fx?.getLevel?.() === 'light' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const levelOf = (char, skill) => {
        const params = char?.params;
        return parseInt(Array.isArray(params) ? params.find(row => row.label === skill)?.value : params?.[skill], 10) || 0;
    };

    const lengthOf = (board, id) => stage.timeline(board.check.results[id].dice.length);
    /** 再生の経過（秒）。再生していない結果は、終わりの姿で見せる。 */
    const elapsed = (board, id) => Math.min(lengthOf(board, id).end, (performance.now() - (board.plays.get(id) ?? -Infinity)) / 1000);
    const isPlaying = board => [...board.plays.keys()].some(id => elapsed(board, id) < lengthOf(board, id).end);
    const targets = board => board.check.char_ids.filter(id => personOf(id) || board.check.results[id]);
    const waiting = board => targets(board).filter(id => !board.check.results[id]);

    function mount() {
        const viewport = document.getElementById('exploration-viewport');
        if (!viewport) return false;
        if (host?.parentElement === viewport) return true;
        boards.clear();
        host = document.createElement('div');
        host.id = 'check-stage';
        host.innerHTML = '<canvas aria-hidden="true"></canvas><div class="check-boards"></div>';
        const list = host.lastElementChild;
        // 掲示の上の操作で、後ろの舞台を動かさない。
        for (const type of ['mousedown', 'wheel']) list.addEventListener(type, event => event.stopPropagation());
        list.addEventListener('click', onClick);
        viewport.append(host);
        return true;
    }

    function onClick(event) {
        const button = event.target.closest('[data-check-action]');
        if (!button) return;
        const board = boards.get(button.closest('.check-board').dataset.check), id = board.check.id;
        if (button.dataset.checkAction === 'skip') return skip(board);
        button.disabled = true;
        if (button.dataset.checkAction === 'cancel') socket.emit('request_exploration_check_cancel', { room: currentRoomName, check_id: id });
        else socket.emit('request_exploration_check_roll', { room: currentRoomName, check_id: id, char_id: button.closest('.check-row').dataset.char });
    }

    function verdictText({ hidden }, result) {
        if (result.success === undefined) return hidden ? '目標は非公開' : '';
        return result.success === null ? '' : result.success ? '成功' : '失敗';
    }

    function rowMarkup(board, id) {
        const { check } = board, result = check.results[id], char = personOf(id), level = result ? result.skill_level : levelOf(char, check.skill);
        const foot = result ? `<span class="check-verdict" role="status" data-success="${result.success ?? ''}">${verdictText(check, result)}</span>`
            : canRoll(char) ? '<button type="button" class="btn-set is-primary check-roll" data-check-action="roll">振る</button>'
                : '<span class="check-wait">待っています</span>';
        return `<li class="check-row" data-char="${h(id)}"><span class="check-name">${h(char?.name ?? '—')}
            <small>${check.dice_count}d6 ＋ Lv${level}</small></span><b class="check-total">–</b>
            ${stage.gaugeMarkup(check, level, result)}${foot}</li>`;
    }

    function render(board) {
        const { check } = board, ids = targets(board), playing = isPlaying(board);
        const key = JSON.stringify([check, board.pending, playing, isGm(), ids.map(id => [personOf(id)?.name, levelOf(personOf(id), check.skill)])]);
        // 押している途中のボタンを作り直さないよう、変わった時だけ組み直す。
        if (key !== board.key) {
            board.key = key;
            const results = Object.values(check.results), known = results.every(row => typeof row.success === 'boolean');
            const target = check.difficulty ? `目標 ${check.difficulty}${check.hidden ? '（非公開）' : ''}` : check.hidden ? '目標は非公開' : '';
            const summary = ids.length > 1 && known && !playing && !waiting(board).length
                ? `${results.filter(row => row.success).length} / ${results.length} 人 成功` : '';
            board.el.dataset.single = ids.length === 1;
            board.el.innerHTML = `<header><h3>${h(check.skill)}判定</h3><span class="check-goal">${target}</span><strong>${summary}</strong>
                ${playing ? '<button type="button" class="btn-set" data-check-action="skip">結果へ</button>' : ''}
                ${board.pending && isGm() ? '<button type="button" class="btn-set" data-check-action="cancel">取り消す</button>' : ''}</header>
                <ul>${ids.map(id => rowMarkup(board, id)).join('')}</ul>`;
        }
        paint(board);
    }

    const paint = board => board.el.querySelectorAll('.check-row').forEach(row => {
        const result = board.check.results[row.dataset.char];
        if (result) stage.paintRow(row, result, elapsed(board, row.dataset.char));
    });

    function open(check) {
        let board = boards.get(check.id);
        if (!board) {
            board = { plays: new Map(), el: document.createElement('section') };
            board.el.className = 'check-board';
            board.el.dataset.check = check.id;
            board.el.setAttribute('aria-label', '探索判定');
            boards.set(check.id, board);
            host.lastElementChild.append(board.el);
        }
        board.check = check;
        return board;
    }

    const pieceOf = id => host.parentElement.querySelector(`.exploration-tachie[data-char-id="${CSS.escape(id)}"]`);
    const rest = id => { const piece = pieceOf(id); if (piece) piece.style.translate = piece.style.rotate = ''; };

    /** 再生を止めて、人物の姿勢を戻し、待たせたログを出す。 */
    function stop(board) {
        [...board.plays.keys()].forEach(rest);
        board.plays.clear();
        held.forEach(row => { if (row.board === board) row.release(); });
    }

    function close(board) {
        stop(board);
        clearTimeout(board.timer);
        boards.delete(board.check.id);
        board.el.remove();
    }

    // 全員が振り終えたら、少し残してから静かに消す。
    function settle(board) {
        render(board);
        if (waiting(board).length || isPlaying(board)) return;
        board.timer ??= setTimeout(() => {
            board.el.classList.add('is-leaving');
            board.timer = setTimeout(() => close(board), LEAVE);
        }, STAY);
    }

    function skip(board) {
        stop(board);
        settle(board);
    }

    function placeOf(id, area) {
        const box = pieceOf(id)?.getBoundingClientRect();
        if (!box) return { x: area.width / 2, width: 0, top: area.height * .4, bottom: area.height * .7 };
        return { x: box.left - area.left + box.width / 2, width: box.width, top: box.top - area.top, bottom: box.bottom - area.top };
    }

    function frame() {
        raf = 0;
        if (!host.isConnected) return;
        const canvas = host.firstElementChild, area = host.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
        // 大きさの代入で、前の絵も消える。
        canvas.width = Math.round(area.width * dpr);
        canvas.height = Math.round(area.height * dpr);
        const c = canvas.getContext('2d');
        c.scale(dpr, dpr);
        for (const board of boards.values()) {
            for (const id of [...board.plays.keys()]) {
                const result = board.check.results[id], t = elapsed(board, id), over = t >= lengthOf(board, id).end;
                // 跳ねる前の場所を測るため、動きを外してから読む。
                rest(id);
                if (over) { board.plays.delete(id); settle(board); continue; }
                stage.drawThrow(c, area, placeOf(id, area), result, t);
                const { lift, lean } = stage.gesture(result, t), piece = pieceOf(id);
                if (piece) { piece.style.translate = `0 ${-lift}px`; piece.style.rotate = `${lean}deg`; }
            }
            paint(board);
        }
        if ([...boards.values()].some(board => board.plays.size)) raf = requestAnimationFrame(frame);
    }

    function markWaiting() {
        const ids = new Set([...boards.values()].flatMap(waiting));
        host.parentElement.querySelectorAll('.exploration-tachie').forEach(el => el.classList.toggle('is-awaited', ids.has(el.dataset.charId)));
    }

    /** ルームの状態に合わせる。途中から入った人にも、同じ掲示を出す。 */
    function sync(state) {
        if (!mount()) return;
        // 残りの人物が削除された依頼は、終わった物として扱う。
        const left = state.exploration_check?.char_ids.some(id => personOf(id) && !state.exploration_check.results[id]);
        const check = left ? state.exploration_check : null, fresh = check && !boards.has(check.id);
        for (const board of [...boards.values()]) {
            if (board.check.id === check?.id) continue;
            const cancelled = board.pending && waiting(board).length;
            board.pending = false;
            // 次の依頼が来たら、流れている再生は結果まで進め、終わっている結果は下げる。
            if (cancelled || (fresh && !isPlaying(board))) close(board);
            else if (fresh) skip(board);
            else settle(board);
        }
        if (check) {
            const board = open(check);
            board.pending = true;
            settle(board);
        }
        markWaiting();
    }

    /** 1人分の結果を受け取り、舞台で再生する。 */
    function receive({ check, char_id: id }) {
        if (battleState?.mode !== 'exploration' || !mount()) return;
        const board = open(check);
        clearTimeout(board.timer);
        board.timer = null;
        if (!calm()) board.plays.set(id, performance.now());
        settle(board);
        markWaiting();
        if (!raf) raf = requestAnimationFrame(frame);
    }

    /** 再生中の判定のログを、成否が出る時まで待たせる。待たせない時は false。 */
    function hold(log, write) {
        const board = boards.get(log.check_id);
        if (!board?.plays.has(log.char_id)) return false;
        const row = { board, release() {
            clearTimeout(row.timer);
            if (held.delete(row)) write(log);
        } };
        row.timer = setTimeout(row.release, Math.max(0, lengthOf(board, log.char_id).verdict - elapsed(board, log.char_id)) * 1000);
        held.add(row);
        return true;
    }

    const isWaiting = () => [...boards.values()].some(board => board.pending && waiting(board).length);

    return { sync, receive, hold, isWaiting };
})();
