// 解決記録（計画74 §6「解決記録」）を表示の内容へ直す。区切りの番号と進み具合だけから決め、DOMも時計も読まない。
const SIDES = ['attacker', 'defender'];
const other = side => side === 'attacker' ? 'defender' : 'attacker';
const DAMAGE_STATUS = Object.freeze({ fissure: '亀裂', thorns: '荊棘', rupture: '破裂' });
const ROLE_NAMES = Object.freeze({ attack: '攻撃', guard: '防御', evade: '回避' });
// 威力の区切りのうち、出目を伏せておく割合。数字のロールが止まる頃に見せる。
const ROLLING = 0.6;

export const circled = n => n <= 20 ? String.fromCharCode(0x245f + n) : `${n}番`;
const eventsOf = step => step.exchange?.events || [];
const sum = values => values.reduce((total, value) => total + (value || 0), 0);

export function isOneSided(step) {
  if (step?.kind === 'fizzle') return true;
  if (!step?.exchange) return step?.kind === 'one_sided';
  const strike = eventsOf(step).findIndex(event => event.type === 'strike');
  return !step.exchange.defender && !eventsOf(step).slice(0, strike < 0 ? undefined : strike)
    .some(event => event.type === 'wait' && event.side === 'defender');
}

// 衝突1回・打1回ごとの区切り。`index` は出来事の番号。
export function exchangeBeats(step) {
  const events = eventsOf(step), beats = [];
  events.forEach((event, index) => {
    if (event.type === 'clash' || (event.type === 'strike' && !beats.length)) beats.push({ stage: 'power', index });
    if (event.type === 'blow') beats.push({ stage: 'attack', index });
  });
  const drawn = events.findIndex(event => event.type === 'decision' && event.winner === null);
  if (drawn >= 0 && !beats.some(beat => beat.stage === 'attack')) beats.push({ stage: 'attack', index: drawn });
  return beats;
}

function openSide(skill, state = {}) {
  return { skill, hp: state.hp ?? null, barrier: state.barrier ?? 0, power: null, range: null, note: '',
    dice: (skill?.dice || []).map((faces, i) => ({ text: `d${faces}`, faces, state: faces === null ? 'lost' : 'live',
      hard: skill.hard.includes(i + 1), active: false })) };
}

function bounds(skill, rolls, { stat = false, match = false, zero = [] } = {}) {
  const faces = rolls.map((roll, i) => roll === null || zero.includes(i + 1) ? 0 : skill.dice[i]);
  if (stat) faces.push(skill.stat_faces);
  const base = skill.base + (match ? skill.match_power : 0);
  return { min: base + faces.filter(Boolean).length, max: base + sum(faces) };
}

function showRolls(side, rolls, rolling = false) {
  side.dice.forEach((die, i) => {
    if (rolls[i] === null || rolls[i] === undefined) return;
    die.text = rolling ? `d${die.faces}` : String(rolls[i]);
  });
}
const breakDice = (side, lost) => lost.forEach(n => { side.dice[n - 1].state = 'breaking'; });

