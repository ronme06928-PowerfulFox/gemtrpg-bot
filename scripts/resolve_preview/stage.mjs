import { isOneSided, resultText } from '../../static/js/battle/components/resolve_exchange.js';
import { kindNames } from './timeline.mjs';
import { plainSkillText } from './skill_text.mjs';
import { applyLayout, sideBox } from './layout.mjs';

export function el(tag, className = '', text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const attributePaths = {
  斬撃: 'M8 29 27 5l5 5L13 33 5 36Z M20 24l10 8 M27 28l-6 8',
  打撃: 'M9 5h19l5 13-14 5-14-5Z M17 22v14h6V22',
  貫通: 'M20 3 27 15l-5 8v14h-4V23l-5-8Z M10 28h20',
};
function attributeIcon(attribute) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 40 40');
  icon.setAttribute('aria-label', attribute);
  icon.setAttribute('role', 'img');
  const path = document.createElementNS(icon.namespaceURI, 'path');
  path.setAttribute('d', attributePaths[attribute]);
  icon.append(path);
  return icon;
}
function gem(key) {
  const node = el('div', 'gem');
  const number = el('strong', 'power-number', '—');
  number.dataset.anchor = `power:${key}`;
  node.append(el('div', 'gem-facets'), number, el('small', 'power-range'));
  return node;
}
function portrait(character, assets) {
  const node = el('div', `portrait ${character.image ? '' : 'missing-portrait'}`);
  node.dataset.anchor = `portrait:${character.id}`;
  if (character.image) {
    const image = el('img');
    image.src = assets[character.image];
    image.alt = character.name;
    image.draggable = false;
    node.append(image);
  } else {
    node.append(el('div', 'silhouette-head'), el('div', 'silhouette-body'), el('span', 'silhouette-initial', character.name.slice(0, 1)));
  }
  return node;
}

export function createStage(host, sample, timeline, assets, sampleIndex, layout) {
  const canvas = el('div', 'preview-canvas');
  applyLayout(canvas, layout);
  const theatre = el('article', 'theatre');
  const top = el('div', 'top-band');
  const kind = kindNames[sample.step.kind];
  top.append(el('span', 'resolve-title', 'GEMLIA / RESOLVE'), el('span', '', `${kind}　#${sampleIndex + 1}`));
  const phase = el('span', 'phase-label');
  top.append(phase);
  const arena = el('div', 'arena');
  arena.dataset.anchor = 'arena';
  const characters = sample.state.characters;
  const oneSided = sample.step.kind !== 'fizzle' && isOneSided(sample.step);
  const sides = {};
  for (const side of ['attacker', 'defender']) {
    const character = characters.find(c => c.id === sample.step[`${side}ActorId`]);
    const node = el('div', `combatant ${side} ${character.type}`);
    node.dataset.anchor = `half:${side}`;
    const skill = sample.skills[side];
    const unarmed = oneSided && side === 'defender';
    node.append(portrait(character, assets));
    const name = el('div', 'character-name');
    name.append(el('span', 'name-text', character.name), el('span', 'vitals'));
    name.title = character.name;
    node.append(name);
    if (!unarmed) {
      const plaque = el('div', 'skill-plaque');
      const attribute = el('span', 'attribute-icon');
      attribute.append(attributeIcon(skill.attribute));
      const title = el('span', 'skill-name', skill.name);
      title.title = skill.name;
      plaque.append(attribute, title, el('small', 'skill-id', skill.id));
      node.append(plaque, gem(side), el('div', 'dice-row'));
    }
    arena.append(node);
    sides[side] = node;
    for (const [kind, box] of [['band', layout.band], ['damage', layout.damage]]) {
      const lane = el('div', `${kind}-lane`);
      lane.dataset.anchor = `${kind}:${side}`;
      const bounds = sideBox(layout, box, side);
      Object.assign(lane.style, { left: `${bounds.x}px`, top: `${bounds.y}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
      arena.append(lane);
    }
  }
  const clash = el('div', 'clash-point', sample.step.kind === 'fizzle' ? '不発' : oneSided ? kindNames[sample.step.kind] : 'VS');
  clash.dataset.anchor = 'clash';
  arena.append(clash);
  const summary = el('div', 'result-band');
  const winnerId = sample.step[`${timeline.winner || 'attacker'}ActorId`];
  const winner = characters.find(c => c.id === winnerId);
  const winnerName = el('span', 'result-winner', sample.step.kind === 'fizzle' ? '不発' : `${winner.name} 勝利`);
  winnerName.title = winnerName.textContent;
  const nameOf = side => characters.find(c => c.id === sample.step[`${side}ActorId`]).name;
  const text = resultText(sample.step, { attacker: nameOf('attacker'), defender: nameOf('defender') });
  summary.append(winnerName, el('span', 'result-damage', `・ ${text.damage}`), el('span', 'result-notes', text.notes));
  const caption = el('div', 'exchange-caption');
  const footer = el('div', 'progress-band');
  const next = el('button', 'next-button', '次のマッチへ　→');
  next.type = 'button';
  next.setAttribute('aria-disabled', 'true');
  const auto = el('span', 'mock-auto', '◉ 自動進行');
  const progress = el('div', 'auto-progress');
  const progressFill = el('span');
  progress.append(progressFill);
  footer.append(next, auto, progress);
  theatre.append(top, arena, summary, caption, footer);
  const descriptions = el('div', 'skill-descriptions');
  // 狭い画面では2段に積まず、攻撃側・防御側をタブで切り替えて1段に収める。
  const tabs = el('div', 'description-tabs');
  descriptions.append(tabs);
  for (const side of ['attacker', 'defender']) {
    const skill = sample.skills[side];
    if (!skill || (oneSided && side === 'defender')) continue;
    const tab = el('button', `description-tab ${side}`, side === 'attacker' ? '攻撃側' : '防御側');
    tab.type = 'button';
    tab.addEventListener('click', () => { descriptions.dataset.active = side; });
    tabs.append(tab);
    const description = el('section', `description ${side}`);
    description.append(el('h3', '', `${side === 'attacker' ? '攻撃側' : '防御側'} / ${skill.name}`));
    const prose = el('div', 'skill-copy');
    for (const field of skill.fields) {
      const line = el('div', 'skill-field', `${field.label}　${plainSkillText(field.text)}`);
      line.dataset.field = field.label;
      prose.append(line);
    }
    description.append(prose);
    descriptions.append(description);
  }
  descriptions.dataset.active = 'attacker';
  canvas.append(theatre, descriptions);
  host.replaceChildren(canvas);
  return { canvas, theatre, arena, sides, summary, descriptions, progressFill, phase, clash };
}

export function fitNames(canvas) {
  for (const title of canvas.querySelectorAll('.skill-name')) {
    title.style.fontSize = '';
    const fullSize = parseFloat(getComputedStyle(title).fontSize);
    if (title.scrollWidth > title.clientWidth) {
      title.style.fontSize = `${fullSize * Math.max(0.8, title.clientWidth / title.scrollWidth)}px`;
    }
  }
}
