// キャラ詳細の中身。詳細の窓（modals.js）と盤面の詳細（battle/board/detail.js）が同じ物を読む。

const CORE_PARAMS = ['筋力', '生命力', '体格', '精神力', '敏捷', '直感', '経験', '物理補正', '魔法補正'];
const EXPLORATION_PARAMS = ['五感', '採取', '本能', '鑑定', '対話', '尋問', '諜報', '窃取', '隠密', '運動', '制作', '回避'];

// 過去に文字化けして保存された状態名
const _CHARACTER_STATE_ALIASES = {
    '\u8703\uff7a\u9666\u0080': '出血',
    '\u9050\uff74\u966c\u30fb': '亀裂',
    '\u83a0\u0080\u966c\u30fb': '破裂',
    '\u8b0c\uff66\u8af7\u30fb': '戦慄',
    '\u95d5\u9811\uff63\u30fb': '荊棘',
};

function normalizeCharacterStateName(name) {
    const key = String(name || '').trim();
    return _CHARACTER_STATE_ALIASES[key] || key;
}

function escapeDetailHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
}

function markupToHtml(value) {
    return typeof window.formatGlossaryMarkupToHTML === 'function' ? window.formatGlossaryMarkupToHTML(value)
        : escapeDetailHtml(value).replace(/\n/g, '<br>');
}

/** 名前から値を読む関数。旧い名前「速度」は「敏捷」として読む。 */
function characterParam(char) {
    const rows = Array.isArray(char.params) ? char.params
        : Object.entries(char.params || {}).map(([label, value]) => ({ label, value }));
    const values = new Map(rows.map(({ label, value }) => [label === '速度' ? '敏捷' : label, value]));
    return label => values.get(label) ?? 0;
}

function characterTags(char) {
    const clean = values => [...new Set((Array.isArray(values) ? values : []).map(value => String(value).trim()).filter(Boolean))];
    const off = new Set(clean(char.disabled_tag_ids));
    return clean(char.tag_ids).map(id => ({ id, disabled: off.has(id) }));
}

/** 所持スキル。伏せた技は、GM以外には出さない。 */
function characterSkills(char) {
    const gm = typeof currentUserAttribute !== 'undefined' && currentUserAttribute === 'GM';
    const number = value => (Number.isFinite(parseInt(value, 10)) ? parseInt(value, 10) : null);
    const granted = new Map((Array.isArray(char.granted_skills) ? char.granted_skills : []).filter(row => row?.skill_id)
        .map(row => [String(row.skill_id).trim(), { mode: String(row.mode || '').trim(),
            remaining_rounds: number(row.remaining_rounds), remaining_uses: number(row.remaining_uses) }]));
    return [...String(char.commands || '').matchAll(/【(.*?)\s+(.*?)】/g)].map(([, id, name]) => (
        { id, name, hidden: (char.hidden_skills || []).includes(id), granted: granted.get(id) || null }))
        .filter(row => gm || !row.hidden);
}

/** GMの「公開」の切り替え。 */
function setCharacterSkillPublic(char, skillId, open) {
    const hidden = (char.hidden_skills || []).filter(id => id !== skillId);
    socket.emit('request_state_update', { room: currentRoomName, charId: char.id,
        changes: { hidden_skills: open ? hidden : [...hidden, skillId] } });
}

const _stackCount = buff => parseInt(buff.count ?? buff.data?.count, 10) || 0;
const _isActiveStack = buff => ['凝魔', '蓄力'].includes(String(buff.name || '').trim())
    && !(parseInt(buff.delay, 10) > 0) && _stackCount(buff) > 0;

/** 状態の数。発動中の凝魔・蓄力はバフだが、ここで数え、バフの説明を付ける（status は絵と色の名前）。 */
function characterStates(char) {
    const states = (char.states || []).map(state => ({ name: normalizeCharacterStateName(state.name), value: state.value }))
        .filter(({ name, value }) => value !== 0 && !['HP', 'MP', 'FP'].includes(name));
    const stacks = (char.special_buffs || []).filter(_isActiveStack).map(buff => {
        const row = _buffRow(buff);
        return { ...row, value: _stackCount(buff), badges: row.badges.filter(({ kind }) => kind === 'duration') };
    });
    return [...states, ...stacks];
}

