/** 戦闘の音の試聴。盤面・再生・音は本番のコードをそのまま動かし、このページは記録と音の案だけを渡す。 */

import { Director } from './director.js';
import { Choice, LIVE, MUTE } from './plans.js';

const ROUNDS = ['arts', 'duels', 'long', 'wide'];
// 1回の試聴で決める音は4つまで（計画55 §14.4）。組の名前 → 音の名前。飛ぶ音と命中は合わせて1つと数える。
const TURNS = {};
const USER = 'listener';
const OPENING = 1900; // ROUND N を見せてから解決を始めるまで（ms）
// 本番の app.bundle.js のうち、戦闘の画面が使う分。順番は scripts/build_frontend.mjs と同じ。
const CLASSIC = ['buff_data', 'common/glossary_ui', 'common/log_core', 'common/char_json', 'common/speed_range', 'common/skill_effect_text',
    'common/system_window', 'sound_fx', 'fx/fx_core', 'fx/fx_effects', 'fx/hidden_passive_fx', 'fx/fx_player', 'legacy_globals', 'action_dock',
    'exploration/exploration_dock', 'visual/visual_globals', 'visual/visual_layout', 'visual/visual_ui', 'visual/visual_combat_session', 'common/character_parts', 'modals'];
const LABELS = { roll: 'ダイスを振る', reroll: '振り直す', charge: '最後の打の溜め',
    rise: '斬撃：接近', cut: '斬撃：接触', sweep: '斬撃：振り抜き', swing: '打撃：振り', blow: '打撃：命中', rush: '貫通：踏み込み', thrust: '貫通：命中',
    cutStrong: '強力な斬撃：命中', blowStrong: '強力な打撃：命中', thrustStrong: '強力な貫通：命中', circle: '魔法陣',
    bladeFly: '魔法の刃：飛ぶ', bladeBolt: '魔法の刃：命中', hammerFly: '魔法の槌：飛ぶ', hammerBolt: '魔法の槌：命中',
    needleFly: '魔法の針：飛ぶ', needleBolt: '魔法の針：命中', slashFly: '遠隔の斬撃：飛ぶ', slashBolt: '遠隔の斬撃：命中',
    strikeFly: '遠隔の打撃：飛ぶ', strikeBolt: '遠隔の打撃：命中', pierceFly: '遠隔の貫通：飛ぶ', pierceBolt: '遠隔の貫通：命中', heavy: '最後の打の重さ', soak: '全て吸収', evade: '回避',
    clash: '衝突（武器）', flash: '衝突（魔法）', chip: 'ダイスが欠ける', shatter: 'ダイスが砕ける', guard: '防御',
    fall: '倒れる', run: '走り寄り', enter: '戦闘突入', round: 'ROUND N', ready: '全員の宣言が揃う', victory: '勝利', defeat: '敗北', 'gem-blessing': '宝石の加護' };

const $ = id => document.getElementById(id);
const json = async url => (await fetch(url)).json();
const load = src => new Promise((done, fail) => {
    document.head.append(Object.assign(document.createElement('script'), { src, onload: done, onerror: () => fail(Error(src)) }));
});

// 画面の側からは、つながっている socket に見える。返事は本物と同じく、送り終えた後に届く。
const heard = new Map();
const send = (name, data) => { for (const run of heard.get(name) ?? []) run(structuredClone(data)); };
const director = new Director({ send, user: USER });
const socket = {
    connected: true, id: USER,
    on(name, run) { heard.set(name, [...heard.get(name) ?? [], run]); },
    off(name) { heard.delete(name); },
    emit(name, data) { if (name === 'battle_resolve_flow_control') setTimeout(() => director.control(data)); },
    timeout() { return this; },
};

Object.assign(window, { socket, currentUserId: USER, currentUsername: '試聴', currentUserAttribute: 'Player', currentRoomName: '試聴',
    skillTagNames: await json('/data/skill_tag_names.json'), allSkillData: {}, allItemData: {}, allPassiveData: {}, glossaryData: {}, battleState: {} });
$('main-content').innerHTML = await (await fetch('/static/4_visual_battle.html')).text();
for (const name of CLASSIC) await load(`/static/js/${name}.js`);
await import('/static/js/battle/index.js');
const { LEVEL } = await import('/static/js/battle/duel/sounds.js');
window.setBattleView('battle');
window.setupChatDrawer();
window.setupBoard();

