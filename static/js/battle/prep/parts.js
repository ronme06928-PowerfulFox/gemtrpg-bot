/** 準備画面の部品（HTML）。押す物は data-act に操作の名前、data-key に相手を持つ。 */

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const markup = value => window.formatGlossaryMarkupToHTML(value);
const masterOf = id => window.allSkillData?.[id] || {};
export const skillName = (id, own) => own || masterOf(id).name || masterOf(id)['デフォルト名称'] || id;

const GEMS = { 斬撃: 'ruby', 打撃: 'topaz', 貫通: 'sapphire' };
const blank = value => ['', 'なし', '---'].includes(String(value || '').trim());
const join = (...values) => values.filter(value => !blank(value)).map(esc).join('・');

export const button = (act, text, { key = '', tone = '', ...attributes } = {}) => `<button type="button" data-act="${act}" data-key="${esc(key)}"
    ${tone ? `class="room-op room-op--${tone}"` : ''} ${Object.entries(attributes).filter(([, value]) => value !== false)
        .map(([name, value]) => (value === true ? name : `${name}="${esc(value)}"`)).join(' ')}>${text}</button>`;

export const seg = (act, options, value) => `<span class="prep-seg" role="group">${Object.entries(options)
    .map(([key, label]) => button(act, label, { key, 'aria-pressed': String(key === value) })).join('')}</span>`;

const gauge = (name, now, max) => `<div class="prep-meter is-${name.toLowerCase()}"><span>${name}</span>
    <i style="--fill:${max > 0 ? Math.max(0, Math.min(100, 100 * now / max)) : 0}%"></i><b>${esc(now)}</b><small>/ ${esc(max)}</small></div>`;

export const portrait = (image, name) => (image ? `<img src="${esc(image)}"${window.PortraitScene.attr(image)} alt="">` : `<span class="prep-noimage">${esc(Array.from(name)[0] || '？')}</span>`);

export const profileHead = (char, mark) => `<header>${portrait(char.image, char.name)}<div>
    <h2>${esc(char.name)}${mark ? `<small>${mark}</small>` : ''}</h2>
    ${gauge('HP', char.hp, char.maxHp)}${char.maxMp > 0 ? gauge('MP', char.mp, char.maxMp) : ''}</div></header>`;

const STATS = ['筋力', '生命力', '体格', '精神力', '敏捷', '直感', '経験', '物理補正', '魔法補正'];
export function chips(params) {
    const values = new Map((params || []).map(({ label, value }) => [label, value]));
    return `<div class="prep-chips">${STATS.filter(label => values.has(label))
        .map(label => `<span>${label}<b>${esc(values.get(label))}</b></span>`).join('')}</div>`;
}

export const passives = holder => window.renderCharacterPassives(holder) || '<p class="prep-none">パッシブはありません。</p>';

/** キャラのチャットパレットにあるスキル。伏せた技は、GM以外には出さない。 */
export function skillsOf(char, gm) {
    return [...String(char.commands || '').matchAll(/([^\n】]*)【([^\s】]+)\s+([^】]*)】/g)]
        .map(([, power, id, name]) => ({ id, name: name.trim(), power: power.trim() }))
        .filter(({ id }) => gm || !char.hidden_skills?.includes(id));
}

export function skillRow({ id, name, power }) {
    const data = masterOf(id), cost = data['コスト'], special = data['特記'];
    const effect = data['効果'] || data['発動時効果'];
    return `<li class="prep-skill" style="--gem:var(--gem-${GEMS[data['属性']] ?? 'emerald'})">
        <div><i></i><strong>${esc(skillName(id, name))}</strong><b>${esc(power)}</b></div>
        <small>${join(data['タイミング'] || data['分類'], data['属性'], data['射程'] || data['距離'])}</small>
        ${blank(cost) ? '' : `<p class="prep-cost">${markup(cost)}</p>`}
        ${blank(effect) ? '' : window.SkillEffectText.html(effect, { command: data['チャットパレット'], markupToHtml: markup })}
        ${blank(special) ? '' : `<p>${markup(special)}</p>`}</li>`;
}

export function itemRows(inventory) {
    const rows = Object.entries(inventory || {}).filter(([, count]) => Number(count) > 0).map(([id, count]) => {
        const item = window.allItemData?.[id];
        return `<li class="prep-item"><strong>${esc(item?.name || id)}</strong><b>×${esc(count)}</b><p>${markup(item?.description || '')}</p></li>`;
    });
    return { count: rows.length, html: rows.length ? `<ul>${rows.join('')}</ul>` : '<p class="prep-none">持ち物はありません。</p>' };
}

const ACTIONS = { __RANDOM_USABLE__: 'ランダム', __NO_ACTION__: '行動なし' };
const COMPARE = { EQUALS: '', GTE: '以上', LTE: '以下', GT: 'より大きい', LT: 'より小さい', CONTAINS: 'を含む' };
const PARAMS = { round: 'ラウンド', phase: 'フェーズ', HP割合: 'HP' };
const condition = ({ param, operator, value }) => esc(`${PARAMS[param] ?? param} ${value}${param === 'HP割合' ? '%' : ''}${COMPARE[operator] ?? operator}`);

/** 行動チャートの流れ。names はユニットが付けた技の名前（id → 名前）。 */
export function chart(profile, names = {}) {
    if (!profile?.enabled) return `<p class="prep-none">${profile ? '行動チャートは無効です。' : '行動チャートはありません。'}</p>`;
    const first = profile.initial_loop_id;
    const loops = Object.entries(profile.loops).sort(([a], [b]) => (b === first) - (a === first));
    const step = ({ actions, next_loop_id: next }) => `<span>${actions.map(id => esc(ACTIONS[id] ?? (id ? skillName(id, names[id]) : '行動なし'))).join('<br>') || '行動なし'}${next ? `<br>→ ${esc(next)}` : ''}</span>`;
    return `<ol class="prep-chart">${loops.map(([id, loop]) => `<li><strong>${esc(id)}</strong>${id === first && loops.length > 1 ? '<small>最初</small>' : ''}
        <div>${loop.steps.map(step).join('<i>▸</i>')}${loop.repeat && loop.steps.length > 1 ? '<i title="くり返し">↻</i>' : ''}</div>
        ${(loop.transitions || []).map(row => `<p>${(row.when_all || []).map(condition).join('・') || '次へ'} → <b>${esc(row.to_loop_id)}</b></p>`).join('')}</li>`).join('')}</ol>`;
}
