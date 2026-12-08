(function () {
  const h = window.CatalogGlossary.escape;
  const sections = {
    unit: [['basic','基本情報'], ['status','ステータス'], ['skills','スキル'],
      ['gear',['パッシブ・','輝化スキル・','アイテム']], ['behavior','行動設定'], ['patterns','行動パターン'], ['history','履歴']],
    formation: [['basic','基本情報'], ['members','メンバー'], ['history','履歴']],
    stage: [['basic','基本情報'], ['battle','編成'], ['field','フィールド効果'], ['avatar','ステージアバター'], ['history','履歴']],
    unit_collection: [['basic','基本情報'], ['history','履歴']],
    tier: [['basic','基本情報'], ['history','履歴']],
    hollow_map: [['basic','基本情報'], ['events','イベント'], ['encounters','遭遇表'], ['categories','カテゴリ'], ['history','履歴']],
    fixed_floor: [['basic','基本情報'], ['history','履歴']],
    ...Object.fromEntries(['hollow_event','treasure_chest','drop_table','relic','hollow_load_stage','hollow_recipe','hollow_buff','hollow_item']
      .map(kind=>[kind,[['basic','基本情報'],['history','履歴']]])),
  };
  const rules = {SPEED_ROLL_MOD:'速度ロール補正', DAMAGE_DEALT_MOD:'与ダメージ補正', APPLY_STATE_ON_CONDITION:'条件付き状態異常付与'};
  const scopes = {ALL:'全員', ALLY:'味方のみ', ENEMY:'敵のみ'};
  const operators = {GTE:'以上', GT:'より大きい', LTE:'以下', LT:'より小さい', EQ:'等しい', NE:'等しくない'};
  const sides = {enemy:'敵編成', ally:'味方編成'};
  // スキルの文章の用語リンク [[W-20|的中時]] は、台帳では表示名を使う。
  const plain = text => String(text || '').replace(/\[\[[^|\]\n]+\|([^\]\n]+)\]\]/g, '$1');
  const button = (label, action, attrs = '', style = '') =>
    `<button type="button" class="cat-button ${style}" data-unit-action="${action}" ${attrs}>${label}</button>`;
  const options = (choices, value) => Object.entries(choices).map(([id, label]) =>
    `<option value="${h(id)}" ${id === String(value ?? '') ? 'selected' : ''}>${h(label)}</option>`).join('');
  const field = (label, path, value, type = 'text', attrs = '') => `<label class="cat-field">${h(label)}${type === 'area'
    ? `<textarea data-path="${h(path)}" rows="3">${h(value)}</textarea>`
    : `<input data-path="${h(path)}" type="${type}" ${type === 'checkbox' ? (value ? 'checked' : '') : `value="${h(value)}"`} ${attrs}>`}</label>`;
  const select = (label, path, choices, value) => `<label class="cat-field">${h(label)}<select data-path="${path}">${options(choices,value)}</select></label>`;
  const grid = (...fields) => `<div class="unit-fields">${fields.join('')}</div>`;
  const card = (title, body) => `<section class="bo-workspace__card unit-card"><h4>${h(title)}</h4>${body}</section>`;
  const remove = (path, index, label = '外す') =>
    button(label,'remove-row', `data-path="${path}" data-index="${index}"`, (label === '削除' ? 'cat-danger ' : '') + 'unit-remove');
  const picker = (label, source, path, edit) => edit ? button(label,'picker',`data-source="${source}" data-path="${path}"`) : '';
  function sectionAction(section, payload, edit) {
    if (section === 'skills') return picker('＋ スキルを追加','skill','skills',edit);
    if (section === 'members') return picker('＋ メンバーを追加',payload.type + '-unit','members',edit);
    if (section === 'patterns' && edit && window.UnitPatterns.canCreate(payload)) return button('＋ パターンを追加','pattern-add');
    if (section === 'field' && edit) return button('＋ 効果ルールを追加','add-rule');
    return '';
  }
  const badge = (label, style = '') => `<span class="cat-badge ${style}">${label}</span>`;
  const markLabels = {};
  const configureMarks = labels => Object.assign(markLabels, labels);
  const badges = row => {
    const p = row.payload;
    return [p.allow_ally && badge('味方','unit-ally'), p.allow_enemy && badge('敵','unit-enemy'),
      Object.hasOwn(sides,p.type) && badge(sides[p.type], p.type === 'enemy' ? 'unit-enemy' : 'unit-ally'),
      row.visibility === 'staff' && badge('非公開','unit-staff'), row.deprecated && badge('廃止','unit-deprecated'),
      ...(p.marks || []).map(mark => badge(h(markLabels[mark] || mark),'unit-mark'))].filter(Boolean).join(' ');
  };
  const textLines = value => Array.isArray(value) ? value.join('\n') : '';
  const nameOf = p => p?.デフォルト名称 || p?.display_name || p?.name || '';
  const url = value => /^(https?:\/\/|\/(?!\/))/i.test(value || '') ? h(value) : '';
  const image = value => url(value) ? `<img class="unit-image" src="${url(value)}" alt="">` : '';
  const imageField = (value, edit) => card('画像', image(value) + '<div class="unit-row-actions">' +
    (edit ? button('画像を選択','image') + (value ? button('解除','clear-image') : '') : '') + '</div>');

  const speedBounds = ['速度最小値', '速度最大値'];

  function speedRangeWarning(params = []) {
    const values = new Map();
    for (const {label, value} of params) {
      const key = label === '速度' ? '敏捷' : label;
      const number = typeof value === 'number' ? Math.trunc(value)
        : /^[+-]?\d+$/.test(String(value).trim()) ? Number(value) : NaN;
      if (Number.isFinite(number) && !values.has(key)) values.set(key,number);
    }
    const agility = values.get('敏捷') ?? 0;
    const minimum = Math.max(1, values.get('速度最小値') ?? (2 + Math.floor(agility / 6)));
    const maximum = values.get('速度最大値') ?? (5 + Math.floor((agility + 3) / 6));
    if (minimum > maximum) {
      return '速度最小値（' + minimum + '）が速度最大値（' + maximum + '）を超えています。戦闘では ' + minimum + '〜' + minimum + ' で振ります。';
    }
    return '';
  }

  function defaults(kind, side) {
    if (kind === 'unit') return {name:'', domain:'session', image:'', allow_ally: true, allow_enemy: true, scenario:false,
      gm_only:false, hp:0, mp:0, params:[], skills:[], other_lines:[], passives:[], radiance:[],
      hidden_passives:[], items:[], tags:[], marks:[], disabled_tags:[], behavior:{}, patterns:[], default_pattern_id:null};
    if (kind === 'formation') return {name:'', domain:'session', type:side, recommended_ally_count:0, members:[]};
    if (kind === 'unit_collection') return {name:'', domain:'session'};
    return {name:'', domain:'session', tags:[], required_ally_count:0, field_effect_profile:{version:1,rules:[]}, stage_avatar:{enabled:false}};
  }

  function overwriteUnit(previous, incoming) {
    const next = window.CatalogJson.clone(incoming);
    next.domain = previous.domain;
    next.collection_id = previous.collection_id;
    if (!previous.patterns?.length) return next;
    next.patterns = window.CatalogJson.clone(previous.patterns);
    next.default_pattern_id = previous.default_pattern_id;
    const ids = new Set(next.patterns.map(pattern => pattern.id));
    for (const pattern of incoming.patterns || []) {
      let id = pattern.id;
      for (let index = 2; ids.has(id); index++) id = pattern.id + '-' + index;
      next.patterns.push({...window.CatalogJson.clone(pattern),id});
      ids.add(id);
    }
    return next;
  }

  function palette(unit, skills) {
    const lines = (unit.skills || []).map(row => {
      const source = skills.find(item => item.entry_id === row.id)?.payload['チャットパレット'] || '';
      return row.name ? source.replace(/【\s*([A-Za-z]+-\d+)\s*[^】]*】/g,
        (match, id) => id === row.id ? `【${id} ${row.name}】` : match) : source;
    });
    return [...lines.filter(Boolean), ...(unit.other_lines || [])].join('\n');
  }

  function render(section, ctx) {
    const {kind, row, edit, masters, records} = ctx;
    const p = row.payload;
    const items = (key, path) => (p[path] || []).map((item, i) => {
      const id = typeof item === 'string' ? item : item.id;
      const master = masters[key].find(r => r.entry_id === id);
      return `<div class="unit-item-row"><code class="cat-id">${h(id)}</code><strong>${h(nameOf(master?.payload))}</strong>
        ${path === 'items' ? field('個数',`items.${i}.count`,item.count,'number','min="0"') : ''}
        ${edit ? remove(path,i) : ''}</div>`;
    }).join('');
    const resource = id => records.find(item => item.entry_id === id)?.payload.name || id || '未設定';
    const num = (label, path, value = 0, attrs = '') => field(label,path,value,'number',attrs);
    const tags = () => card('タグ', `<div class="cat-chips">${(p.tags || []).map((tag,i) =>
      `<span class="cat-chip">${h(tag)}${edit ? `<button type="button" class="cat-chip-remove"
        data-unit-action="remove-row" data-path="tags" data-index="${i}" aria-label="${h(tag)}を外す">×</button>` : ''}</span>`
    ).join('') || '<span class="cat-caption">タグなし</span>'}</div>
    ${edit ? `<form class="unit-tag-form" data-unit-tag-form>
      <label class="cat-field">タグを入力<input type="text" data-unit-tag-input placeholder="Enterで追加"></label>
      <button type="submit" class="cat-button">追加</button></form>` : ''}`);
    if (section === 'basic') {
      const collection = records.find(r => r.kind === 'unit_collection' && r.entry_id === p.collection_id);
      const visibility = `<fieldset class="unit-choice"><legend>公開範囲</legend><div class="unit-radio-options">
          ${Object.entries({public:'公開',staff:'制作者・GMのみ'}).map(([value,label]) => `<label>
            <input type="radio" data-path="visibility" name="unit-visibility" value="${value}" ${row.visibility === value ? 'checked' : ''}> ${label}</label>`).join('')}
        </div></fieldset>`;
      if (kind === 'unit_collection') return field('分類名','name',p.name) + `<div class="unit-classification">${visibility}</div>`;
      const common = `<div class="unit-classification">
        <fieldset class="unit-choice"><legend>分類</legend><div class="unit-current-choice">
          <span>${h(collection?.payload.name || p.collection_id || '未分類')}</span>
          ${picker('分類を選択','collection','collection_id',edit)}</div></fieldset>${visibility}</div>`;
      if (kind === 'unit') return field('キャラクター名','name',p.name) + grid(
        imageField(p.image, edit),
        card('キャラ区分',field('味方キャラクター','allow_ally',p.allow_ally,'checkbox') + field('敵キャラクター','allow_enemy',p.allow_enemy !== false,'checkbox')),
        field('シナリオキャラクター','scenario',p.scenario,'checkbox'), field('GMのみ操作可能','gm_only',p.gm_only,'checkbox')) +
        card('印', Object.entries(markLabels).filter(([key]) => key !== 'known' || p.allow_enemy)
          .map(([key,label]) => `<label class="unit-inline"><input type="checkbox" data-unit-mark="${key}" ${p.marks?.includes(key) ? 'checked' : ''}> ${h(label)}</label>`).join('')) +
        common + tags();
      if (kind === 'formation') return field('編成名','name',p.name) +
        grid(`<p>種類 <strong>${h(sides[p.type])}</strong></p>`,num('推奨人数','recommended_ally_count',p.recommended_ally_count,'min="0"')) + common;
      return field('名前','name',p.name) + `<div class="unit-stage-description">${field('コンセプト','concept',p.concept)}
        ${field('説明','description',p.description,'area')}</div>` + tags() + common;
    }
    if (section === 'status') {
      const vitals = `<div class="unit-param-grid unit-vitals">${num('最大HP','hp',p.hp,'min="0"')}
        ${num('最大MP','mp',p.mp,'min="0"')}${num('初期HP','initial_hp',p.initial_hp ?? p.hp,'min="0"')}
        ${num('初期MP','initial_mp',p.initial_mp ?? p.mp,'min="0"')}</div>`;
      const groups = {'能力値': /^(筋力|生命力|体格|精神力|敏捷|直感|経験|シナリオ経験)$/,
        '補正': /補正|行動回数|速度/, '技能': /技能|判定|^(五感|採取|本能|鑑定|対話|尋問|諜報|窃取|隠密|運動|制作|回避)$/};
      const categorise = label => Object.keys(groups).find(key => groups[key].test(label || '')) || 'その他';
      // パラメータの項目は決まっているので、項目名は固定の表示にし、値だけを直す（追加・削除はしない）。
      const cell = (param, i) => `<label class="cat-field">${h(param.label || '（名前なし）')}
        <input data-path="params.${i}.value" value="${h(param.value)}"></label>`;
      const params = [...Object.keys(groups), 'その他'].map(group => {
        const cells = (p.params || []).map((param,i) => !speedBounds.includes(param.label) && categorise(param.label) === group ? cell(param,i) : '').join('');
        return cells ? card(group,`<div class="unit-param-grid">${cells}</div>`) : '';
      }).join('') || '<p class="cat-caption">パラメータはありません。JSONインポートで取り込めます。</p>';
      const overrides = speedBounds.map(label =>
        field(label,'',p.params?.find(param => param.label === label)?.value,'number',
          'data-speed-bound="' + label + '" placeholder="敏捷から計算"'));
      return card('HP・MP',vitals) + params + card('速度の範囲',
        grid(...overrides) + '<p class="cat-caption">空欄の側は敏捷から計算します。</p>');
    }
    if (section === 'skills') return '<p class="cat-caption">チャットパレットは配置時にマスターから生成します。</p><div class="unit-skill-ledger">' +
      (p.skills || []).map((skill,i) => {
        const master = masters.skill.find(item => item.entry_id === skill.id)?.payload || {};
        const cost = plain(master.コスト);
        const effect = plain(master.発動時効果);
        const summary = [cost, effect].filter(Boolean).join(' / ') || '効果なし';
        return `<div class="unit-skill-row">
          <div class="unit-skill-heading">
            <code class="cat-id">${h(skill.id)}</code><strong>${h(skill.name || nameOf(master) || skill.id)}</strong>
            <span class="unit-skill-category">${h(master.分類 || '—')}</span>
          </div>
          <div class="unit-skill-actions">
            ${edit ? button('名称変更','rename-skill',`data-index="${i}" aria-label="${h(skill.name || nameOf(master) || skill.id)}の名称変更"`) : ''}
            ${field('非公開',`skills.${i}.hidden`,skill.hidden,'checkbox')}
            ${edit ? remove('skills',i) : ''}
          </div>
          <details class="unit-skill-effect"><summary><span>${h(summary)}</span></summary>
            <dl><dt>コスト</dt><dd>${h(cost || '—')}</dd><dt>効果</dt><dd>${h(effect || '—')}</dd></dl>
          </details></div>`;
      }).join('') + '</div>' + field('その他のパレット行','other_lines',textLines(p.other_lines),'area');
    if (section === 'gear') {
      const hidden = (p.hidden_passives || []).map((row, i) => {
        const master = masters.passive.find(entry => entry.entry_id === row.passive_id);
        const path = `hidden_passives.${i}.reveal_when`;
        return `<div class="unit-item-row"><code class="cat-id">${h(row.passive_id)}</code><strong>${h(nameOf(master?.payload))}</strong>
          ${num('HP割合（%）以下',path + '.hp_percent_lte',row.reveal_when?.hp_percent_lte ?? '', 'min="0" max="100"')}
          ${num('ラウンド目以降',path + '.round_gte',row.reveal_when?.round_gte ?? '', 'min="1"')}
          ${edit ? remove('hidden_passives',i) : ''}</div>`;
      }).join('') || Array.from({length:p.hidden_passive_count || 0}, () => '<p>？？？</p>').join('');
      return [
      ['パッシブ','passive','passives'],['輝化スキル','radiance','radiance'],['アイテム','item','items'],
    ].map(([label,source,path]) => `<section class="unit-gear-group">
      <div class="unit-subheading"><h4>${label}</h4>${picker('＋ ' + label + 'を追加',source,path,edit)}</div>
      ${items(source,path) || '<p class="cat-caption">登録なし</p>'}</section>`).join('') +
        `<section class="unit-gear-group"><div class="unit-subheading"><h4>伏せたパッシブ</h4>
          ${picker('＋ 伏せたパッシブを追加','hidden-passive','hidden_passives',edit)}</div>
          ${hidden || '<p class="cat-caption">登録なし</p>'}</section>`;
    }
    if (section === 'behavior') return grid(
      field('対象の自動選択','behavior.auto_target',p.behavior?.auto_target,'checkbox'),
      field('スキルの自動選択','behavior.auto_skill',p.behavior?.auto_skill,'checkbox'),
      field('予定スキルを公開','behavior.show_planned',p.behavior?.show_planned,'checkbox'),
      select('行動スロット','behavior.slot_mode',{normal:'通常',none:'なし'},p.behavior?.slot_mode || 'normal'))
      + field('スキルの制約（JSON）','behavior.constraints',window.CatalogJson.stringify(p.behavior?.constraints || []),'area');
    if (section === 'patterns') return window.UnitPatterns.render(row,records,masters.skill,edit);
    if (section === 'members') {
      const enemy = p.type === 'enemy';
      const memberPattern = (member,i) => {
        const unit = records.find(entry => entry.kind === 'unit' && entry.entry_id === member.unit_id)?.payload;
        const patterns = unit?.patterns || [];
        const selected = member.pattern_id;
        if (!patterns.length && !selected) return '<span>自動選択</span>';
        const defaultName = patterns.find(pattern => pattern.id === unit?.default_pattern_id)?.name;
        const choices = {'':defaultName ? `既定（${defaultName}）` : '自動選択',
          ...Object.fromEntries(patterns.map(pattern => [pattern.id,pattern.name]))};
        const missing = selected && !Object.hasOwn(choices,selected);
        if (missing) choices[selected] = `参照不可（${selected}）`;
        return `<select data-path="members.${i}.pattern_id" aria-label="${h(resource(member.unit_id))}の行動パターン">${options(choices,selected)}</select>
          ${missing ? '<span class="unit-pattern-missing">参照できないパターンです</span>' : ''}`;
      };
      return `<table class="unit-members"><thead><tr><th>ユニット</th><th>数</th>${enemy ? '<th>行動パターン</th>' : ''}<th></th></tr></thead><tbody>${
      (p.members || []).map((member,i) => `<tr><td><code>${h(member.unit_id)}</code> ${h(resource(member.unit_id))}</td>
        <td><input type="number" min="1" data-path="members.${i}.count" value="${h(member.count)}" aria-label="${h(resource(member.unit_id))}の数"></td>
        ${enemy ? `<td>${memberPattern(member,i)}</td>` : ''}
        <td><div class="unit-row-actions">${edit && enemy && records.some(entry => entry.kind === 'unit' &&
          entry.entry_id === member.unit_id && entry.payload.patterns?.some(pattern =>
            pattern.id === (member.pattern_id || entry.payload.default_pattern_id))) ?
            button('複製して編集','pattern-copy-member',`data-index="${i}"`) : ''}
        ${edit ? button('外す','remove-row',`data-path="members" data-index="${i}" aria-label="${h(resource(member.unit_id))}を編成から外す"`,'unit-remove') : ''}</div></td></tr>`).join('')
      || `<tr><td colspan="${enemy ? 4 : 3}" class="cat-caption">メンバーなし</td></tr>`}</tbody></table>`;
    }
    if (section === 'battle') return ['enemy','ally'].map(side => {
      const path = side + '_formation_id';
      return card(sides[side], `<p>${h(resource(p[path]))}</p><div class="unit-row-actions">` + picker('編成を選択',side + '-formation',path,edit)
        + (edit && p[path] ? button('解除','clear-reference',`data-path="${path}"`) : '') + '</div>');
    }).join('') + num('必要人数','required_ally_count',p.required_ally_count,'min="0"');
    if (section === 'field') return (p.field_effect_profile?.rules || []).map((rule,i) => {
      const path = `field_effect_profile.rules.${i}`;
      return card(rule.display_name || rule.name || rules[rule.type] || 'フィールド効果', grid(
        select('種類',path+'.type',rules,rule.type), select('対象',path+'.scope',scopes,rule.scope),
        num('値',path+'.value',rule.value), num('優先度',path+'.priority',rule.priority),
        field('表示名',path+'.display_name',rule.display_name || rule.name), field('ルールID',path+'.rule_id',rule.rule_id),
        field('付与する状態',path+'.state_name',rule.state_name), field('トリガー状態名',path+'.trigger_state_name',rule.trigger_state_name),
        field('説明',path+'.description',rule.description,'area'), field('フレーバーテキスト',path+'.flavor_text',rule.flavor_text,'area'),
        field('条件パラメータ',path+'.condition.param',rule.condition?.param),
        select('条件演算子',path+'.condition.operator',operators,rule.condition?.operator || 'GTE'),
        field('条件値',path+'.condition.value',rule.condition?.value,'number'))
        + (edit ? '<div class="unit-row-actions">' + button('条件を解除','clear-reference',`data-path="${path}.condition"`) +
          remove('field_effect_profile.rules',i,'削除') + '</div>' : ''));
    }).join('');
    if (section === 'avatar') return field('ステージアバターを表示','stage_avatar.enabled',p.stage_avatar?.enabled,'checkbox') +
      field('名前','stage_avatar.name',p.stage_avatar?.name) + field('説明','stage_avatar.description',p.stage_avatar?.description,'area') +
      field('アイコン','stage_avatar.icon',p.stage_avatar?.icon);
    return '';
  }

  window.UnitForms = {sections, sides, button, options, field, select, grid, card, remove, badges, sectionAction, defaults, overwriteUnit, palette, render, nameOf, image, imageField, plain, markLabels, configureMarks, speedRangeWarning};
})();