const { SoundFx, ResolveFlow: flow, BattleStore: store, BoardPresentationCoordinator: board } = window;
const names = Object.keys(LEVEL), table = SoundFx.effectSources;
const [plans, ...rounds] = await Promise.all([json('/plans.json'), ...ROUNDS.map(name => json(`rounds/${name}.json`))]);
// 解決の外の節目は、短い場面を続けて見せる。round は始めのラウンド、wait は次の場面までの長さ（ms）。
const conclude = outcome => window.showCombatConclusionResult({ id: `${outcome}-${performance.now()}`, outcome });
const MOMENTS = [
    { name: '戦闘突入', wait: 4000, round: 0, phase: 'ready', run(scene) {
        store.setState({ combat_phase: 'active' });
        director.openRound(scene);
    } },
    { name: '全員の宣言が揃う', wait: 2200, run: () => send('battle_resolve_ready', { ready: true }) },
    { name: '勝利', wait: 4800, run: () => conclude('VICTORY') },
    { name: '敗北', wait: 4800, run: () => conclude('DEFEAT') },
];
rounds.unshift({ ...rounds[0], title: '節目　戦闘突入・宣言が揃う・勝利・敗北', moments: true });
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
const play = SoundFx.playNamed;
SoundFx.playNamed = (name, ...rest) => {
    const row = rows.get(name);
    row.classList.add('is-heard');
    clearTimeout(row.timer);
    row.timer = setTimeout(() => row.classList.remove('is-heard'), 220);
    return play(name, ...rest);
};

let starting = 0;
/** 盤面を、ラウンドの前の姿へ戻す。 */
function reset({ before, skills }, extra) {
    clearTimeout(starting);
    SoundFx.stopNamed();
    document.querySelector('.combat-conclusion-result')?.click();
    window.allSkillData = skills;
    board.resetForRoom();
    store.resetForRoom(structuredClone({ ...before, resolveReady: false, resolveTrace: [], resolvePresentation: null, ...extra }));
}

// 0ラウンド目にしておくと、続く知らせで ROUND N の題字が出る。
const BLANK = { round: 0, slots: {}, intents: {}, timeline: [] };

function moment(scene, n) {
    const { run, wait, round = 1, phase = 'active' } = MOMENTS[n];
    reset(scene, { combat_phase: phase, ...(round ? {} : BLANK) });
    $('listen-step').value = n;
    starting = setTimeout(() => {
        run(scene);
        const next = $('listen-loop').checked ? n : n + 1;
        if (MOMENTS[next]) starting = setTimeout(() => moment(scene, next), wait);
    }, 500);
}

/** 始めから流す。 */
function start() {
    const round = rounds[$('listen-round').value], { before, skills } = round;
    if (round.moments) {
        $('listen-step').replaceChildren(...MOMENTS.map(({ name }, n) => new Option(name, n)));
        $('listen-step').disabled = false;
        count(new Map([[0, ['enter', 'ready', 'victory', 'defeat'].map(name => ({ name }))]]));
        return moment(round, 0);
    }
    reset(round, BLANK);
    $('listen-step').disabled = true;
    count(new Map());
    director.openRound(round);
    starting = setTimeout(() => {
        director.resolve(round);
        const { cues } = flow.reel;
        count(cues);
        $('listen-step').replaceChildren(...flow.steps.map(({ index, order, row }) => {
            const who = before.characters.concat(Object.values(row.actor_visuals ?? {})).find(char => char.id === row.attacker_actor_id)?.name;
            const skill = skills[row.outcome_payload?.skill_id]?.['デフォルト名称'];
            return new Option(order[0] ? `${order[0]}　${[who, skill].filter(Boolean).join('・')}` : '宝石の加護', index);
        }));
        $('listen-step').disabled = false;
    }, OPENING);
}

function count(cues) {
    const all = [...cues.values()].flat();
    if (all.length) all.push({ name: 'round' }); // 題字の音は、再生の外で1回鳴る
    for (const [name, row] of rows) {
        const n = all.filter(cue => cue.name === name).length;
        row.cells[1].textContent = all.length ? n : '';
        row.classList.toggle('is-unused', all.length > 0 && !n);
    }
}

store.subscribe(({ resolvePresentation: now }) => {
    if (now?.status === 'playing' && !$('listen-step').disabled) $('listen-step').value = now.current_step_index;
});
$('listen-turn').append(...Object.keys(TURNS).map(turn => new Option(turn)));
$('listen-turn').parentElement.hidden = !Object.keys(TURNS).length;
$('listen-turn').onchange = event => { choice.turn = TURNS[event.target.value] ?? null; apply(); };
$('listen-round').append(...rounds.map(({ title }, n) => new Option(title, n)));
$('listen-round').onchange = $('listen-start').onclick = start;
$('listen-step').onchange = event => {
    const round = rounds[$('listen-round').value];
    if (round.moments) moment(round, Number(event.target.value));
    else if (director.show) director.jump(Number(event.target.value));
};
$('listen-loop').onchange = event => { director.loop = event.target.checked; };

for (const plan of buttons) assign(plan === LIVE ? choice.live : plans[plan]); // 全ての案を先に読んでおく
apply();
document.body.dataset.ready = '';
