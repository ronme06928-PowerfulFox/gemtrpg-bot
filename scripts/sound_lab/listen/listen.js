/** 戦闘の音の試聴。盤面・再生・音は本番のコードをそのまま動かし、このページは記録と音の案だけを渡す。 */

import { Director } from './director.js';
import { Choice, LIVE, MUTE } from './plans.js';

const ROUNDS = ['arts', 'duels', 'long', 'wide'];
// 1回の試聴で決める音は4つまで（E01 §8.8）。組の名前 → 音の名前。飛ぶ音と命中は合わせて1つと数える。
const TURNS = { 'ラウンドと解決の始まり': ['round', 'speed', 'resolve'] };
const USER = 'listener';
const OPENING = 1900; // ROUND N を見せてから解決を始めるまで（ms）
const THINK = 1000; // サーバーが解決を計算する長さ（ms）。本番の4対4に合わせる
// 本番の app.bundle.js のうち、戦闘の画面が使う分。順番は scripts/build_frontend.mjs と同じ。
const CLASSIC = ['buff_data', 'common/glossary_ui', 'common/log_core', 'common/char_json', 'common/speed_range', 'common/skill_effect_text', 'master_data/skill_notes',
    'common/system_window', 'sound_fx', 'fx/fx_core', 'fx/fx_effects', 'fx/hidden_passive_fx', 'fx/fx_player', 'legacy_globals', 'action_dock',
    'exploration/exploration_dock', 'visual/visual_globals', 'visual/visual_layout', 'visual/visual_ui', 'visual/visual_combat_session', 'common/character_parts', 'modals'];
const LABELS = { roll: 'ダイスを振る', reroll: '振り直す', charge: '最後の打の溜め',
    rise: '斬撃：接近', cut: '斬撃：接触', sweep: '斬撃：振り抜き', swing: '打撃：振り', blow: '打撃：命中', rush: '貫通：踏み込み', thrust: '貫通：命中',
    cutStrong: '強力な斬撃：命中', blowStrong: '強力な打撃：命中', thrustStrong: '強力な貫通：命中', circle: '魔法陣',
    bladeFly: '魔法の刃：飛ぶ', bladeBolt: '魔法の刃：命中', hammerFly: '魔法の槌：飛ぶ', hammerBolt: '魔法の槌：命中',
    needleFly: '魔法の針：飛ぶ', needleBolt: '魔法の針：命中', slashFly: '遠隔の斬撃：飛ぶ', slashBolt: '遠隔の斬撃：命中',
    strikeFly: '遠隔の打撃：飛ぶ', strikeBolt: '遠隔の打撃：命中', pierceFly: '遠隔の貫通：飛ぶ', pierceBolt: '遠隔の貫通：命中', heavy: '最後の打の重さ', soak: '全て吸収', evade: '回避',
    clash: '衝突（武器）', flash: '衝突（魔法）', chip: 'ダイスが欠ける', shatter: 'ダイスが砕ける', guard: '防御',
    fall: '倒れる', run: '走り寄り', enter: '戦闘突入', round: 'ROUND N', speed: '速度の円が降りる', resolve: '解決の始まり', ready: '全員の宣言が揃う', victory: '勝利', defeat: '敗北',
    pick: '技を選ぶ', aim: '相手を決める', commit: '確定', cancel: '取り消し', deny: '使えない',
    aid: '支援', wide: '広域の始まり', appear: '登場', vanish: '退場', 'gem-blessing': '宝石の加護' };

const $ = id => document.getElementById(id);
const json = async url => (await fetch(url)).json();
const load = src => new Promise((done, fail) => {
    document.head.append(Object.assign(document.createElement('script'), { src, onload: done, onerror: () => fail(Error(src)) }));
});

// 画面の側からは、つながっている socket に見える。返事は本物と同じく、送り終えた後に届く。
const heard = new Map();
const send = (name, data) => { for (const run of heard.get(name) ?? []) run(structuredClone(data)); };
const director = new Director({ send, user: USER });
let startResolve = () => {}; // 「解決開始」が押された時
const socket = {
    connected: true, id: USER,
    on(name, run) { heard.set(name, [...heard.get(name) ?? [], run]); },
    off(name) { heard.delete(name); },
    emit(name, data) {
        if (name === 'battle_resolve_flow_control') setTimeout(() => director.control(data));
        if (name === 'battle_resolve_start') setTimeout(() => startResolve(), 40);
        if (name.startsWith('battle_intent_')) setTimeout(() => answer(name, data), 40);
    },
    timeout() { return this; },
};

Object.assign(window, { socket, currentUserId: USER, currentUsername: '試聴', currentUserAttribute: 'Player', currentRoomName: '試聴',
    catalogNoCorrectionNotes: await json('/data/skill_no_correction_notes.json'), skillTagNames: await json('/data/skill_tag_names.json'), allSkillData: {}, allItemData: {}, allPassiveData: {}, glossaryData: {}, battleState: {} });
