import { resolveWaitMs } from './resolve_stage_timing.js';
import { isOneSided, resultText } from './resolve_exchange.js';
import { applyLayout, getLayout, sideBox, fitStage } from './resolve_stage_layout.js';

export const plainSkillText = text => String(text).replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1');
const attributePaths = {
  斬撃: 'M8 29 27 5l5 5L13 33 5 36Z M20 24l10 8 M27 28l-6 8',
  打撃: 'M9 5h19l5 13-14 5-14-5Z M17 22v14h6V22',
  貫通: 'M20 3 27 15l-5 8v14h-4V23l-5-8Z M10 28h20',
};

export function renderResolveStage(flow, step, state, layout) {
  state = { ...state, stepActorVisuals: step.actorVisuals };
  const e = value => flow._escape(String(value ?? ''));
  const oneSided = step.kind !== 'fizzle' && isOneSided(step);
  const portrait = id => {
    const visual = flow._actorVisualMeta(id, state);
    return `<div class="portrait${visual.image ? '' : ' missing-portrait'}" data-anchor="portrait:${e(id)}">${visual.image
      ? `<img src="${e(visual.image)}" alt="${e(visual.name)}" draggable="false">`
      : `<div class="silhouette-head"></div><div class="silhouette-body"></div><span class="silhouette-initial">${e(Array.from(visual.name)[0] || '?')}</span>`}</div>`;
  };
  const gem = side => `<div class="gem reveal-block reveal-power"><div class="gem-facets"></div><strong class="power-number" data-anchor="power:${side}">—</strong><small class="power-range"></small></div>`;
  const descriptions = [];
  const combatants = ['attacker', 'defender'].map(side => {
    const id = step[`${side}ActorId`] || flow._slotActorId(step[`${side}SlotId`], state) || (side === 'defender' ? step.targetActorId : null);
    const unarmed = oneSided && side === 'defender';
    const meta = flow._resolveSkillMeta(step, side);
    // 不発の守備側も札を残す。進行・判定用の一方攻撃判定とは分ける。
    if (step.kind === 'fizzle' && side === 'defender' && step.defenderSkillId) {
      meta.id = step.defenderSkillId;
      meta.name = step.defenderSkillNameHint || flow._skillNameFromData(flow._skillById(meta.id)) || meta.id;
    }
    const data = flow._skillById(meta.id) || {};
    const char = flow._characterById(id, state);
    const enemy = typeof window !== 'undefined' && typeof window.resolveTokenSide === 'function'
      ? window.resolveTokenSide(char) === 'enemy' : char?.type === 'enemy';
    const name = flow._actorNameById(id, state) || '-';
    const fields = ['コスト', '発動時効果', '特記'].filter(label => String(data[label] || '').trim());
    if (!unarmed && fields.length) descriptions.push({ side, name: meta.name, fields: fields.map(label => `<div class="skill-field" data-field="${label}">${label}　${e(plainSkillText(data[label]))}</div>`).join('') });
    const attribute = data['属性'] || '';
    const plaque = unarmed ? '' : `<div class="skill-plaque reveal-block reveal-power"><span class="attribute-icon">${attributePaths[attribute] ? `<svg viewBox="0 0 40 40" role="img" aria-label="${e(attribute)}"><path d="${attributePaths[attribute]}"></path></svg>` : ''}</span><span class="skill-name" title="${e(meta.name)}">${e(meta.name)}</span><small class="skill-id">${e(meta.id)}</small></div>${gem(side)}<div class="dice-row reveal-block reveal-power"></div>`;
    return `<div class="combatant ${side} ${enemy ? 'enemy' : 'ally'}" data-anchor="half:${side}">${portrait(id)}<div class="stack-row ${side}" data-stack-actor-id="${e(id)}"></div><div class="character-name" title="${e(name)}"><span class="name-text">${e(name)}</span><span class="vitals"></span></div>${plaque}</div>`;
  }).join('');
  const lanes = ['attacker', 'defender'].map(side => ['damage', 'band'].map(kind => {
    const b = sideBox(layout, layout[kind], side);
    return `<div class="${kind}-lane" data-anchor="${kind}:${side}" style="left:${b.x}px;top:${b.y}px;width:${b.width}px;height:${b.height}px"></div>`;
  }).join('')).join('');
  const attacker = flow._actorNameFromStep(step, state, 'attacker');
  const defender = flow._actorNameFromStep(step, state, 'defender');
  const result = resultText(step, { attacker, defender });
  const headline = step.kind === 'fizzle' ? '不発' : oneSided ? `${attacker} 勝利` : flow._outcomeHeadline(step, attacker, defender);
  const tiebreak = flow._tiebreakNoteForStep(step, state);
  return `<div class="resolve-stage-host"><div class="resolve-stage-canvas${layout.width === 660 ? ' narrow' : ''}${step.kind === 'fizzle' ? ' fizzle' : ''}">
    <div class="resolve-flow-card theatre">
      <div class="top-band"><span class="resolve-title">GEMLIA / RESOLVE</span><span class="resolve-flow-kind">${e(flow._kindLabel(step.kind))}　#<span class="step-number"></span></span><span class="resolve-flow-reveal-stage phase-label"></span></div>
      <div class="arena" data-anchor="arena">${combatants}${lanes}<div class="clash-point" data-anchor="clash">${step.kind === 'fizzle' ? '不発' : oneSided ? e(flow._kindLabel(step.kind)) : 'VS'}</div></div>
      <div class="result-band reveal-block reveal-outcome"><span class="result-winner" title="${e(headline)}">${e(headline)}</span><span class="result-damage">・ ${e(result.damage)}</span><span class="result-notes" title="${e(result.notes)}">${e(result.notes)}</span></div>
      <div class="exchange-caption"></div>
      <div class="progress-band"><button type="button" class="resolve-flow-next-btn">次のマッチへ</button><button type="button" class="resolve-flow-claim-btn">進行役を引き継ぐ</button><label class="resolve-flow-auto-label"><input type="checkbox" class="resolve-flow-auto-checkbox"> 自動進行（表示後${resolveWaitMs(step) / 1000}秒）</label><div class="resolve-flow-waiting"></div><div class="resolve-flow-timer"><div class="fill"></div></div></div>
      <div class="resolve-stage-notes">${tiebreak ? `<div class="resolve-flow-tiebreak">${e(tiebreak)}</div>` : ''}${step.notes ? `<div class="resolve-flow-notes reveal-block reveal-outcome">${e(step.notes)}</div>` : ''}</div>
    </div>
    <div class="skill-descriptions reveal-block reveal-power" data-active="${descriptions[0]?.side || 'attacker'}"${descriptions.length ? '' : ' hidden'}><div class="description-tabs">${descriptions.map(d => `<button type="button" class="description-tab ${d.side}" data-side="${d.side}" aria-pressed="${d.side === descriptions[0].side}">${d.side === 'attacker' ? '攻撃側' : '防御側'}</button>`).join('')}</div>${descriptions.map(d => `<section class="description ${d.side}"><h3>${d.side === 'attacker' ? '攻撃側' : '防御側'} / ${e(d.name)}</h3><div class="skill-copy">${d.fields}</div></section>`).join('')}</div>
  </div></div>`;
}

