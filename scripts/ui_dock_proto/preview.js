const $ = id => document.getElementById(id);
const icons = new Map(catalog.icons.map(icon => [icon.id, icon]));
const primaryVariants = { a: 'A 線画', d: 'D 格子の線画', dp: 'D′ 宝石の色', emoji: '今の絵文字' };
const variants = { ...primaryVariants, b: 'B ドット', c: 'C 使い分け' };
const samples = {
  normal: 'ふつう',
  hover: 'ホバー',
  focus: 'キーボードのフォーカス',
  disabled: '押せない',
  used: '使用済み',
  open: '窓を開いている',
  minimized: '最小化中',
};
const inventory = [['potion', 3], ['ether', 2], ['bandage', 4], ['smoke', 1]];
const dockIcons = catalog.icons.filter(icon => icon.room);
const forRoom = room => dockIcons.filter(icon => icon.room === 'both' || icon.room === room);
const stateMarks = { open: '▣', minimized: '−' };
const view = new URLSearchParams(location.search).get('view');

function glyph(id, variant, nativeScale, candidate) {
  const icon = icons.get(id);
  const original = catalog.originals[id];
  const pixel = icon.files[variant]?.endsWith('.json');
  const grid = variant === 'd' || variant === 'dp';
  const mark = document.createElement(pixel ? 'canvas' : 'span');
  mark.setAttribute('aria-hidden', 'true');
  mark.className = pixel ? 'glyph pixel' : 'glyph';
  if (nativeScale) mark.style.setProperty('--glyph-size', `${(pixel ? 16 : grid ? 24 : 32) * nativeScale}px`);
  if (pixel) {
    mark.width = original.pixel.width;
    mark.height = original.pixel.height;
    const context = mark.getContext('2d');
    original.pixel.rows.forEach((row, y) => [...row].forEach((cell, x) => {
      if (cell === '.') return;
      context.fillStyle = catalog.palette[cell];
      context.fillRect(x, y, 1, 1);
    }));
  } else if (variant === 'emoji') {
    mark.classList.add('emoji');
    if (icon.current === 'relic') mark.innerHTML = `<svg viewBox="0 0 24 24">${catalog.relicPath}</svg>`;
    else mark.textContent = icon.emoji;
  } else if (grid) {
    mark.innerHTML = candidate ? original.candidates[candidate] : original.grid;
    if (variant === 'dp' && icon.gem) {
      for (const face of mark.querySelectorAll('[data-face="main"]')) {
        face.style.fill = `var(--dock-gem-${icon.gem})`;
      }
    }
  } else {
    mark.innerHTML = original.line;
  }
  return mark;
}

function badge(className) {
  const badge = document.createElement('span');
  badge.className = className;
  badge.setAttribute('aria-hidden', 'true');
  return badge;
}

function paintDockButton(button, { disabled = false, used = false, mode = 'closed', demo = 'auto' }) {
  button.dataset.demo = demo;
  button.dataset.used = used;
  button.dataset.windowState = mode;
  if (button.tagName === 'BUTTON') {
    button.disabled = disabled;
    const description = [button.dataset.label];
    if (used) description.push('使用済み');
    if (disabled) description.push('押せない');
    if (mode !== 'closed') description.push(samples[mode]);
    button.setAttribute('aria-label', description.join('、'));
    if (button.hasAttribute('aria-controls')) button.setAttribute('aria-expanded', String(mode === 'open'));
  }
  const availability = button.querySelector('.availability-mark');
  const visibility = button.querySelector('.visibility-mark');
  availability.textContent = disabled ? '×' : used ? '✓' : '';
  availability.hidden = !availability.textContent;
  visibility.textContent = stateMarks[mode] || '';
  visibility.hidden = !visibility.textContent;
}