$('main-content').innerHTML = await (await fetch('/static/4_visual_battle.html')).text();
for (const name of CLASSIC) await load(`/static/js/${name}.js`);
await import('/static/js/battle/index.js');
const { LEVEL } = await import('/static/js/battle/duel/sounds.js');
const { heardLandings, landings } = await import('/static/js/battle/board/opening_cues.js');
window.setBattleView('battle');
window.setupChatDrawer();
window.setupBoard();

const { SoundFx, ResolveFlow: flow, BattleStore: store, BoardPresentationCoordinator: board } = window;
const names = Object.keys(LEVEL), table = SoundFx.effectSources;
const [plans, ...rounds] = await Promise.all([json('/plans.json'), ...ROUNDS.map(name => json(`rounds/${name}.json`))]);
/** 宣言の返事。サーバーと同じく、全員分の宣言を届け直す。 */
function answer(name, { slot_id, skill_id, target }) {
    const { room_id, battle_id, round, phase, slots, timeline, intents } = store.state;
    const row = name === 'battle_intent_uncommit' ? { ...intents[slot_id], committed: false }
        : { slot_id, skill_id, target, committed: name === 'battle_intent_commit' };
    send('battle_state_updated', { room_id, battle_id, round, phase, slots, timeline, intents: { ...intents, [slot_id]: row } });
}

// 解決の外の音は、短い場面を続けて見せる。names は鳴る音、round は始めのラウンド、wait は次の場面までの長さ（ms）。
const speeds = ({ before }) => heardLandings(landings(Object.keys(before.slots).length)).map(() => 'speed');
const conclude = outcome => window.showCombatConclusionResult({ id: `${outcome}-${performance.now()}`, outcome });
const MOMENTS = [
    { name: '戦闘突入', names: ['enter', 'round', ...speeds(rounds[0])], wait: 4000, round: 0, phase: 'ready', run(scene) {
        store.setState({ combat_phase: 'active' });
        director.openRound(scene);
    } },
    { name: '全員の宣言が揃う', names: ['ready'], wait: 2200, run: () => send('battle_resolve_ready', { ready: true }) },
    { name: '勝利', names: ['victory'], wait: 4800, run: () => conclude('VICTORY') },
    { name: '敗北', names: ['defeat'], wait: 4800, run: () => conclude('DEFEAT') },
];

