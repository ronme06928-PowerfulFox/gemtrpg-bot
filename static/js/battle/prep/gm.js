/** GMの準備画面。待機列の遭遇を選び、その遭遇だけの敵の並び・行動・見せ方を整える。 */

import { add, crown, MAX, patternOf, profileOf, remove, spread, swap, sync, toLineup } from './lineup.js';
import { button, chart, chips, esc, passives, portrait, profileHead, seg, skillName } from './parts.js';

const REVEALS = { hidden: '伏せる', shade: '影だけ', open: '公開' };
const APPLY = { background: ['背景', 'has_background'], field_effects: ['フィールド効果', 'field_effect_count'], stage_avatar: ['ステージアバター', 'has_stage_avatar'] };
const own = '<mark>この遭遇だけ変更</mark>';

export function createGm({ send, refresh, listen }) {
    let records = null, entries = null, current = null, focus = null, reveal = 'hidden';
    let saving = 0, prep = null, waiting = [], operation = null;

    const unitOf = id => records.character[id] || { id, name: `${id}（見つかりません）`, hp: 0, mp: 0 };
    const entry = () => entries?.find(row => row.id === current);
    const seatOf = () => entry()?.seats.find(row => row.key === focus);
    const charOf = unit => ({ name: unit.name, image: unit.image, hp: unit.hp, maxHp: unit.hp, mp: unit.mp, maxMp: unit.mp });
    const prepared = () => !!prep && prep.encounter_id === current;

    listen('preset_deployment_catalog', data => { records = data.records; refresh(); });
    listen('encounter_queue', data => {
        if (data.summary) saving = Math.max(0, saving - 1);
        if (saving) return; // 続けて直した分の返事を待つ
        const old = new Map(entries?.map(row => [row.id, row]));
        entries = data.entries.map(({ enemies, ...row }) => (
            { ...row, seats: sync(old.get(row.id)?.seats ?? [], enemies), boss: row.deployment.enemy_boss }));
        if (!entry()) open((entries.find(row => row.id === prep?.encounter_id) || entries.find(row => !row.done) || entries[0])?.id);
        if (!seatOf()) focus = null;
        refresh();
    });
    listen('preset_deployment_error', ({ message, refresh_required: stale }) => {
        saving = 0;
        operation = null;
        if (!document.querySelector('.rq-dialog')) window.showAppNotice(message, { kind: 'error' });
        if (stale) send('request_preset_deployment_catalog');
        send('request_encounter_queue');
    });
    send('request_preset_deployment_catalog');
    send('request_encounter_queue');

    function open(id) {
        current = id ?? null;
        focus = null;
        reveal = prepared() ? prep.reveal : 'hidden';
    }

    function save(deployment = {}) {
        const { id, name, memo, deployment: base, seats, boss } = entry();
        saving += 1;
        send('request_encounter_save', { encounter_id: id, name, memo,
            deployment: { ...base, enemy_lineup: toLineup(seats), enemy_boss: boss, ...deployment } });
        refresh();
    }

    const formationOf = ({ formations, stage }) => formations.enemy?.record_id
        ?? (stage?.apply.enemy_formation ? records.stage[stage.record_id]?.enemy_formation_id : null);

    function encounterPanel(row) {
        const { deployment, seats } = row, stage = deployment.stage && records.stage[deployment.stage.record_id];
        const formation = records.enemy_formation[formationOf(deployment)], full = seats.length >= MAX;
        const kinds = new Map();
        for (const seat of seats) kinds.set(seat.unit_id, [...(kinds.get(seat.unit_id) ?? []), seat]);
        const patterns = (rows, unit) => [...new Set(rows.map(seat => (seat.profile ? '個別' : patternOf(seat, unit)?.name)).filter(Boolean))];
        return `<h2>${esc(row.name)}</h2>
            <label class="prep-memo">メモ<textarea rows="2" maxlength="2000" data-change="memo">${esc(row.memo)}</textarea></label>
            <h3>敵編成　<span>${esc(formation?.name ?? 'ユニットを指定')}</span>${deployment.enemy_lineup ? own : ''}</h3>
            <ul>${[...kinds].map(([id, rows]) => {
                const unit = unitOf(id);
                return `<li class="prep-unit">${portrait(unit.image, unit.name)}<div><strong>${esc(unit.name)}</strong><small>HP ${esc(unit.hp)}　${patterns(rows, unit).map(esc).join('・')}</small></div>
                    <span class="prep-step">${button('less', '−', { key: id, 'aria-label': `${unit.name}を1体減らす` })}<b>${rows.length}</b>${button('more', '＋', { key: id, disabled: full, 'aria-label': `${unit.name}を1体増やす` })}</span></li>`;
            }).join('')}</ul>
            ${seats.length > MAX ? `<p class="prep-warn">${MAX}体を超えた分は、未配置で登場します。</p>` : ''}
            <div class="prep-pair"><input list="prep-units" data-change="unit" placeholder="ユニットを追加" aria-label="ユニットを追加" ${full ? 'disabled' : ''}>
                <datalist id="prep-units">${Object.values(records.character).filter(unit => unit.allow_enemy).map(unit => `<option value="${esc(unit.name)}　${esc(unit.id)}"></option>`).join('')}</datalist>
                ${button('revert', '編成に戻す', { tone: 'record', disabled: !deployment.enemy_lineup })}</div>
            ${stage ? `<h3>ステージ　<span>${esc(stage.name)}</span></h3><div class="prep-checks">${Object.entries(APPLY).map(([key, [label, has]]) =>
                `<label><input type="checkbox" data-change="apply" data-key="${key}" ${stage[has] && deployment.stage.apply[key] ? 'checked' : ''} ${stage[has] ? '' : 'disabled'}>${label}${stage[has] ? '' : '<span>なし</span>'}</label>`).join('')}</div>` : ''}`;
    }

    function seatPanel(row, seat) {
        const unit = unitOf(seat.unit_id), boss = row.boss && row.seats[0] === seat;
        const same = row.seats.filter(other => other.unit_id === seat.unit_id).length;
        return `${button('back', `‹ ${esc(row.name)}`, { class: 'prep-back' })}
            ${profileHead(charOf(unit), boss ? '♛ ボス' : '')}${chips(unit.params)}
            <div class="prep-pair">${button('boss', boss ? 'ボスを解除' : '♛ ボスに指定', { tone: 'end' })}${button('drop', '1体外す', { tone: 'danger' })}</div>
            <h3>行動パターン${seat.profile ? own : ''}</h3>
            ${unit.patterns?.length ? `<div class="prep-patterns" role="group">${unit.patterns.map(pattern =>
                button('pattern', `<strong>${esc(pattern.name)}${pattern.id === unit.default_pattern_id ? '<small>既定</small>' : ''}</strong><span>${esc(pattern.note)}</span>`,
                    { key: pattern.id, 'aria-pressed': String(!seat.profile && patternOf(seat, unit) === pattern) })).join('')}</div>` : '<p class="prep-none">行動パターンはありません。</p>'}
            <h3>行動チャート</h3>${chart(profileOf(seat, unit), Object.fromEntries((unit.skills || []).map(skill => [skill.id, skill.name])))}
            <div class="prep-pair">${button('edit', '行動チャートを編集', { tone: 'prepare' })}${same > 1 ? button('spread', `同じ敵${same}体に適用`, { tone: 'record' }) : ''}</div>
            <h3>パッシブ</h3>${passives({ id: seat.key, SPassive: unit.passives, hidden_passives: unit.hidden_passives })}`;
    }

    function editChart() {
        const seat = seatOf(), unit = unitOf(seat.unit_id);
        window.openBehaviorFlowEditorModal({ name: unit.name, flags: { behavior_profile: profileOf(seat, unit) } }, {
            ownedSkills: (unit.skills || []).map(({ id, name }) => ({ id, name: skillName(id, name) })),
            hiddenPassiveChoices: (unit.hidden_passives || []).map(({ passive_id: id }) => ({ id, name: window.allPassiveData?.[id]?.name || id })),
            title: '行動チャート編集', subtitle: `${unit.name}（この遭遇だけの変更）`, saveLabel: '適用',
            onSave: profile => { seat.profile = profile; save(); },
        });
    }

    async function enter() {
        const rest = waiting.length ? `\n準備中：${waiting.join('、')}` : '';
        if (prep && !rest || await window.showAppConfirm(`${entry().name}の敵を登場させ、戦闘に突入しますか？${rest}`, { title: '戦闘突入', confirmText: '戦闘突入' })) {
            operation ??= crypto.randomUUID();
            send('request_battle_prep_enter', { encounter_id: current, operation_id: operation });
        }
    }

    const edit = change => (key, el) => { change(entry(), key, el); save(); };
    return {
        view({ prep: next, players, background }) {
            if (prep && !next || next && next.encounter_id === current) reveal = next?.reveal ?? 'hidden';
            prep = next;
            waiting = prep ? players.filter(row => !row.ready).map(row => row.name) : [];
            const loaded = records && entries, row = loaded && entry(), seat = row && seatOf();
            const stage = row?.deployment.stage, here = prepared();
            return {
                background: (stage?.apply.background && records.stage[stage.record_id]?.background) || background,
                top: `<p>GM</p><div class="prep-count" role="status">${prep ? `プレイヤーの準備中　準備完了 <b>${players.length - waiting.length}<small> / ${players.length}</small></b>` : 'プレイヤーには未公開'}</div>`,
                queue: !loaded ? '<p class="prep-none">読み込み中…</p>' : `<h2>待機列</h2><ul>${entries.map(item => `<li>${button('open',
                    `<strong>${esc(item.name)}</strong>${item.id === prep?.encounter_id ? '<em>準備中</em>' : item.done ? '<em>済</em>' : ''}<small>敵 ${item.seats.length}体${item.boss ? '・♛ ボス' : ''}</small><span>${esc(item.memo)}</span>`,
                    { key: item.id, 'aria-current': String(item.id === current) })}</li>`).join('')}</ul>${button('queue', '待機列を編集', { tone: 'record' })}`,
                field: row ? `<div class="prep-secret"><span>プレイヤーから見た敵</span>${seg('reveal', REVEALS, reveal)}</div>
                    ${row.seats.length ? '<p class="prep-hint">敵を押すと詳細、ドラッグで入れ替え</p>' : '<p class="prep-empty is-foe">敵がいません</p>'}`
                    : loaded ? '<p class="prep-empty">待機列に遭遇を作ると、ここで準備できます</p>' : '',
                panel: { subject: focus ?? current, html: row ? (seat ? seatPanel(row, seat) : encounterPanel(row)) : '' },
                foot: `<ul class="prep-party">${players.map(({ name, ready }) => `<li class="${prep && ready ? 'is-ready' : ''}"><i class="prep-gem ${prep && ready ? 'is-ready' : ''}"></i>${esc(name)}${prep ? `<small>${ready ? '完了' : '準備中'}</small>` : ''}</li>`).join('') || '<li>プレイヤーは入室していません</li>'}</ul>
                    ${button('close', 'ルームへ戻る', { tone: 'record' })}
                    ${prep ? button('cancel', '準備を中止', { tone: 'record' }) : ''}
                    ${here ? '' : button('begin', prep ? 'この遭遇に切り替え' : '準備開始', { tone: 'prepare', disabled: !row, 'data-big': true })}
                    ${prep && !here ? '' : button('enter', `<span aria-hidden="true">⚔</span>${prep ? '戦闘突入' : '直接突入'}`, { tone: 'progress', disabled: !row?.seats.length, 'data-big': !!prep })}`,
                stage: { foes: row ? row.seats.slice(0, MAX).map(item => ({ key: item.key, char: charOf(unitOf(item.unit_id)) })) : [], boss: !!row?.boss, picked: focus },
            };
        },
        act: {
            open: id => { open(id); refresh(); },
            queue: () => window.openRoomEncounterQueue(),
            reveal: key => {
                if (prepared()) send('request_battle_prep', { encounter_id: current, reveal: key });
                else { reveal = key; refresh(); }
            },
            begin: () => send('request_battle_prep', { encounter_id: current, reveal }),
            cancel: () => send('request_battle_prep_close'),
            enter,
            back: () => { focus = null; refresh(); },
            less: edit((row, id) => remove(row, row.seats.findLast(seat => seat.unit_id === id).key)),
            more: edit((row, id) => add(row, id)),
            boss: edit(row => crown(row, focus)),
            drop: edit(row => { remove(row, focus); focus = null; }),
            pattern: edit((row, id) => Object.assign(seatOf(), { pattern_id: id, profile: null })),
            spread: edit(row => spread(row, focus)),
            edit: editChart,
            revert: () => { entry().boss = false; save({ enemy_lineup: null }); },
            memo: edit((row, key, el) => { row.memo = el.value; }),
            apply: edit((row, key, el) => { row.deployment.stage.apply[key] = el.checked; }),
            unit: (key, el) => {
                const unit = Object.values(records.character).find(row => row.allow_enemy && el.value === `${row.name}　${row.id}`);
                if (unit && add(entry(), unit.id)) save();
            },
        },
        canMove: () => true,
        onPick: row => {
            if (row.ally) window.showCharacterDetail(row.key);
            else { focus = focus === row.key ? null : row.key; refresh(); }
        },
        onSwap: (row, other) => { swap(entry(), row.key, other); save(); },
    };
}