// 出来事1件を画面の状態へ重ねる。`rolling` の間は、出目と勝敗を伏せる。
function apply(view, ids, event, rolling = false) {
  if (event.type === 'wait') {
    const { hp, barrier } = view[event.side];
    view[event.side] = openSide(event.skill, { hp, barrier });
  } else if (event.type === 'clash') {
    SIDES.forEach((side, i) => {
      showRolls(view[side], event.rolls[i], rolling);
      Object.assign(view[side], { power: event.power[i], note: '',
        range: bounds(view[side].skill, event.rolls[i], { stat: true, match: true }) });
      if (!rolling) breakDice(view[side], event.lost[i]);
    });
  } else if (event.type === 'strike') {
    const side = view[event.side], skill = side.skill;
    const rolls = skill.dice.map((_, i) => event.dice.includes(i + 1) ? event.rolls[event.dice.indexOf(i + 1)] : null);
    const restored = event.dice.filter(n => side.dice[n - 1].state !== 'live');
    showRolls(side, rolls, rolling);
    for (const n of restored) side.dice[n - 1].state = 'restored';
    view.strike = event;
    if (!view.clashed) Object.assign(side, { power: skill.base + sum(event.rolls) + event.stat, note: '',
      range: bounds(skill, rolls, { stat: true, zero: restored }) });
  } else if (event.type === 'blow') {
    const side = view[view.strike.side];
    side.dice.forEach((die, i) => { die.active = i + 1 === event.die; });
    side.dice[event.die - 1].text = String(event.roll);
    view.blow = event;
  } else if (event.type === 'evade') {
    const attacker = view[view.strike.side], evader = view[other(view.strike.side)];
    Object.assign(attacker, { power: view.blow.power, range: null, note: `${circled(view.blow.die)}の打` });
    showRolls(evader, event.rolls);
    Object.assign(evader, { power: event.power, note: '', range: bounds(evader.skill, event.rolls) });
    breakDice(evader, event.lost);
  } else if ('target' in event) {
    for (const side of SIDES) if (ids[side] === event.target) {
      if ('hp_after' in event) view[side].hp = event.hp_after;
      if ('barrier_after' in event) view[side].barrier = event.barrier_after;
    }
  }
  if (event.type === 'clash') view.clashed = true;
}

const diceNames = numbers => numbers.map(circled).join('');

function captionFor(step, beat, rolling, names) {
  const events = eventsOf(step), event = events[beat.index];
  if (event.type === 'clash') {
    const order = events.slice(0, beat.index + 1).filter(row => row.type === 'clash').length;
    if (rolling) return `衝突${order}`;
    const lost = SIDES.filter((_, i) => event.lost[i].length)
      .map(side => `${names[side]}の${diceNames(event.lost[SIDES.indexOf(side)])}`).join('・');
    return [`衝突${order}`, event.winner ? `${names[event.winner]}の勝ち` : '相殺', lost && `${lost}が消滅`].filter(Boolean).join('　');
  }
  if (event.type === 'strike') return events[beat.index + 2]?.type === 'evade' ? '回避判定' : '一方攻撃';
  if (event.type === 'decision') return '引き分け';
  const strike = events.slice(0, beat.index).findLast(row => row.type === 'strike');
  const evade = events[beat.index + 1]?.type === 'evade' ? events[beat.index + 1] : null;
  return [strike.hard && '強硬攻撃', `${names[strike.side]}の${circled(event.die)}`, event.reused && '再使用', `威力${event.power}`,
    evade && (evade.evaded ? '→ 回避' : '→ 回避失敗')].filter(Boolean).join('　');
}

const waitCaption = event => `${event.source === 'again' ? '再回避' : `待機の${ROLE_NAMES[event.skill.role]}`}が反応`;

// beat は exchangeBeats の番号。-1 は名前、区切りの数以上は結果。
export function exchangeAt(step, beat, progress = 1, names = { attacker: '攻撃側', defender: '防御側' }) {
  const { attacker, defender, start } = step.exchange;
  const events = eventsOf(step), beats = exchangeBeats(step), current = beats[beat];
  const ids = { attacker: String(attacker.actor_id), defender: String(defender?.actor_id ?? step.defenderActorId ?? '') };
  const view = { attacker: openSide(attacker, start[ids.attacker]), defender: openSide(defender, start[ids.defender]) };
  const settled = beat < 0 ? beats[0]?.index ?? events.length : current?.index ?? events.length;
  for (const event of events.slice(0, settled)) apply(view, ids, event);
  for (const side of SIDES) for (const die of view[side].dice) {
    die.active = false;
    if (die.state === 'breaking') die.state = 'lost';
  }
  const rolling = current?.stage === 'power' && progress < ROLLING;
  let caption = '';
  if (current) {
    apply(view, ids, events[settled], rolling);
    // 打と回避判定は組で見せる。衝突のない攻撃の「威力」では、最初の打の判定まで先に振る。
    const blow = settled + (events[settled].type === 'strike' ? 1 : 0);
    if (events[blow]?.type === 'blow' && events[blow + 1]?.type === 'evade') {
      if (blow !== settled) apply(view, ids, events[blow]);
      apply(view, ids, events[blow + 1]);
      if (rolling) SIDES.forEach(side => view[side].dice.forEach(die => {
        die.active = false;
        if (die.state === 'breaking') die.state = 'live';
        if (die.state === 'live') die.text = `d${die.faces}`;
      }));
    }
    caption = captionFor(step, current, rolling, names);
  } else if (beat < 0) {
    caption = events.slice(0, settled).filter(event => event.type === 'wait').map(waitCaption).join('　');
  }
  for (const side of SIDES) for (const die of view[side].dice) if (die.state === 'lost') die.text = '✕';
  return { attacker: view.attacker, defender: view.defender, caption };
}