// 手元の操作。味方を自分の物にし、本番の手札と速度の円を順に押す。記録の宣言を、速い枠からたどる。
const SEALED = 'B-01'; // 使えない技の見本
const desk = structuredClone(rounds[0]), { slots: deskSlots, intents: deskIntents } = desk.before;
const mine = Object.keys(deskSlots).filter(id => deskSlots[id].team === 'ally').sort((a, b) => deskSlots[b].initiative - deskSlots[a].initiative);
const orders = mine.map(id => ({ slot: id, skill: deskIntents[id].skill_id, foe: deskIntents[id].target.slot_id }));
for (const char of desk.before.characters) if (char.type === 'ally') char.owner = '試聴';
for (const id of mine) delete deskIntents[id];
desk.before.usableSkillIds = Object.fromEntries(mine.map(id => [id, Object.keys(desk.skills).filter(skill => skill !== SEALED)]));
const slot = id => document.querySelector(`.slot-badge[data-slot-id="${id}"]`).click();
const card = id => document.querySelector(`.skill-card[data-skill-id="${id}"]`).click();
const press = act => document.querySelector(`#battle-hand [data-act="${act}"]`).click();
const [one, two] = orders;
const DESK = [
    { name: '技を選んでから、相手を押す', names: ['pick', 'commit'], wait: 2800,
        steps: [[0, () => slot(one.slot)], [600, () => card(one.skill)], [1500, () => slot(one.foe)]] },
    { name: '相手を先に押してから、技を選ぶ', names: ['aim', 'commit'], wait: 2800,
        steps: [[0, () => slot(two.slot)], [600, () => slot(two.foe)], [1500, () => card(two.skill)]] },
    { name: '確定を取り消す', names: ['pick', 'commit', 'cancel'], wait: 3400,
        steps: [[0, () => slot(one.slot)], [500, () => card(one.skill)], [1100, () => slot(one.foe)], [2100, () => press('uncommit')]] },
    { name: '使えない技を押す', names: ['deny'], wait: 2200, steps: [[0, () => slot(one.slot)], [700, () => card(SEALED)]] },
    { name: '8回続けて宣言', names: Array(8).fill(['pick', 'commit']).flat(), wait: 11600,
        steps: orders.slice(0, 8).flatMap(({ slot: own, skill, foe }, n) => [[0, () => slot(own)], [400, () => card(skill)], [850, () => slot(foe)]]
            .map(([at, run]) => [n * 1350 + at, run])) },
    { name: '自分で押して試す', names: [], steps: [[0, () => slot(one.slot)]] },
];
const wide = rounds[ROUNDS.indexOf('wide')];
// 駒の出入り。ラウンドの変わり目と同じく、サーバーの状態が届いた時に盤面が動かす。
const without = (...ids) => wide.before.characters.filter(char => !ids.includes(char.id));
const arrive = (...ids) => () => send('state_updated', { ...wide.before, characters: without(...ids).map(char => ({ ...char, is_summoned: char.id === 'ally3' })) });
const COMINGS = [
    { name: '召喚が現れて、期限で消える', names: ['appear', 'vanish'], wait: 4600, away: ['ally3'],
        steps: [[1100, arrive()], [2900, arrive('ally3')]] },
    { name: '増援が2人現れる', names: ['appear'], wait: 3400, away: ['enemy1', 'enemy2'],
        steps: [[1100, arrive()]] },
];
// ラウンドの始まりと解決の始まり。「解決開始」は本物のボタンを押し、計算の長さだけ待たせる。
const calculate = think => scene => {
    startResolve = () => { director.begin(scene); later(() => director.resolve(scene), think); };
    document.getElementById('sr-resolve-confirm-btn').click();
};
const duel = rounds[ROUNDS.indexOf('duels')];
const STARTS = [
    { name: 'ROUND N と速度の円', names: ['round', ...speeds(duel)], wait: 2600, round: 0, run: scene => director.openRound(scene) },
    { name: '解決開始　待ち1秒（4対4）', names: ['resolve'], wait: 4600, run: calculate(1000) },
    { name: '解決開始　待ち2秒（6対6）', names: ['resolve'], wait: 5600, run: calculate(2000) },
    { name: '解決開始　待ちなし', names: ['resolve'], wait: 3600, run: calculate(0) },
];
// 音の鳴る段だけを抜いた短いラウンド。支援は、値の変わる段を別の記録から借りる。
const heal = rounds[ROUNDS.indexOf('duels')].after.resolveTrace.find(row => row.step_index === 11);
const pick = [25, 11, 1, 2, 3, 21].map(n => (n === 11 ? heal : wide.after.resolveTrace.find(row => row.step_index === n)));
const short = { ...wide, title: '残りの音　支援・広域・召喚（短い版）',
    after: { ...wide.after, resolveTrace: pick.map((row, n) => ({ ...row, step: n + 1, step_index: n, step_total: pick.length })) } };
const last = rounds[0];
rounds.unshift({ ...last, title: '節目　戦闘突入・宣言が揃う・勝利・敗北', scenes: MOMENTS });
rounds.unshift({ ...desk, title: '手元の操作　技・相手・確定・取り消し・使えない', scenes: DESK });
rounds.unshift({ ...duel, title: '始まり　ROUND N・速度の円・解決開始', scenes: STARTS }, short, { ...wide, title: '駒の出入り　登場・退場', scenes: COMINGS });
const choice = new Choice(plans, { ...table });
const rows = new Map(), buttons = [LIVE, ...Object.keys(plans)];

/** 対応表を入れ替える。unlock が、まだ読んでいない素材を読む。 */
function assign(sources) {
    for (const name of Object.keys(table)) delete table[name];
    Object.assign(table, sources);
    SoundFx.unlock();
}

function apply() {
    assign(choice.table(names));
    for (const [name, row] of rows) {
        row.querySelector('select').value = choice.of(name);
        row.hidden = choice.turn !== null && !choice.turn.includes(name);
        row.classList.toggle('is-silent', !table[name]);
        row.classList.toggle('is-tried', ![LIVE, MUTE].includes(choice.of(name)));
    }
    for (const button of $('listen-plans').children) button.setAttribute('aria-pressed', String(button.value === choice.plan));
}

for (const name of names) {
    const row = document.createElement('tr'), pick = document.createElement('select');
    const solo = Object.assign(document.createElement('button'), { type: 'button', textContent: '▶', title: 'この音だけ鳴らす。何種類かある音は、押すたびに替わる' });
    pick.append(...choice.options(name).map(plan => new Option(plan)));
    pick.disabled = pick.length < 2;
    pick.onchange = () => { choice.one(name, pick.value); apply(); };
    let take = 0;
    solo.onclick = () => SoundFx.playNamed(name, performance.now(), { gain: LEVEL[name], take: take++ });
    for (const cell of [LABELS[name] ?? name, '', pick, solo]) row.insertCell().append(cell);
    row.title = name;
    rows.set(name, row);
    document.querySelector('#listen-sounds tbody').append(row);
}
buttons.forEach((plan, n) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', value: plan, textContent: `${n} ${plan}`, title: `数字の${n}でも選べる` });
    button.onclick = () => { choice.all(plan); apply(); };
    $('listen-plans').append(button);
});
document.addEventListener('keydown', event => {
    if (event.target.closest('input, select') || event.ctrlKey || event.altKey || event.metaKey || !/^\d$/.test(event.key)) return;
    $('listen-plans').children[event.key]?.click();
});

