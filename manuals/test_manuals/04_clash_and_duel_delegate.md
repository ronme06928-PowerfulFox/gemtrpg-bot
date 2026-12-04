# 04 1対1の解決

## 責務範囲
- `manager/battle/resolve_match_runtime.py`
- `manager/battle/resolve_legacy_log_adapter.py`
- `manager/battle/resolve_trace_runtime.py`
- `manager/battle/resolve_effect_runtime.py`

## 目的
- 1対1の判定・ダメージ・スキル効果を解決し、表示用のログとトレースを作る。
- ラウンドの行動順は `NEXT_ALLY` の対象選択に使う。計算結果の配信と保存は解決の進行側で行う。

## 自動テスト
```powershell
pytest -q tests/test_skill_target_tags.py tests/test_clash_pre_match_breakdown.py tests/test_select_resolve_timing_normalization.py
```

## 重点観点
- 1対1の計算中に行動順と手番が書き換わらない
- 解決パネルのログに威力・結果とスキル効果が残る
- バフ付与/解除ログが欠落しない
- AFTER_DAMAGE_APPLY タイミングが双方に適用される

## 実機確認
- clash で引き分け/勝利/敗北それぞれの表示が正しいこと
- ログ詳細ポップアップの skill 情報・power snapshot が破綻しないこと
- 連続対戦でログ重複が増殖しないこと
