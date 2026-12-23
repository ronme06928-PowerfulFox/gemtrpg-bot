// スキルのダイスを1個ずつ扱う入力（F01 Part 3）。打の指定と強硬の番号も一緒に動かす。
(function () {
  const h = window.CatalogGlossary.escape;
  const MAX_DICE = 64;
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const mark = number => number <= 20 ? String.fromCharCode(0x245f + number) : `${number}番目`;

  function parse(text) {
    const raw = String(text ?? ''), known = /^(?:\+\d+d\d+)*$/.test(raw);
    if (raw === '+0') return [];
    if (!known) return null;
    const terms = [...raw.matchAll(/\+(\d+)d(\d+)/g)].map(([, count, faces]) => [Number(count), Number(faces)]);
    if (terms.reduce((sum, [count]) => sum + count, 0) > MAX_DICE) return null;
    return terms.flatMap(([count, faces]) => Array(count).fill(faces));
  }
  function compose(faces) {
    const terms = [];
    for (const value of faces) {
      if (terms.at(-1)?.[1] === value) terms.at(-1)[0]++; else terms.push([1, value]);
    }
    return terms.map(([count, value]) => `+${count}d${value}`).join('') || '+0';
  }

  // 打ごとに動き、打の指定と回数制限を付けられるタイミング。
  const HIT_TIMINGS = ['HIT', 'HIT_UNBROKEN'];
  const effectsAt = (rule, die) => (Array.isArray(rule?.effects) ? rule.effects : []).filter(row => row?.die === die);

  // die は1から。元の payload は変えず、直した写しを返す。
  function change(payload, action, die, value) {
    const result = window.CatalogJson.clone(payload), faces = parse(payload.ダイス威力);
    if (!faces) throw new Error('ダイス威力を「+1d3+2d4」の形にしてください。');
    const rule = result.特記処理 ?? {};
    if (!object(rule) || rule.effects !== undefined && !Array.isArray(rule.effects) || rule.hard_dice !== undefined && !Array.isArray(rule.hard_dice)) {
      throw new Error('特記処理はJSONの節で修正してください。');
    }
    const renumber = move => {
      for (const row of rule.effects || []) if (Number.isInteger(row?.die)) row.die = move(row.die);
      if (rule.hard_dice) rule.hard_dice = rule.hard_dice.map(move).sort((a, b) => a - b);
    };
    if (action === 'add') {
      if (faces.length >= MAX_DICE) throw new Error(`ダイスは${MAX_DICE}個までです。`);
      faces.push(faces.at(-1) ?? 4);
    } else if (action === 'remove') {
      if (effectsAt(rule, die).length) throw new Error(`${mark(die)}には効果が付いています。効果を消すか、ほかの打へ移してから削除してください。`);
      faces.splice(die - 1, 1);
      if (rule.hard_dice) rule.hard_dice = rule.hard_dice.filter(number => number !== die);
      renumber(number => number > die ? number - 1 : number);
    } else if (action === 'up' || action === 'down') {
      const other = action === 'up' ? die - 1 : die + 1;
      if (other < 1 || other > faces.length) return result;
      [faces[die - 1], faces[other - 1]] = [faces[other - 1], faces[die - 1]];
      renumber(number => number === die ? other : number === other ? die : number);
    } else if (action === 'faces') {
      if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw new Error('面の数は0以上の整数で入力してください。');
      faces[die - 1] = Number(value);
    } else if (action === 'hard') {
      const others = (rule.hard_dice || []).filter(number => number !== die);
      rule.hard_dice = value ? [...others, die].sort((a, b) => a - b) : others;
    } else if (action === 'effect') {
      rule.effects = [...rule.effects || [], { type: 'APPLY_STATE', timing: 'HIT', target: 'target', die }];
    }
    if (rule.hard_dice && !rule.hard_dice.length) delete rule.hard_dice;
    if (rule.effects?.length || rule.hard_dice) rule.schema ??= 'skill_json_rule_v2';
    result.特記処理 = rule;
    result.ダイス威力 = compose(faces);
    return result;
  }

  function render(payload, error, schemas) {
    const dice = parse(payload.ダイス威力), rule = object(payload.特記処理) ? payload.特記処理 : {};
    const problem = `<span class="cat-field-error" id="cat-error-ダイス威力">${h(error)}</span>`;
    if (!dice) return window.CatalogSkillEffects.control('ダイス威力', payload.ダイス威力, { type: 'string' }, 'id="cat-field-ダイス威力" data-field="ダイス威力"') + problem;
    const attack = ['物理', '魔法'].includes(payload.分類), hard = Array.isArray(rule.hard_dice) ? rule.hard_dice : [];
    const stat = window.CatalogSkillNotes.correctionOf(payload);
    const button = (label, action, die, name, disabled) => `<button type="button" class="cat-button" data-dice-action="${action}" data-die="${die}" aria-label="${mark(die)}${name}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    const rows = dice.map((faces, index) => {
      const die = index + 1;
      const chips = effectsAt(rule, die).map(row => `<span class="cat-chip">${h(window.CatalogSkillEffects.summary(row, schemas))}</span>`).join('');
      const hardBox = attack || hard.includes(die) ? `<label class="cat-check"><input type="checkbox" data-dice-hard="${die}" ${hard.includes(die) ? 'checked' : ''}>強硬</label>` : '';
      return `<li class="cat-dice-row"><strong class="cat-dice-mark">${mark(die)}</strong><span class="cat-dice-d">d</span><input type="number" min="0" step="1" data-dice-faces="${die}" aria-label="${mark(die)}の面の数" value="${faces}">${hardBox}<span class="cat-dice-effects">${chips}${attack ? button('この打に効果を追加', 'effect', die, 'に効果を追加') : ''}</span><span class="cat-dice-tools">${button('↑', 'up', die, 'を前へ', index === 0)}${button('↓', 'down', die, 'を後ろへ', die === dice.length)}${button('削除', 'remove', die, 'を削除')}</span></li>`;
    }).join('');
    return `<div class="cat-dice cat-field-wide" data-dice><span class="cat-field-label">ダイス威力 <output class="cat-dice-value">${h(compose(dice))}</output></span>${rows ? `<ol class="cat-dice-list">${rows}</ol>` : '<p class="cat-caption">ダイスなし（1打）</p>'}${stat ? `<p class="cat-caption">①の面数に${stat.label}を加算</p>` : ''}<div class="cat-dice-row"><button type="button" class="cat-button" data-dice-action="add" ${dice.length >= MAX_DICE ? 'disabled' : ''}>ダイスを追加</button></div>${problem}</div>`;
  }
  // 文章欄のタイミングのボタンに、ダイスの数・強硬の番号・牽制かどうかを伝える。
  function attribute(payload) {
    const rule = payload.特記処理, hard = Array.isArray(rule?.hard_dice) ? rule.hard_dice : [];
    const curb = Array.isArray(rule?.tags) && rule.tags.includes(skillTagNames.manual.FEINT);
    return `data-catalog-dice="${parse(payload.ダイス威力)?.length || 1}" ${hard.length ? `data-catalog-hard="${h(hard.join())}" ` : ''}${curb ? 'data-catalog-curb ' : ''}`;
  }
  window.CatalogSkillDice = { MAX_DICE, HIT_TIMINGS, attribute, mark, parse, compose, change, render };
})();
