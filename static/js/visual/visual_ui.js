/* static/js/visual/visual_ui.js */

// --- Log Rendering ---

const _appendRichVisualSystemLogMessage = (parent, text) => {
    const template = document.createElement('template');
    template.innerHTML = String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/&amp;gt;/g, '&gt;')
        .replace(/&amp;lt;/g, '&lt;')
        .replace(/&amp;amp;/g, '&amp;')
        .replace(/&amp;quot;/g, '&quot;')
        .replace(/&amp;#39;/g, '&#39;')
        .replace(/&amp;#x27;/gi, '&#x27;')
        .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
        .replace(/&lt;(\/?)strong&gt;/gi, '<$1strong>')
        .replace(/&lt;(\/?)b&gt;/gi, '<$1b>')
        // request_log is client-controlled, so only restore the exact numeric dice-result markup.
        .replace(
            /&lt;span\s+class=(?:"|'|&quot;|&#39;|&#x27;)dice-result-total(?:"|'|&quot;|&#39;|&#x27;)&gt;(-?\d+|-)&lt;\/span&gt;/gi,
            '<span class="dice-result-total">$1</span>'
        );
    parent.appendChild(template.content.cloneNode(true));
};

const _normalizeVisualLogMessage = (logData) => {
    if (!logData || typeof logData !== 'object') return '';
    return String(logData.message || '').trim();
};

const _isDuplicateVisualBleedLog = (prevLog, nextLog) => {
    if (!prevLog || !nextLog) return false;
    if (String(prevLog.type || '') !== 'state-change' || String(nextLog.type || '') !== 'state-change') {
        return false;
    }
    const prevMessage = _normalizeVisualLogMessage(prevLog);
    const nextMessage = _normalizeVisualLogMessage(nextLog);
    if (!prevMessage || prevMessage !== nextMessage) {
        return false;
    }
    return prevMessage.startsWith('[\u51fa\u8840]:') && prevMessage.includes('\u51fa\u8840 (');
};

// マッチの記録。1行目を押すと、両者の技と全部の行を窓で見せる。
function openMatchLog({ message, resolve_trace_detail: detail }) {
    const make = (tag, className, ...children) => {
        const el = document.createElement(tag);
        el.className = className;
        el.append(...children.filter(child => child !== null));
        return el;
    };
    const side = (role, { name, skill_id: id, skill_name: skillName, speed, base, dice, match_power: match }) => {
        const card = make('section', `match-log-side is-${role}`, make('h3', '', name));
        if (!id) return card;
        const power = base === undefined ? null
            : `威力 ${[base, ...dice.map(faces => `d${faces}`)].join('＋')}${match ? `　マッチ威力 ${match > 0 ? '+' : ''}${match}` : ''}`;
        const note = [speed != null && `速度 ${speed}`, power].filter(Boolean).join('　');
        card.append(make('p', 'match-log-skill', `「${skillName}」`), make('p', 'match-log-power', note));
        const data = window.allSkillData?.[id];
        if (data) card.append(make('div', 'match-log-effect'));
        if (data) card.lastChild.innerHTML = window.formatSkillDetailHTML(data);
        return card;
    };
    const dialog = make('dialog', 'paper-dialog match-log-dialog');
    dialog.dataset.theme = 'paper';
    const lines = make('div', 'match-log-lines');
    _appendRichVisualSystemLogMessage(lines, message);
    const close = make('button', 'match-log-close', '閉じる');
    close.type = 'button';
    close.onclick = () => dialog.close();
    dialog.append(make('div', 'match-log-top', make('h2', '', detail.kind_label), close), lines,
        make('div', 'match-log-sides', side('attacker', detail.attacker), side('defender', detail.defender)));
    dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
}

window.appendVisualLogLine = function (container, logData, filterType, live = false) {
    const isChat = logData.type === 'chat';
    if (filterType === 'chat' && !isChat) return;
    if (filterType === 'system' && isChat) return;
    const isHistoryView = container && container.dataset && container.dataset.fullHistory === '1';

    const logLine = document.createElement('div');
    let className = `log-line ${logData.type}`;
    let displayMessage = String(logData.message || '');
    let secretVisible = false;

    if (logData.secret) {
        className += ' secret-log';
        const isSender = (typeof currentUsername !== 'undefined' && logData.user === currentUsername);
        const isGM = (typeof currentUserAttribute !== 'undefined' && currentUserAttribute === 'GM');
        secretVisible = isGM || isSender;
        if (!secretVisible) displayMessage = '（シークレットダイス）';
    }

    logLine.className = className;
    // 履歴モーダルの行は display:grid（メタ列+本文列）。本文側に複数ノード（<br>で
    // 区切られた複数行や複数span）を直接 appendChild すると、各ノードが個別の
    // グリッドアイテムとして自動配置され、本文が本来の1fr列ではなく極端に狭い列へ
    // 折り返されてしまう。そのため本文は必ず1つのラッパーへまとめてから追加する。
    const contentTarget = isHistoryView ? document.createElement('span') : logLine;
    if (isHistoryView) {
        contentTarget.className = 'visual-log-history-message';
        logLine.classList.add('visual-log-history-row');
        const meta = document.createElement('span');
        meta.className = 'visual-log-history-meta';
        const typeLabel = ({
            chat: 'CHAT',
            info: 'INFO',
            system: 'SYSTEM',
            match: 'MATCH',
            round: 'ROUND',
            'state-change': 'STATE',
        })[String(logData.type || '')] || String(logData.type || 'LOG').toUpperCase();
        const time = logData.timestamp
            ? new Date(logData.timestamp).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
            : '--:--:--';
        meta.textContent = `${time} ${typeLabel}`;
        logLine.appendChild(meta);
        logLine.appendChild(contentTarget);
    }
    if (logData.type === 'chat') {
        if (logData.secret && secretVisible) {
            const secretMark = document.createElement('span');
            secretMark.className = 'secret-mark';
            secretMark.textContent = '[SECRET]';
            contentTarget.appendChild(secretMark);
            contentTarget.appendChild(document.createTextNode(' '));
        } else if (logData.secret) {
            const masked = document.createElement('span');
            masked.className = 'secret-masked';
            masked.textContent = displayMessage;
            contentTarget.appendChild(masked);
        }
        if (!logData.secret || secretVisible) {
            const user = document.createElement('span');
            user.className = 'chat-user';
            user.textContent = `${String(logData.user || '匿名')}:`;
            const message = document.createElement('span');
            message.className = 'chat-message';
            message.textContent = String(logData.message || '');
            contentTarget.appendChild(user);
            contentTarget.appendChild(document.createTextNode(' '));
            contentTarget.appendChild(message);
        }
    } else if (logData.resolve_trace_detail) {
        const [head, ...rest] = displayMessage.split('<br>');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'match-log-head';
        _appendRichVisualSystemLogMessage(button, head);
        button.onclick = () => openMatchLog(logData);
        contentTarget.appendChild(button);
        if (rest.length) {
            const body = document.createElement('div');
            body.className = 'match-log-rest';
            _appendRichVisualSystemLogMessage(body, rest.join('<br>'));
            contentTarget.appendChild(body);
        }
    } else {
        _appendRichVisualSystemLogMessage(contentTarget, displayMessage);
    }
    logLine.style.padding = "2px 5px";
    logLine.style.fontSize = "0.9em";
    container.appendChild(logLine);
    if (window.Fx) window.Fx.playChatDice(logData, logLine, live && (!logData.secret || secretVisible));

    if (container.dataset.fullHistory !== '1') {
        while (container.children.length > VISUAL_MAX_LOG_ITEMS) {
            container.removeChild(container.firstElementChild);
        }
    }
}
window.renderVisualLogHistory = function (logs) {
    const logArea = document.getElementById('visual-log-area');
    if (!logArea) return;
    logArea.innerHTML = '';
    if (!logs || logs.length === 0) {
        logArea.innerHTML = '<div class="visual-log-empty">ログはありません</div>';
        return;
    }
    const filter = window.currentVisualLogFilter || 'all';
    let previousRenderedLog = null;
    logs.forEach(log => {
        if (_isDuplicateVisualBleedLog(previousRenderedLog, log)) {
            return;
        }
        appendVisualLogLine(logArea, log, filter);
        previousRenderedLog = log;
    });
    window._lastLogCount = Array.isArray(logs) ? logs.length : 0;
    logArea.scrollTop = logArea.scrollHeight;
    setTimeout(() => { logArea.scrollTop = logArea.scrollHeight; }, 30);
    setTimeout(() => { logArea.scrollTop = logArea.scrollHeight; }, 80);
}

window.appendVisualLogBatch = function (logs, live = false) {
    const logArea = document.getElementById('visual-log-area');
    if (!logArea || !Array.isArray(logs) || logs.length === 0) return;
    logArea.querySelector('.visual-log-empty')?.remove();  // 空の表示は、最初のログが届いたら外す

    const filter = window.currentVisualLogFilter || 'all';
    const existingLogs = Array.isArray(window.battleState?.logs) ? window.battleState.logs : [];
    let previousRenderedLog = existingLogs.length > logs.length
        ? existingLogs[existingLogs.length - logs.length - 1]
        : null;
    logs.forEach(log => {
        if (_isDuplicateVisualBleedLog(previousRenderedLog, log)) {
            previousRenderedLog = log;
            return;
        }
        appendVisualLogLine(logArea, log, filter, live);
        if (live) noticeBattleChat(log);
        previousRenderedLog = log;
    });
    window._lastLogCount = Number(window._lastLogCount || 0) + logs.length;
    logArea.scrollTop = logArea.scrollHeight;
};

function _visualLogMatchesQuery(log, query, typeFilter) {
    if (!log || typeof log !== 'object') return false;
    const logType = String(log.type || '').toLowerCase();
    if (typeFilter && typeFilter !== 'all') {
        if (typeFilter === 'chat') {
            if (logType !== 'chat') return false;
        } else if (typeFilter === 'system') {
            if (logType === 'chat') return false;
        } else if (logType !== typeFilter) {
            return false;
        }
    }
    const needle = String(query || '').trim().toLowerCase();
    if (!needle) return true;
    const haystack = [
        log.message,
        log.type,
        log.user,
        log.source,
    ].map(v => String(v || '').toLowerCase()).join('\n');
    return haystack.includes(needle);
}

function _downloadVisualLogFile(filename, content, contentType) {
    const blob = new Blob([String(content || '')], { type: contentType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `room_logs_${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        URL.revokeObjectURL(url);
        a.remove();
    }, 0);
}

async function _exportVisualRoomLogs(format) {
    const roomName = String(typeof currentRoomName !== 'undefined' ? currentRoomName : '').trim();
    if (!roomName) return;
    const fmt = format === 'text' ? 'text' : 'json';
    const url = `/api/room/export_logs?room_name=${encodeURIComponent(roomName)}&format=${encodeURIComponent(fmt)}`;
    const response = await fetchWithSession(url);
    if (!response.ok) {
        let message = 'ログのエクスポートに失敗しました。';
        try {
            const data = await response.json();
            if (data && data.error) message = data.error;
        } catch (_e) { }
        throw new Error(message);
    }
    const content = await response.text();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const filename = match ? match[1] : `room_logs.${fmt === 'json' ? 'json' : 'txt'}`;
    _downloadVisualLogFile(filename, content, response.headers.get('Content-Type') || undefined);
}

window.openVisualLogHistoryModal = function () {
    const existing = document.getElementById('visual-log-history-modal-backdrop');
    if (existing) existing.remove();

    const logs = Array.isArray(battleState?.logs) ? battleState.logs : [];
    const canExport = String(
        (typeof currentUserAttribute !== 'undefined')
            ? currentUserAttribute
            : (typeof window !== 'undefined' ? window.currentUserAttribute : '')
    ).trim().toUpperCase() === 'GM';
    const backdrop = document.createElement('div');
    backdrop.id = 'visual-log-history-modal-backdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
        <div class="modal-content visual-log-history-modal" role="dialog" aria-modal="true" aria-labelledby="visual-log-history-title">
            <style>
                .visual-log-history-modal {
                    width: min(980px, calc(100vw - 28px));
                    max-height: 88vh;
                    padding: 0;
                    overflow: hidden;
                    display: flex;
                    flex-direction: column;
                    border: 1px solid rgba(36, 48, 56, 0.16);
                    border-radius: 14px;
                    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.28);
                }
                .visual-log-history-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 14px;
                    padding: 18px 20px 14px;
                    border-bottom: 1px solid rgba(72, 58, 35, 0.12);
                    background: var(--ui-soft);
                }
                .visual-log-history-title {
                    margin: 0;
                    font-size: 1.22rem;
                    color: var(--ui-sub);
                    letter-spacing: 0;
                }
                .visual-log-history-subtitle {
                    margin-top: 4px;
                    font-size: 0.86rem;
                    color: var(--ui-sub);
                }
                .visual-log-history-close {
                    width: 34px;
                    height: 34px;
                    border: 1px solid var(--ui-control);
                    border-radius: 8px;
                    background: var(--ui-bg);
                    color: var(--ui-sub);
                    font-size: 1.15rem;
                    cursor: pointer;
                }
                .visual-log-history-toolbar {
                    display: grid;
                    grid-template-columns: minmax(180px, 1fr) 150px auto;
                    gap: 10px;
                    align-items: center;
                    padding: 14px 20px;
                    border-bottom: 1px solid rgba(72, 58, 35, 0.1);
                    background: var(--ui-bg);
                }
                .visual-log-history-input,
                .visual-log-history-select {
                    box-sizing: border-box;
                    width: 100%;
                    height: 40px;
                    border: 1px solid var(--ui-control);
                    border-radius: 8px;
                    background: var(--ui-bg);
                    color: var(--ui-sub);
                    padding: 0 12px;
                    font-size: 0.95rem;
                }
                .visual-log-history-actions {
                    display: flex;
                    align-items: center;
                    justify-content: flex-end;
                    gap: 8px;
                    min-width: 220px;
                }
                .visual-log-history-count {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-width: 70px;
                    height: 30px;
                    padding: 0 10px;
                    border-radius: 999px;
                    background: var(--ui-soft);
                    color: var(--ui-sub);
                    font-size: 0.85rem;
                    font-weight: 700;
                }
                .visual-log-history-export {
                    height: 34px;
                    border: 1px solid var(--ui-control);
                    border-radius: 8px;
                    background: var(--ui-primary);
                    color: var(--ui-on-primary);
                    padding: 0 12px;
                    cursor: pointer;
                    font-weight: 700;
                }
                .visual-log-history-export.secondary {
                    border-color: var(--ui-control);
                    background: var(--ui-soft);
                    color: var(--ui-text);
                }
                .visual-log-history-status {
                    min-height: 1.2em;
                    padding: 0 20px 10px;
                    background: var(--ui-bg);
                    color: var(--ui-sub);
                    font-size: 0.86rem;
                }
                .visual-log-history-list {
                    margin: 0 20px 20px;
                    min-height: 300px;
                    max-height: 58vh;
                    overflow: auto;
                    border: 1px solid var(--ui-control);
                    border-radius: 10px;
                    background: var(--ui-bg);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8);
                }
                .visual-log-history-list .visual-log-history-row {
                    display: grid;
                    grid-template-columns: 116px 1fr;
                    align-items: start;
                    gap: 10px;
                    padding: 9px 12px !important;
                    border-bottom: 1px solid #eee6da !important;
                    font-size: 0.94rem !important;
                    line-height: 1.55;
                }
                .visual-log-history-list .visual-log-history-message {
                    display: block;
                    min-width: 0;
                    overflow-wrap: break-word;
                }
                .visual-log-history-list .visual-log-history-meta {
                    font-family: Consolas, "Courier New", monospace;
                    font-size: 0.75rem;
                    color: var(--ui-sub);
                    white-space: nowrap;
                }
                .visual-log-history-empty {
                    padding: 30px 16px;
                    color: var(--ui-sub);
                    text-align: center;
                }
                @media (max-width: 720px) {
                    .visual-log-history-toolbar {
                        grid-template-columns: 1fr;
                    }
                    .visual-log-history-actions {
                        justify-content: flex-start;
                        min-width: 0;
                        flex-wrap: wrap;
                    }
                    .visual-log-history-list .visual-log-history-row {
                        grid-template-columns: 1fr;
                    }
                }
            </style>
            <div class="visual-log-history-header">
                <div>
                    <h2 id="visual-log-history-title" class="visual-log-history-title">ログ履歴</h2>
                    <div class="visual-log-history-subtitle">現在のルームログを検索・確認します。GMは保存済みアーカイブを含めて書き出せます。</div>
                </div>
                <button class="visual-log-history-close modal-close-btn" type="button" aria-label="閉じる">×</button>
            </div>
            <div class="visual-log-history-toolbar">
                <input id="visual-log-history-search" class="visual-log-history-input" type="search" placeholder="ログを検索">
                <select id="visual-log-history-filter" class="visual-log-history-select">
                    <option value="all">全て</option>
                    <option value="chat">チャット</option>
                    <option value="system">システム</option>
                    <option value="match">戦闘</option>
                    <option value="state-change">状態変更</option>
                </select>
                <div class="visual-log-history-actions">
                    <span id="visual-log-history-count" class="visual-log-history-count"></span>
                    ${canExport ? `
                        <button id="visual-log-export-json-btn" type="button" class="visual-log-history-export">JSON保存</button>
                        <button id="visual-log-export-text-btn" type="button" class="visual-log-history-export secondary">TXT保存</button>
                    ` : ''}
                </div>
            </div>
            <div id="visual-log-history-export-status" class="visual-log-history-status">${canExport ? 'ログエクスポートは右上の JSON保存 / TXT保存 から実行できます。' : 'ログエクスポートはGM権限のユーザーにのみ表示されます。'}</div>
            <div id="visual-log-history-list" class="battle-log visual-log-history-list"></div>
        </div>
    `;
    applySystemWindow(backdrop.querySelector('.visual-log-history-modal'));
    document.body.appendChild(backdrop);

    const listEl = backdrop.querySelector('#visual-log-history-list');
    listEl.dataset.fullHistory = '1';
    const searchEl = backdrop.querySelector('#visual-log-history-search');
    const filterEl = backdrop.querySelector('#visual-log-history-filter');
    const countEl = backdrop.querySelector('#visual-log-history-count');
    const statusEl = backdrop.querySelector('#visual-log-history-export-status');

    const render = () => {
        const query = searchEl.value || '';
        const filter = filterEl.value || 'all';
        const matched = logs.filter(log => _visualLogMatchesQuery(log, query, filter));
        listEl.innerHTML = '';
        if (!matched.length) {
            listEl.innerHTML = '<div class="visual-log-history-empty">該当するログはありません</div>';
        } else {
            matched.forEach(log => appendVisualLogLine(listEl, log, 'all'));
        }
        countEl.textContent = `${matched.length} / ${logs.length}`;
        listEl.scrollTop = listEl.scrollHeight;
    };

    backdrop.querySelector('.modal-close-btn')?.addEventListener('click', () => backdrop.remove());
    backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) backdrop.remove();
    });
    searchEl.addEventListener('input', render);
    filterEl.addEventListener('change', render);

    const bindExport = (id, format) => {
        const btn = backdrop.querySelector(id);
        if (!btn) return;
        btn.addEventListener('click', async () => {
            btn.disabled = true;
            statusEl.textContent = 'エクスポート中...';
            try {
                await _exportVisualRoomLogs(format);
                statusEl.textContent = 'ダウンロードしました。';
            } catch (error) {
                statusEl.textContent = error.message || 'エクスポートに失敗しました。';
            } finally {
                btn.disabled = false;
            }
        });
    };
    bindExport('#visual-log-export-json-btn', 'json');
    bindExport('#visual-log-export-text-btn', 'text');

    render();
    searchEl.focus();
};

// --- Sidebar Controls ---

window.setupVisualSidebarControls = function () {
    const startRBtn = document.getElementById('visual-round-start-btn');
    const endRBtn = document.getElementById('visual-round-end-btn');
    const resolveIsGM = () => {
        const attr = (typeof currentUserAttribute !== 'undefined')
            ? currentUserAttribute
            : (typeof window !== 'undefined' ? window.currentUserAttribute : null);
        const role = (typeof window !== 'undefined') ? window.currentUserRole : null;
        const user = (typeof currentUsername !== 'undefined')
            ? currentUsername
            : (typeof window !== 'undefined' ? (window.currentUsername || window.currentUserName) : '');
        const attrNorm = String(attr || '').trim().toUpperCase();
        const roleNorm = String(role || '').trim().toUpperCase();
        return attrNorm === 'GM' || roleNorm === 'GM' || (typeof user === 'string' && /\(GM\)/i.test(user));
    };
    const isGM = resolveIsGM();

    if (window.canShowRoundControls(battleState, isGM)) {
        if (startRBtn) {
            startRBtn.hidden = false;
            startRBtn.onclick = async () => {
                if (await window.showAppConfirm("次ラウンドを開始しますか？", {
                    title: '次ラウンド開始',
                    confirmText: '開始',
                })) socket.emit('request_new_round', { room: currentRoomName });
            };
        }
        if (endRBtn) {
            endRBtn.hidden = false;
            endRBtn.onclick = async () => {
                if (await window.showAppConfirm("ラウンドを終了しますか？", {
                    title: 'ラウンド終了',
                    confirmText: '終了',
                })) socket.emit('request_end_round', { room: currentRoomName });
            };
        }
    } else {
        if (startRBtn) startRBtn.hidden = true;
        if (endRBtn) endRBtn.hidden = true;
    }

    if (typeof window.renderCombatSessionControls === 'function') {
        window.renderCombatSessionControls(battleState);
    }

    const chatInput = document.getElementById('visual-chat-input');
    const chatSend = document.getElementById('visual-chat-send');
    const diceCommandRegex = /^((\/sroll|\/sr|\/roll|\/r)\s+)?((\d+)?d\d+([\+\-]\d+)?(\s*[\+\-]\s*(\d+)?d\d+([\+\-]\d+)?)*)/i;

    const sendChat = () => {
        let msg = chatInput.value.trim();
        if (!msg) return;
        let isSecret = false;
        if (/^(\/sroll|\/sr)(\s+|$)/i.test(msg)) isSecret = true;

        if (diceCommandRegex.test(msg)) {
            const result = rollDiceCommand(msg);
            const cleanCmd = msg.replace(/^(\/sroll|\/sr|\/roll|\/r)\s*/i, '');
            const resultHtml = `${cleanCmd} = ${result.details} = <span class="dice-result-total">${result.total}</span>`;
            socket.emit('request_log', {
                room: currentRoomName,
                message: `[${currentUsername}] ${resultHtml}`,
                type: 'dice',
                secret: isSecret,
                user: currentUsername
            });
        } else {
            msg = msg.replace(/^(\/roll|\/r)(\s+|$)/i, '');
            if (isSecret) msg = msg.replace(/^(\/sroll|\/sr)(\s+|$)/i, '');
            if (!msg && isSecret) { window.showAppNotice("シークレットメッセージの内容を入力してください。", {kind: 'error'}); return; }
            if (msg) {
                socket.emit('request_chat', {
                    room: currentRoomName, user: currentUsername, message: msg, secret: isSecret
                });
            }
        }
        chatInput.value = '';
    };

    if (chatSend) chatSend.onclick = sendChat;
    if (chatInput) {
        chatInput.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(); }
        };
    }

    const filters = document.querySelectorAll('.filter-btn[data-target="visual-log"]');
    filters.forEach(btn => {
        btn.onclick = () => {
            filters.forEach(filter => {
                const selected = filter === btn;
                filter.classList.toggle('active', selected);
                filter.setAttribute('aria-pressed', String(selected));
            });
            window.currentVisualLogFilter = btn.dataset.filter;
            if (battleState && battleState.logs) renderVisualLogHistory(battleState.logs);
        };
    });

    const vHistoryBtn = document.getElementById('visual-show-history-btn');
    if (vHistoryBtn) {
        vHistoryBtn.onclick = () => {
            if (typeof openVisualLogHistoryModal === 'function') {
                openVisualLogHistoryModal();
            } else {
                console.warn('openVisualLogHistoryModal not defined');
            }
        };
    }

    const saveBtn = document.getElementById('visual-save-btn');
    const roomPresetBtn = document.getElementById('visual-room-preset-btn');
    const resetBtn = document.getElementById('visual-reset-btn');

    const actionContainer = document.getElementById('visual-room-actions');
    if (roomPresetBtn) {
        roomPresetBtn.style.display = isGM && battleState?.play_mode !== 'hollow' ? 'inline-flex' : 'none';
    }
    if (actionContainer && !document.getElementById('visual-pve-btn')) {
        // PvE/PvP切替はGMのみ表示
        if (isGM) {
            const pveBtn = document.createElement('button');
            pveBtn.id = 'visual-pve-btn';
            pveBtn.className = 'room-op room-op--record';

            const updateBtnText = () => {
                const mode = battleState?.battle_mode || 'pvp';
                pveBtn.textContent = (mode === 'pve') ? '戦闘モード: PvE' : '戦闘モード: PvP';
            };

            // 初期表示を遅延反映
            setTimeout(updateBtnText, 500);
            // battleState更新を拾って表示を同期するため、簡易的に定期更新する

            pveBtn.onclick = async () => {
                const currentMode = (battleState && battleState.battle_mode) ? battleState.battle_mode : 'pvp';
                const nextMode = (currentMode === 'pve') ? 'pvp' : 'pve';
                if (await window.showAppConfirm(`戦闘モードを変更しますか？\n${currentMode.toUpperCase()} -> ${nextMode.toUpperCase()}`, {
                    title: '戦闘モード変更',
                    confirmText: '変更',
                })) {
                    socket.emit('request_switch_battle_mode', { room: currentRoomName, mode: nextMode });
                    // Optimistic update
                    pveBtn.textContent = (nextMode === 'pve') ? '戦闘モード: PvE' : '戦闘モード: PvP';
                }
            };
            actionContainer.appendChild(pveBtn);

            // 状態変化を追従
            setInterval(updateBtnText, 2000);
        }
    }

    if (isGM) {
        if (saveBtn) {
            saveBtn.style.display = 'inline-block';
            saveBtn.onclick = async () => {
                saveBtn.disabled = true;
                try {
                    const response = await fetchWithSession('/save_room', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ room_name: currentRoomName, state: battleState })
                    });
                    if (!response.ok) throw new Error("保存に失敗しました。");
                    window.showAppNotice("保存しました。", {kind: "success"});
                } catch (e) {
                    window.showAppNotice("保存に失敗しました。", {kind: "error"});
                } finally {
                    saveBtn.disabled = false;
                }
            };
        }
        if (roomPresetBtn) {
            roomPresetBtn.onclick = () => window.openRoomEncounterQueue();
        }
    } else {
        if (saveBtn) saveBtn.style.display = 'none';
    }
    if (resetBtn) {
        const hollow = battleState?.play_mode === 'hollow';
        resetBtn.style.display = (hollow ? window.HollowParty.canReset() : isGM) ? 'inline-block' : 'none';
        resetBtn.onclick = async () => {
            if (battleState?.play_mode === 'hollow' ? window.HollowParty.canProgress() : resolveIsGM()) {
                if (typeof openResetTypeModal === 'function') {
                    openResetTypeModal((type, options) => { socket.emit('request_reset_battle', { room: currentRoomName, mode: type, options: options }); });
                } else if (await window.showAppConfirm("戦闘をリセットしますか？", {
                    defaultFocus: 'cancel',
                    title: '戦闘リセット',
                    confirmText: 'リセット',
                })) {
                    socket.emit('request_reset_battle', { room: currentRoomName, mode: 'full' });
                }
            }
        };
    }
}

console.log('[visual_ui] Loaded.');