// 鳴った合図の行を光らせる。素材のない合図も出す。
const playNamed = SoundFx.playNamed;
SoundFx.playNamed = (name, ...rest) => {
    const row = rows.get(name);
    row.classList.add('is-heard');
    clearTimeout(row.timer);
    row.timer = setTimeout(() => row.classList.remove('is-heard'), 220);
    return playNamed(name, ...rest);
};

let timers = [];
const later = (run, ms) => timers.push(setTimeout(run, ms));
/** 盤面を、ラウンドの前の姿へ戻す。 */
function reset({ before, skills }, extra) {
    timers.forEach(clearTimeout);
    timers = [];
    SoundFx.stopNamed();
    document.querySelector('.combat-conclusion-result')?.click();
    document.getElementById('map-token-layer').replaceChildren(); // 前の場面の駒を、出入りと間違えない
    window.allSkillData = skills;
    board.resetForRoom();
    store.resetForRoom(structuredClone({ ...before, resolveReady: false, resolveTrace: [], resolvePresentation: null, ...extra }));
    window.renderVisualMap();
}

// 0ラウンド目にしておくと、続く知らせで ROUND N の題字が出る。
const BLANK = { round: 0, slots: {}, intents: {}, timeline: [] };

function play(round, n) {
    const { run, steps = [[0, () => run(round)]], wait, away, round: from = 1, phase = 'active' } = round.scenes[n];
    reset(round, { combat_phase: phase, ...(from ? {} : BLANK), ...(away && { characters: without(...away) }) });
    $('listen-step').value = n;
    for (const [at, step] of steps) later(step, 500 + at);
    if (wait) later(() => {
        const next = $('listen-loop').checked ? n : n + 1;
        if (round.scenes[next]) play(round, next);
    }, 500 + wait);
}

/** 始めから流す。 */
function start() {
    const round = rounds[$('listen-round').value], { before, skills } = round;
    if (round.scenes) {
        $('listen-step').replaceChildren(...round.scenes.map(({ name }, n) => new Option(name, n)));
        $('listen-step').disabled = false;
        count(round.scenes.flatMap(({ names }) => names));
        return play(round, 0);
    }
    reset(round, BLANK);
    $('listen-step').disabled = true;
    count([]);
    director.openRound(round);
    later(() => director.begin(round), OPENING);
    later(() => {
        director.resolve(round);
        count(['round', ...speeds(round), 'resolve', ...[...flow.reel.cues.values()].flat().map(cue => cue.name)]); // 始まりの音は、再生の外で鳴る
        $('listen-step').replaceChildren(...flow.steps.map(({ index, order, row }) => {
            const who = before.characters.concat(Object.values(row.actor_visuals ?? {})).find(char => char.id === row.attacker_actor_id)?.name;
            const skill = skills[row.outcome_payload?.skill_id]?.['デフォルト名称'];
            return new Option(order[0] ? `${order[0]}　${[who, skill].filter(Boolean).join('・')}` : '宝石の加護', index);
        }));
        $('listen-step').disabled = false;
    }, OPENING + THINK);
}

/** all は、このラウンドで鳴る音の名前。 */
function count(all) {
    for (const [name, row] of rows) {
        const n = all.filter(heard => heard === name).length;
        row.cells[1].textContent = all.length ? n : '';
        row.classList.toggle('is-unused', all.length > 0 && !n);
    }
}

store.subscribe(({ resolvePresentation: now }) => {
    if (now?.status === 'playing' && !$('listen-step').disabled && !rounds[$('listen-round').value].scenes) $('listen-step').value = now.current_step_index;
});
$('listen-turn').append(...Object.keys(TURNS).map(turn => new Option(turn)));
$('listen-turn').parentElement.hidden = !Object.keys(TURNS).length;
$('listen-turn').onchange = event => { choice.turn = TURNS[event.target.value] ?? null; apply(); };
$('listen-round').append(...rounds.map(({ title }, n) => new Option(title, n)));
$('listen-round').onchange = $('listen-start').onclick = start;
$('listen-step').onchange = event => {
    const round = rounds[$('listen-round').value];
    if (round.scenes) play(round, Number(event.target.value));
    else if (director.show) director.jump(Number(event.target.value));
};
$('listen-loop').onchange = event => { director.loop = event.target.checked; };

for (const plan of buttons) assign(plan === LIVE ? choice.live : plans[plan]); // 全ての案を先に読んでおく
apply();
document.body.dataset.ready = '';