function createDockButton(icon, variant, preview = false) {
  const button = document.createElement(preview ? 'span' : 'button');
  button.className = 'dock-button';
  button.dataset.label = icon.count ? `${icon.name}（${icon.count}件）` : icon.name;
  if (!preview) {
    button.id = icon.id;
    button.type = 'button';
  }
  button.append(glyph(icon.id, variant), badge('dock-mark availability-mark'), badge('dock-mark visibility-mark'));
  if (icon.count) {
    const count = badge('count-mark');
    count.textContent = icon.count;
    button.append(count);
  }
  return button;
}

function svgGlyph(svg) {
  const mark = document.createElement('span');
  mark.className = 'glyph';
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = svg;
  return mark;
}

function candidateTable(table) {
  table.classList.add('candidate-table');
  table.innerHTML = '<thead><tr><th scope="col">操作・意匠</th><th scope="col">32px</th><th scope="col">64px（2倍）</th><th scope="col">比較する操作</th></tr></thead><tbody></tbody>';
  return (label, makeGlyph) => {
    const row = table.tBodies[0].insertRow();
    row.innerHTML = `<th scope="row">${label}</th>`;
    for (const size of [32, 64]) {
      const holder = document.createElement('span');
      holder.className = 'candidate-glyph';
      holder.style.setProperty('--glyph-size', `${size}px`);
      holder.append(makeGlyph());
      row.insertCell().append(holder);
    }
    return row;
  };
}

function renderExplorationComparison() {
  $('capture').hidden = true;
  const sheet = $('sheet');
  sheet.hidden = false;
  sheet.innerHTML = `<h1>探索のドック</h1><nav class="sheet-nav" aria-label="ドックの切り替え">
    <a href="./index.html">戦闘のドック</a><a href="?view=exploration" aria-current="page">探索のドック</a>
    </nav><div class="condition-row" id="exploration-options"></div>
    <div id="exploration-sample" class="state-strip" role="group" aria-label="探索のドックの見本"></div>
    <section id="exploration-candidates"><h2>探索のドックのアイコン候補</h2><table class="sheet-table"></table></section>`;

  const groups = [
    ['dock-background-icon', 'dock-exploration-roll-icon'],
    ['dock-add-char-icon', 'dock-staging-icon', 'dock-quick-edit-icon'],
    ['dock-glossary-icon', 'dock-sound-toggle-icon'],
    ['dock-to-battle-btn'],
  ];
  const sample = $('exploration-sample');
  for (const [index, group] of groups.entries()) {
    if (index) sample.append(badge('divide'));
    for (const id of group) {
      const design = catalog.explorationCandidates.find(candidate => candidate.id === id);
      const label = design?.name ?? (id === 'dock-sound-toggle-icon' ? 'SE' : icons.get(id).name);
      const frame = document.createElement('span');
      frame.className = 'dock-button';
      frame.id = `sample-${id}`;
      frame.title = label;
      frame.setAttribute('role', 'img');
      frame.setAttribute('aria-label', label);
      frame.append(svgGlyph(design ? design.designs[0].svg : catalog.explorationOriginals[id]));
      sample.append(frame);
      if (!design) continue;
      const choice = document.createElement('label');
      choice.textContent = label;
      const select = document.createElement('select');
      select.id = `choice-${id}`;
      design.designs.forEach(({ name }, index) => select.add(new Option(name, index)));
      select.addEventListener('change', () => frame.replaceChildren(svgGlyph(design.designs[select.value].svg)));
      choice.append(select);
      $('exploration-options').append(choice);
    }
  }

  const addRow = candidateTable(sheet.querySelector('table'));
  for (const { name, designs } of catalog.explorationCandidates) {
    for (const [index, design] of designs.entries()) {
      const row = addRow(`${name}｜${design.name}${index === 0 ? '（アプリ）' : ''}`, () => svgGlyph(design.svg));
      if (name !== '戦闘パートへ戻る') row.insertCell();
      else if (index === 0) {
        const reference = row.insertCell();
        reference.rowSpan = designs.length;
        reference.innerHTML = `<div class="candidate-reference">${[32, 64].map(size => `
          <div style="--glyph-size:${size}px">
            <figure><span class="candidate-glyph map-reference">${catalog.explorationOriginals['dock-to-exploration-btn']}</span>
              <figcaption>探索パートへ切替</figcaption></figure>
            <figure><span class="candidate-glyph op go" aria-hidden="true">⚔</span><figcaption>戦闘突入</figcaption></figure>
          </div>`).join('')}</div>`;
      }
    }
  }
}