// 表示専用の集計。状態値を正とし、期限別データが矛盾しても状態を書き換えない。
function buildFissureDetailView(char) {
  const states = Array.isArray(char.states) ? char.states : [];
  const state = states.find(s => normalizeCharacterStateName(s.name) === '亀裂');
  const stateValue = Number(state ? state.value : 0);
  const total = Number.isSafeInteger(stateValue) && stateValue >= 0 ? stateValue : 0;
  const buckets = (Array.isArray(char.special_buffs) ? char.special_buffs : [])
    .filter(b => b && b.buff_id === 'Bu-Fissure');
  const groups = new Map();
  let bucketTotal = 0;
  let inconsistent = total !== stateValue;
  for (const b of buckets) {
    const count = Number(b.count);
    const lasting = Number(b.lasting);
    const delay = Number(b.delay ?? 0);
    if (!Number.isSafeInteger(count) || count < 0
      || !Number.isSafeInteger(lasting) || lasting <= 0
      || !Number.isSafeInteger(delay) || delay < 0) {
      inconsistent = true;
      continue;
    }
    bucketTotal += count;
    if (count === 0) continue;
    const key = `${delay}:${lasting}`;
    const group = groups.get(key) || {delay, lasting, count: 0};
    group.count += count;
    groups.set(key, group);
  }
  inconsistent ||= bucketTotal > total || !Number.isSafeInteger(bucketTotal);
  const rows = [];
  if (!inconsistent) {
    const sorted = [...groups.values()].sort((a, b) => a.delay - b.delay || a.lasting - b.lasting);
    sorted.forEach(g => rows.push({
      label: g.delay > 0
        ? `発動まで${g.delay}ラウンド / 持続${g.lasting}ラウンド`
        : `${g.lasting}ラウンド`,
      count: g.count,
    }));
    if (total > bucketTotal) rows.push({label: '期限なし', count: total - bucketTotal});
  }
  return {total, visible: total > 0 || buckets.length > 0, inconsistent, rows};
}

/** 残りラウンドごとの重数の表。 */
function renderFissureTable(view) {
    if (view.inconsistent) return '<p class="fissure-detail-unavailable">残りラウンドの内訳を確認できません</p>';
    return `<table class="fissure-detail-table">
        <thead><tr><th scope="col">残りラウンド</th><th scope="col">重数</th></tr></thead>
        <tbody>${view.rows.map(row => `<tr><td>${row.label}</td><td>${row.count}重</td></tr>`).join('')}</tbody></table>`;
}

function _fillBuffText(text, buff) {
    const number = value => (value != null && !Number.isNaN(Number(value)) ? String(value) : '');
    const values = { value: String(buff.value ?? buff.data?.value ?? ''), count: String(buff.count ?? buff.data?.count ?? ''),
        duration: number(buff.lasting ?? buff.round ?? buff.duration) };
    return String(text || '').replace(/{{\s*(value|count|duration)\s*}}/gi, (_, key) => values[key.toLowerCase()]);
}

function _buffRow(buff) {
    const id = String(buff.buff_id || buff.data?.buff_id || '').trim();
    const variant = String(buff.variant || buff.data?.variant || '').trim().toLowerCase();
    // 派生した凝魔・蓄力は、表示の参照先を派生の項目へ替える。
    const source = id === 'Bu-31' && variant === 'blood_plasma' ? 'Bu-48'
        : id === 'Bu-30' && ['burst_guidance', 'explosion_guidance', 'induce_burst', 'induced_burst'].includes(variant) ? 'Bu-49' : id;
    const found = typeof BUFF_DATA === 'undefined' ? null : BUFF_DATA.get(buff.name, source || null);
    const catalog = found && found.type !== 'unknown' ? found : {}; // 図鑑に無い物は、付いている説明を使う
    const derived = { 'Bu-48': '凝魔-血漿', 'Bu-49': '蓄力-誘爆' }[source];
    const own = String(buff.display_name || buff.data?.display_name || '').trim();
    const badges = [], badge = (kind, text) => badges.push({ kind, text });
    const rounds = buff.lasting ?? buff.round ?? buff.duration, delay = parseInt(buff.delay, 10) || 0;
    if (source) badge('source', `src:${source}`);
    if (rounds > 0 && rounds < 99) badge('duration', `残り${rounds}R`);
    if (buff.count > 0) badge('count', `残${buff.count}回`);
    if (['Bu-11', 'Bu-12'].includes(id)) badge(delay > 0 ? 'waiting' : 'active', delay > 0 ? `予約中(${delay}R)` : '適用中');
    if (delay > 0) badge('delay', `発動まで${delay}R`);
    return {
        status: derived || String(buff.name || '').trim(),
        name: (!derived && own) || catalog.display_name || catalog.name || derived || buff.name,
        badges,
        description: _fillBuffText(catalog.description || buff.description, buff) || '説明なし',
        flavor: _fillBuffText(typeof catalog.flavor === 'string' ? catalog.flavor : buff.flavor, buff),
    };
}

