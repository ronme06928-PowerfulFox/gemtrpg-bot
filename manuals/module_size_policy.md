# Module Size Policy

## Goal
- Keep each Python module at or below `1500` lines.
- Add new functionality by creating focused modules instead of extending large legacy files.

## Rules
1. New Python files must be `<= 1500` lines.
2. Existing large legacy files must not grow.
3. When adding a feature, prefer extracting or adding a dedicated module and wiring imports.

## Enforcement
- `tests/test_python_module_size_guard.py` enforces:
  - `<= 1500` lines for normal modules
  - fixed ceilings for current legacy modules until they are split further

## Current Legacy Ceilings
- None.

## Recent Split Modules
- `events/battle/common_routes.py` was split under `events/battle/`.
- `manager/game_logic.py` was split under `manager/battle/`. `manager/utils.py` was split into `manager/labels.py`, `manager/status.py`, `manager/buffs/`, `manager/passives/effects.py` and `manager/battle/origin_effects.py`, then removed (2026-12-10).
- New code should be added to the focused split modules unless there is a clear compatibility reason to keep a thin wrapper in the legacy entry module.