// 打つ側と避けられたか。結果の手前の演出が使う。
export function blowAt(step, beat) {
  const events = eventsOf(step), index = exchangeBeats(step)[beat]?.index;
  if (events[index]?.type !== 'blow') return null;
  const strike = events.slice(0, index).findLast(event => event.type === 'strike');
  return { ...events[index], side: strike.side, evaded: events[index + 1]?.type === 'evade' && events[index + 1].evaded };
}

function damageRows(events) {
  return events.filter(event => event.type === 'damage' && event.amount > event.absorbed).map(event => ({
    targetId: String(event.target), amount: event.amount - event.absorbed,
    kind: event.source === 'normal' ? 'dice' : 'effect', source: event.source, status: DAMAGE_STATUS[event.source] || null,
  }));
}

export const allDamage = step => damageRows(eventsOf(step));

// この段で倒れたまま終わる人。復活した人は含めない。
export function knockedOut(step) {
  const hp = new Map(eventsOf(step).filter(event => 'hp_after' in event).map(event => [String(event.target), event.hp_after]));
  return new Set(allDamage(step).map(row => row.targetId).filter(id => hp.get(id) === 0));
}

export function blowDamage(step, beat) {
  const beats = exchangeBeats(step);
  return beats[beat]?.stage === 'attack' ? damageRows(eventsOf(step).slice(beats[beat].index, beats[beat + 1]?.index)) : [];
}

// 最後以外の打のダメージは、対象ごとの合計を次の打が始まる時に出す。残りは結果で出す。
export function landedDamage(step, beat) {
  if (beat >= exchangeBeats(step).length - 1) return [];
  const totals = new Map();
  for (const { targetId, amount } of blowDamage(step, beat)) totals.set(targetId, (totals.get(targetId) || 0) + amount);
  return [...totals].map(([targetId, amount]) => ({ targetId, amount, kind: 'dice', source: 'normal', status: null }));
}

export function outcomeDamage(step) {
  const events = eventsOf(step), beats = exchangeBeats(step), last = beats.length - 1;
  const rest = events.filter((_, index) => !beats.some((beat, i) => beat.stage === 'attack' && i < last
    && index >= beat.index && index < beats[i + 1].index));
  return damageRows(rest);
}

export function damageSummary(step) {
  const total = { total: 0, dice: 0, stat: 0, effect: 0, absorbed: sum(eventsOf(step).map(event => event.absorbed)) };
  for (const row of allDamage(step)) {
    total.total += row.amount;
    total[row.source === 'normal' ? 'dice' : row.source === 'stat' ? 'stat' : 'effect'] += row.amount;
  }
  return total;
}

// 結果の帯の文。補足はバリアと、相手が倒れて出なかった打。
export function resultText(step, names) {
  const { total, dice, stat, effect, absorbed } = damageSummary(step);
  const ids = { attacker: step.attackerActorId, defender: step.defenderActorId };
  const parts = [`ダイス ${dice}`, stat && `能力補正 ${stat}`, `効果 ${effect}`].filter(Boolean).join(' ／ ');
  const notes = eventsOf(step).flatMap(event => {
    if (event.type === 'stop') return [`${names[event.side]}の${diceNames(event.unused)}は不発`];
    const side = event.type === 'barrier' && SIDES.find(name => String(ids[name]) === String(event.target));
    return side ? [`${names[side]} バリア+${event.amount}`] : [];
  });
  return { damage: `総ダメージ ${total}（${parts}）`, notes: [absorbed && `バリアで ${absorbed} 軽減`, ...notes].filter(Boolean).join('　') };
}