/** 特殊効果とバフ。亀裂は1行にまとめ（fissure に内訳）、状態とパッシブの欄に出る物は除く。 */
function characterBuffs(char) {
    const rows = [], plain = value => String(value || '').trim().replace(/_.+$/, '');
    const left = parseInt(char.remaining_summon_rounds, 10);
    if (char.is_summoned && String(char.summon_duration_mode || '').toLowerCase() === 'duration_rounds' && left > 0) {
        rows.push({ name: '召喚継続', badges: [{ kind: 'duration', text: `残り${left}R` }], flavor: '',
            description: 'この召喚体はラウンド終了時に残り継続ラウンドが減少し、0で消滅します。' });
    }
    const passives = new Set((char.SPassive || []).map(String)), names = new Set([...passives]
        .flatMap(id => [window.allPassiveData?.[id], window.radianceSkillData?.[id]]).map(row => plain(row?.name)).filter(Boolean));
    const view = buildFissureDetailView(char), fissure = { name: '亀裂', badges: [], fissure: view };
    for (const buff of char.special_buffs || []) {
        if (buff.buff_id === 'Bu-Fissure') {
            if (view.visible && !rows.includes(fissure)) rows.push(fissure);
        } else if (!_isActiveStack(buff) && !passives.has(String(buff.skill_id || '').trim()) && !passives.has(buff.passive_id) && !names.has(plain(buff.name))) {
            rows.push(_buffRow(buff));
        }
    }
    if (view.visible && !rows.includes(fissure)) rows.push(fissure);
    return rows;
}

function renderCharacterPassives(char, breakingIds = []) {
    const effects = window.HiddenPassiveFx;
    const active = (Array.isArray(char.SPassive) ? char.SPassive : []).map(pid => {
        const passive = window.allPassiveData?.[pid] || char.special_buffs?.find(buff => buff.passive_id === pid);
        const radiance = window.radianceSkillData?.[pid];
        const data = passive || radiance;
        const name = escapeDetailHtml(data?.name || pid);
        const label = passive ? 'パッシブ' : radiance ? '輝化' : '特殊';
        const color = passive ? '#6a1b9a' : radiance ? '#0b7285' : 'var(--ui-sub)';
        const room = typeof currentRoomName === 'undefined' ? '' : currentRoomName;
        const cover = breakingIds.includes(pid)
            ? effects?.cover(true, JSON.stringify([room, char.id, char.passive_revealed_round, pid])) : '';
        return `<div class="character-passive-row" style="--passive-color:${color}">
            <details class="character-passive">
                <summary class="character-passive-heading">
                    <span aria-hidden="true">★</span>
                    <span class="character-passive-name" title="${name}">${name}</span>
                    <span class="character-passive-kind">${label}</span>
                    <span class="character-passive-chevron" aria-hidden="true">▼</span>
                    ${cover || ''}
                </summary>
                <div class="character-passive-body">
                    <div class="buff-desc-row">${markupToHtml(data?.description || '詳細情報なし')}</div>
                    ${data?.flavor ? `<div class="buff-flavor-row">${markupToHtml(data.flavor)}</div>` : ''}
                </div>
            </details></div>`;
    });
    const hidden = Array.isArray(char.hidden_passives)
        ? char.hidden_passives.map(({passive_id: id, reveal_when: condition}) => {
            const conditions = [];
            if (condition?.hp_percent_lte != null) conditions.push(`HP ${condition.hp_percent_lte}% 以下`);
            if (condition?.round_gte != null) conditions.push(`${condition.round_gte} ラウンド目以降`);
            const name = window.allPassiveData?.[id]?.name || id;
            return `<div class="hidden-passive-cover"><span>伏せ札 · ${escapeDetailHtml(name)}</span>${conditions.length
                ? `<small>${escapeDetailHtml(conditions.join(' かつ '))}</small>` : ''}</div>`;
        })
        : Array.from({length: Number(char.hidden_passive_count) || 0}, () => effects?.cover() || '');
    return active.concat(hidden).join('');
}

function passiveDetailSignature(char) {
    return JSON.stringify([char?.SPassive, char?.hidden_passives, char?.hidden_passive_count]);
}
