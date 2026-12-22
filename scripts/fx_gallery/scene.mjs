import { ResolveFlowPanel } from '../../static/js/battle/components/ResolveFlowPanel.js';
import { playResolveStageFx, resolveStageTiming, resolveOutcomeWindow } from '../../static/js/battle/components/resolve_flow_fx.js';
import { STATUS_CONFIG } from '../../static/js/battle/utils/Constants.js';

// 本番の接続コードで配置・tone・tier・順序を決め、Fx.playの要求だけを採取する。
// initializeは呼ばず、時計・Socket・本物のパネルの再生を開始しない。
export function collectSceneEvents(scene, panel, level) {
  const flow = new ResolveFlowPanel();
  flow._activeStep = scene.step;
  flow._panelId = panel.id;
  flow._stepStartedAt = Date.now() - resolveStageTiming(scene.step).filter(row => row.stage !== 'outcome').reduce((sum, row) => sum + row.ms, 0);
  const fx = window.Fx;
  const previousPlay = fx.play;
  const previousNow = Date.now;
  const frozen = previousNow();
  const previousLevel = fx.getLevel;
  const previousStatus = window.STATUS_CONFIG;
  const events = [];
  let plan;
  try {
    Date.now = () => frozen;
    flow._stepStartedAt = frozen - resolveStageTiming(scene.step).filter(row => row.stage !== 'outcome').reduce((sum, row) => sum + row.ms, 0);
    window.STATUS_CONFIG = STATUS_CONFIG;
    fx.getLevel = () => level;
    fx.play = (name, params, options) => {
      // DOMは見本ごとにmount時に解決する。画像埋込みへ循環参照を渡さない。
      const { targets, cardTarget, ...values } = params;
      events.push({ name, params: values, at: (options.delaySeconds || 0) - (options.elapsedSeconds || 0),
        rate: options.rate || 1, host: options.host, className: options.className, left: options.left, top: options.top });
    };
    const rows = resolveStageTiming(scene.step);
    // 場面カードは最後の打から見せる。途中の打と衝突は解決パネルの見本で見る。
    if (rows.at(-2)?.stage === 'attack') playResolveStageFx(flow, { stage: 'attack', order: rows.length - 2 }, scene.state);
    plan = playResolveStageFx(flow, { stage: 'outcome' }, scene.state);
  } finally {
    Date.now = previousNow;
    if (previousPlay === undefined) delete fx.play;
    else fx.play = previousPlay;
    if (previousLevel === undefined) delete fx.getLevel;
    else fx.getLevel = previousLevel;
    window.STATUS_CONFIG = previousStatus;
  }
  return { events, groupCount: plan.groupCount, stopSeconds: plan.stopSeconds,
    endSeconds: plan.endSeconds, windowSeconds: resolveOutcomeWindow(scene.step) };
}