function renderComparison() {
  $('capture').hidden = true;
  const sheet = $('sheet');
  sheet.hidden = false;
  const active = view.startsWith('icons-') ? view.slice(6) : view;
  const title = { 'dock-states': 'ドックの状態', pairs: '取り違えやすい組', candidates: 'D 候補｜戦闘開始／解決開始・マッチ実行・設定' }[active]
    || `アイコン原図｜${variants[active]}`;
  sheet.innerHTML = `<h1>${title}</h1><nav class="sheet-nav" aria-label="比較図"><a href="./index.html">試作へ戻る</a>
    <a href="?view=exploration">探索のドック</a>
    <a href="?view=dock-states">状態の比較図</a><a href="?view=pairs">取り違えやすい組</a>
    <a href="?view=candidates">D 候補の比較図</a>${Object.entries(variants).map(([id, label]) =>
    `<a href="?view=icons-${id}">${label}</a>`).join('')}</nav>`;
  sheet.querySelector(`[href="?view=${view}"]`).setAttribute('aria-current', 'page');
  const table = document.createElement('table');
  table.className = 'sheet-table';
  sheet.append(table);
  if (active === 'candidates') {
    const addRow = candidateTable(table);
    for (const [index, { name, svg }] of catalog.resolveStartCandidates.entries()) {
      const row = addRow(`戦闘開始／解決開始｜${name}${index === 0 ? '（採用）' : ''}`, () => svgGlyph(svg));
      if (index === 0) {
        const reference = row.insertCell();
        reference.rowSpan = catalog.resolveStartCandidates.length;
        reference.innerHTML = `<div class="candidate-reference">
          <figure><span class="candidate-glyph op go" style="--glyph-size:32px" aria-hidden="true">⚔</span><figcaption>戦闘突入</figcaption></figure>
          <figure><span class="candidate-glyph" id="candidate-match-reference"></span><figcaption>マッチ実行</figcaption></figure>
        </div>`;
        reference.querySelector('#candidate-match-reference').append(glyph('dock-match-icon', 'd', undefined, 'tokens'));
      }
    }
    for (const id of ['dock-match-icon', 'dock-settings-icon']) {
      const icon = icons.get(id);
      const designs = [['', '第2回の D'], ...Object.entries(icon.candidates).map(([key, { name }]) => [key, name])];
      for (const [key, name] of designs) {
        const row = addRow(`${icon.name}｜${name}`, () => glyph(id, 'd', undefined, key));
        if (id === 'dock-match-icon' && !key) {
          const reference = row.insertCell();
          reference.rowSpan = designs.length;
          reference.innerHTML = `<div class="candidate-reference">${[32, 64].map(size =>
            `<figure><span class="candidate-glyph op go" style="--glyph-size:${size}px" aria-hidden="true">⚔</span><figcaption>戦闘突入<br>${size}px</figcaption></figure>`).join('')}</div>`;
        } else if (id === 'dock-settings-icon') {
          row.insertCell();
        }
      }
    }
    return;
  }
  if (active === 'dock-states') {
    table.innerHTML = `<thead><tr><th scope="col">状態</th>${Object.values(primaryVariants).map(label =>
      `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody></tbody>`;
    for (const [state, label] of Object.entries(samples)) {
      const row = table.tBodies[0].insertRow();
      row.innerHTML = `<th scope="row">${label}</th>`;
      for (const variant of Object.keys(primaryVariants)) {
        const strip = document.createElement('div');
        strip.className = 'state-strip';
        strip.dataset.variant = variant;
        strip.setAttribute('aria-hidden', 'true');
        let previous;
        for (const icon of forRoom('normal')) {
          if (previous && previous !== icon.role) strip.append(badge('divide'));
          previous = icon.role;
          const button = createDockButton(icon, variant, true);
          paintDockButton(button, {
            disabled: state === 'disabled',
            used: state === 'used',
            mode: Object.hasOwn(stateMarks, state) ? state : 'closed',
            demo: state,
          });
          strip.append(button);
        }
        row.insertCell().append(strip);
      }
    }
    return;
  }
  if (active === 'pairs') {
    table.classList.add('pairs-table');
    table.innerHTML = '<thead><tr><th scope="col">操作</th><th scope="col">A 線画</th><th scope="col">D 格子の線画</th></tr></thead><tbody></tbody>';
    for (const pair of [
      ['dock-item-icon', 'dock-staging-icon'],
      ['dock-glossary-icon', 'dock-quick-edit-icon'],
      ['dock-match-icon', 'battle-start'],
    ]) {
      const names = pair.map(id => icons.get(id)?.name || '戦闘突入（ヘッダー）');
      const row = table.tBodies[0].insertRow();
      row.innerHTML = `<th scope="row">${names.join('<br>／ ')}</th>`;
      for (const variant of ['a', 'd']) {
        const cell = row.insertCell();
        for (const [index, id] of pair.entries()) {
          const sample = document.createElement('figure');
          const holder = document.createElement('span');
          holder.className = 'pair-glyph';
          if (icons.has(id)) holder.append(glyph(id, variant));
          else {
            holder.classList.add('op', 'go');
            holder.textContent = '⚔';
            holder.setAttribute('aria-hidden', 'true');
          }
          const caption = document.createElement('figcaption');
          caption.textContent = names[index];
          sample.append(holder, caption);
          cell.append(sample);
        }
      }
    }
    return;
  }
  table.classList.add('icon-table');
  table.innerHTML = '<thead><tr><th scope="col">名前</th><th scope="col">役目</th><th scope="col">1倍</th><th scope="col">2倍</th><th scope="col">ID</th></tr></thead><tbody></tbody>';
  for (const icon of icons.values()) {
    const row = table.tBodies[0].insertRow();
    row.innerHTML = `<th scope="row" class="icon-name">${icon.name}</th><td>${catalog.roles[icon.role]}</td>
      <td><div class="icon-cell"></div></td><td><div class="icon-cell"></div></td><td class="icon-id">${icon.id}</td>`;
    row.querySelectorAll('.icon-cell').forEach((cell, scale) => cell.append(glyph(icon.id, active, scale + 1)));
  }
}

function initializeRoom() {
  const panels = {
    'dock-immediate-icon': { panel: $('skill-window'), key: 'skill', mode: 'closed' },
    'dock-item-icon': { panel: $('item-window'), key: 'item', mode: 'closed' },
    'dock-settings-icon': { panel: $('settings-flyout'), key: 'settings', mode: 'closed' },
  };
  const skillDock = 'dock-immediate-icon';
  const itemDock = 'dock-item-icon';
  const settingsDock = 'dock-settings-icon';
  let counts = new Map(inventory);
  let used = false;
  let selectedVariant = 'd';
  let room = 'normal';
  let demo = 'auto';
  let round = 1;
  let fighting = true;
  let roundOpen = true;
  let lastPanel;
  let test;
  let results = {};
  const resultKey = 'gemuria-ui-dock-ui2f-results-v1';
  try {
    results = JSON.parse(localStorage.getItem(resultKey)) || {};
  } catch {
    // Browser settings can make file: storage unavailable.
  }

  function inform(text) { $('room-message').textContent = text; }

  function paint() {
    for (const icon of dockIcons) {
      const button = $(icon.id);
      const skill = icon.id === skillDock;
      const empty = icon.id === itemDock && [...counts.values()].every(count => count === 0);
      button.hidden = icon.room !== 'both' && icon.room !== room;
      paintDockButton(button, {
        disabled: !test && skill && demo === 'disabled',
        used: !test && (skill ? used || demo === 'used' : empty),
        mode: test ? 'closed' : panels[icon.id]?.mode,
        demo: !test && skill ? demo : 'auto',
      });
    }
    for (const entry of Object.values(panels)) entry.panel.hidden = Boolean(test) || entry.mode !== 'open';
    const spent = used || demo === 'used';
    $('skill').disabled = spent;
    $('execute').disabled = spent || !$('skill').value;
    $('skill-note').hidden = !spent;
    for (const [id, count] of counts) {
      $(`count-${id}`).textContent = `×${count}`;
      $(`use-${id}`).disabled = count === 0;
    }
  }

  function setPanel(id, mode, moveFocus = true) {
    const entry = panels[id];
    entry.mode = mode;
    if (mode === 'open') lastPanel = id;
    if (mode === 'closed' && id === skillDock) $('skill').value = '';
    paint();
    if (!moveFocus) return;
    if (mode !== 'open') {
      $(id).focus();
    } else if (id === skillDock) {
      ($('skill').disabled ? $('skill-minimize') : $('skill')).focus();
    } else if (id === itemDock) {
      ($('inventory').querySelector('button:not(:disabled)') || $('item-minimize')).focus();
    } else {
      $('settings-close').focus();
    }
  }

  function dismiss(id, mode) {
    if (id === skillDock && (demo === 'open' || demo === 'minimized')) {
      $('dock-state').value = demo = 'auto';
    }
    setPanel(id, mode);
    inform(`${icons.get(id).name}の${mode === 'minimized' ? '窓を最小化しました。ドックから復帰できます。' : '窓を閉じました。'}`);
  }

  function chooseDock(id) {
    if (test) {
      answer(id);
      return;
    }
    const entry = panels[id];
    if (!entry) {
      inform(`${icons.get(id).name}のアイコン見本です。`);
    } else if (entry.mode === 'open') {
      dismiss(id, id === settingsDock ? 'closed' : 'minimized');
    } else {
      setPanel(id, 'open');
      inform(`${icons.get(id).name}の窓を開きました。`);
    }
  }

  for (const role of ['battle', 'character', 'reference']) {
    const group = document.createElement('div');
    group.className = 'dock-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', catalog.roles[role]);
    for (const icon of dockIcons.filter(icon => icon.role === role)) {
      const button = createDockButton(icon, selectedVariant);
      const entry = panels[icon.id];
      if (entry) button.setAttribute('aria-controls', entry.panel.id);
      button.addEventListener('click', () => chooseDock(icon.id));
      group.append(button);
    }
    $('dock').append(group);
  }

  for (const [id] of inventory) {
    const { name } = icons.get(id);
    const row = document.createElement('li');
    row.innerHTML = `<span class="item-glyph" data-glyph="${id}"></span><span class="item-name">${name}</span>
      <span class="item-count" id="count-${id}"></span>
      <button type="button" class="sculpt primary" id="use-${id}" aria-label="${name}を使用">使用</button>`;
    $('inventory').append(row);
    $(`use-${id}`).addEventListener('click', () => {
      if (counts.get(id) <= 0) return;
      const remaining = counts.get(id) - 1;
      counts.set(id, remaining);
      paint();
      if (remaining === 0) ($('inventory').querySelector('button:not(:disabled)') || $('item-minimize')).focus();
      inform(`「${name}」を使用しました。残り${remaining}個。`);
    });
  }
  for (const id of ['skill-window', 'item-window']) {
    for (const corner of ['tl', 'tr', 'bl', 'br']) $(id).append(badge(`prong ${corner}`));
  }
  for (const [id, { key }] of Object.entries(panels)) {
    $(`${key}-minimize`)?.addEventListener('click', () => dismiss(id, 'minimized'));
    $(`${key}-close`).addEventListener('click', () => dismiss(id, 'closed'));
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (test) {
      stopTest(false);
      return;
    }
    const visible = Object.entries(panels).filter(([, entry]) => entry.mode === 'open');
    const target = visible.find(([, entry]) => entry.panel.contains(document.activeElement))
      || visible.find(([id]) => id === lastPanel) || visible.at(-1);
    if (target) dismiss(target[0], 'closed');
  });
  $('skill').addEventListener('change', paint);
  $('execute').addEventListener('click', () => {
    if (!$('skill').value || used || demo === 'used') return;
    used = true;
    paint();
    $('skill-minimize').focus();
    inform('「猛攻の輝き」を実行しました。');
  });

  function chooseVariant(variant) {
    selectedVariant = variant;
    const comparing = variant === 'dc';
    const style = comparing ? 'd' : variant;
    document.body.dataset.variant = style;
    $('candidate-control').hidden = !comparing;
    $('icons-link').href = comparing ? '?view=candidates' : `?view=icons-${style}`;
    for (const button of document.querySelectorAll('[data-variant-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.variantChoice === variant));
    }
    const replacements = comparing ? { 'dock-match-icon': $('match-candidate').value, 'dock-settings-icon': 'gear' } : {};
    for (const icon of dockIcons) {
      $(icon.id).querySelector('.glyph').replaceWith(glyph(icon.id, style, undefined, replacements[icon.id]));
    }
    for (const holder of document.querySelectorAll('[data-glyph]')) {
      holder.replaceChildren(glyph(holder.dataset.glyph, style));
    }
  }
  for (const button of document.querySelectorAll('[data-variant-choice]')) {
    button.addEventListener('click', () => chooseVariant(button.dataset.variantChoice));
  }
  const matchCandidates = icons.get('dock-match-icon').candidates;
  for (const [key, { name }] of Object.entries(matchCandidates)) $('match-candidate').add(new Option(name, key));
  $('match-candidate').addEventListener('change', () => chooseVariant(selectedVariant));
  $('room-kind').addEventListener('change', event => {
    room = event.target.value;
    const name = event.target.selectedOptions[0].textContent;
    $('room-name').textContent = name;
    paint();
    inform(`${name}に切り替えました。`);
  });
  for (const [id, property, parse] of [
    ['viewport-width', '--room-width', value => `${value}px`],
    ['viewport-zoom', '--room-zoom', value => Number(value) / 100],
  ]) {
    $(id).addEventListener('change', event => $('room').style.setProperty(property, parse(event.target.value)));
  }
  for (const [state, name] of Object.entries(samples)) $('dock-state').add(new Option(name, state));
  $('dock-state').addEventListener('change', event => {
    const lastDemo = demo;
    demo = event.target.value;
    if (demo === 'open' || demo === 'minimized') {
      setPanel(skillDock, demo, false);
    } else if (demo !== 'auto' || lastDemo === 'open' || lastDemo === 'minimized') {
      setPanel(skillDock, 'closed', false);
    } else {
      paint();
    }
  });
  for (const button of document.querySelectorAll('[data-op]')) {
    button.addEventListener('click', () => {
      switch (button.dataset.op) {
        case 'round-start':
          if (!roundOpen) round++;
          fighting = roundOpen = true;
          used = false;
          break;
        case 'round-end': roundOpen = false; break;
        case 'battle-start': fighting = roundOpen = true; break;
        case 'battle-end': fighting = roundOpen = false; break;
        case 'reset':
          round = 1;
          fighting = roundOpen = true;
          used = false;
          counts = new Map(inventory);
          $('skill').value = '';
          $('dock-state').value = demo = 'auto';
          for (const entry of Object.values(panels)) entry.mode = 'closed';
          break;
      }
      $('round-status').textContent = fighting ? `戦闘中 · R${round}${roundOpen ? '' : '終了'}` : '戦闘終了';
      inform(`${button.textContent.trim()}を反映しました。`);
      paint();
    });
  }

  function showResults() {
    $('results').replaceChildren();
    const labels = { ...variants, ...Object.fromEntries(Object.entries(matchCandidates).map(([key, { name }]) =>
      [`dc-${key}`, `D 候補・${name}`])) };
    for (const [variant, title] of Object.entries(labels)) {
      const result = results[variant];
      if (!result) continue;
      const entry = document.createElement('div');
      entry.id = `result-${variant}`;
      const term = document.createElement('dt');
      term.textContent = title;
      const detail = document.createElement('dd');
      detail.textContent = `平均 ${(result.average / 1000).toFixed(2)}秒 · 誤答 ${result.errors} · ${result.room}・${result.width}・${result.zoom}%`;
      entry.append(term, detail);
      $('results').append(entry);
    }
    $('results').hidden = !$('results').childElementCount;
  }

  function setTestControls(running) {
    if (running) document.body.setAttribute('data-testing', '');
    else document.body.removeAttribute('data-testing');
    $('start-test').hidden = running;
    $('stop-test').hidden = !running;
    for (const element of document.querySelectorAll('#toolbar button, #toolbar select, [data-op]')) {
      element.disabled = running;
    }
    paint();
  }

  function question() {
    $('test-prompt').textContent = `${test.index + 1}/10　「${icons.get(test.deck[test.index]).name}」を押してください`;
    test.started = performance.now();
  }

  function stopTest(completed) {
    test = undefined;
    setTestControls(false);
    $('test-prompt').textContent = completed ? '10問終了。結果を記録しました。' : '小テストを中止しました。';
    $('start-test').focus();
  }

  function answer(id) {
    if (id !== test.deck[test.index]) {
      test.errors++;
      const target = icons.get(test.deck[test.index]);
      $('test-prompt').textContent = `${test.index + 1}/10　「${target.name}」を押してください（押し間違い ${test.errors}回）`;
      return;
    }
    test.total += performance.now() - test.started;
    test.index++;
    if (test.index < test.deck.length) {
      question();
      return;
    }
    const key = selectedVariant === 'dc' ? `dc-${$('match-candidate').value}` : selectedVariant;
    results[key] = {
      average: test.total / test.deck.length,
      errors: test.errors,
      room: $('room-name').textContent,
      width: $('viewport-width').value,
      zoom: $('viewport-zoom').value,
    };
    let saved = true;
    try {
      localStorage.setItem(resultKey, JSON.stringify(results));
    } catch {
      saved = false;
    }
    showResults();
    stopTest(true);
    inform(saved ? '小テストを完了しました。' : '小テストを完了しました。結果はこのページを開いている間、表示されます。');
  }

  $('start-test').addEventListener('click', () => {
    const order = forRoom(room).map(icon => icon.id);
    const deck = [...order, ...order.slice(0, 10 - order.length)];
    do {
      for (let index = deck.length - 1; index > 0; index--) {
        const swap = Math.floor(Math.random() * (index + 1));
        [deck[index], deck[swap]] = [deck[swap], deck[index]];
      }
    } while (deck.some((id, index) => id === deck[index - 1]));
    test = { deck, index: 0, errors: 0, total: 0 };
    setTestControls(true);
    inform('左のドックから選んでください。');
    $(order[0]).focus();
    question();
  });
  $('stop-test').addEventListener('click', () => stopTest(false));
  chooseVariant('d');
  paint();
  showResults();
}

if (view === 'exploration') renderExplorationComparison();
else if (['dock-states', 'pairs', 'candidates'].includes(view) || (view?.startsWith('icons-') && Object.hasOwn(variants, view.slice(6)))) renderComparison();
else initializeRoom();
document.body.dataset.ready = 'true';