// 区切りごとに変わる文字だけを書き換える。同じ内容なら触らない。
export function renderExchange(canvas, frame) {
  const write = (node, key, text) => {
    if (!node || node.dataset.key === key) return false;
    node.dataset.key = key;
    if (text !== undefined) node.textContent = text;
    return true;
  };
  for (const side of ['attacker', 'defender']) {
    const { dice, power, range, note, hp, barrier } = frame[side];
    const node = canvas.querySelector(`.combatant.${side}`);
    if (!node) continue;
    const vitals = hp === null ? '' : `HP ${hp}${barrier ? `　バリア ${barrier}` : ''}`;
    write(node.querySelector('.vitals'), vitals, vitals);
    write(node.querySelector('.power-number'), String(power ?? '—'), String(power ?? '—'));
    const small = note || (range ? `${range.min}〜${range.max}` : '');
    write(node.querySelector('.power-range'), small, small);
    const row = node.querySelector('.dice-row');
    if (write(row, JSON.stringify(dice))) row.replaceChildren(...dice.map((die, i) => {
      const chip = row.ownerDocument.createElement('span');
      chip.className = ['die', die.state, die.hard && 'hard', die.active && 'active'].filter(Boolean).join(' ');
      chip.textContent = die.text;
      chip.title = [`${i + 1}個目`, die.faces === null ? '消滅済み' : `d${die.faces}`, die.hard && '強硬',
        { lost: '消滅', breaking: '消滅', restored: '出目0で復帰' }[die.state]].filter(Boolean).join('・');
      return chip;
    }));
  }
  write(canvas.querySelector('.exchange-caption'), frame.caption, frame.caption);
}

export function fitNames(canvas) {
  for (const title of canvas.querySelectorAll('.skill-name')) {
    title.style.fontSize = '';
    const size = parseFloat(getComputedStyle(title).fontSize);
    if (title.scrollWidth > title.clientWidth) title.style.fontSize = `${size * Math.max(0.8, title.clientWidth / title.scrollWidth)}px`;
  }
}

export function fitResolveStage(panel, layout, viewportWidth, viewportHeight) {
  const canvas = panel.querySelector('.resolve-stage-canvas');
  const host = panel.querySelector('.resolve-stage-host');
  if (!canvas || !host) return;
  applyLayout(canvas, layout);
  const extra = panel.querySelector('.resolve-stage-notes')?.offsetHeight || 0;
  const descriptions = panel.querySelector('.skill-descriptions');
  const sized = { ...layout, cardHeight: layout.cardHeight + extra,
    copyHeight: descriptions?.hidden ? 0 : layout.copyHeight };
  applyLayout(canvas, sized);
  const available = panel.clientWidth || viewportWidth;
  const fit = fitStage(sized, available * 0.92, viewportHeight);
  if (descriptions) {
    descriptions.style.height = `${fit.copyHeight}px`;
    descriptions.style.display = fit.copyHeight ? '' : 'none';
    for (const tab of descriptions.querySelectorAll('.description-tab')) {
      if (tab.dataset.bound) continue;
      tab.dataset.bound = '1';
      tab.addEventListener('click', () => {
        descriptions.dataset.active = tab.dataset.side;
        for (const item of descriptions.querySelectorAll('.description-tab')) item.setAttribute('aria-pressed', String(item === tab));
      });
    }
  }
  canvas.style.transform = `scale(${fit.scale})`;
  host.style.width = `${layout.width * fit.scale}px`;
  host.style.height = `${fit.height * fit.scale}px`;
  fitNames(canvas);
}

export function currentStageLayout(panel) {
  return getLayout(panel?.querySelector('.resolve-stage-canvas')?.classList?.contains('narrow') ? 660 : 1180);
}
