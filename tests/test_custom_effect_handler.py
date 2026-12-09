"""CUSTOM_EFFECT はほかの効果の種類と同じハンドラで処理する（REPO-EFFECT-LAYOUT 段階4）。"""
import importlib.util

from manager.battle.effect_handlers import EFFECT_HANDLERS
from manager.battle.effect_handlers import custom
from manager.game_logic import process_skill_effects


def test_custom_effect_is_a_registered_handler():
    assert EFFECT_HANDLERS["CUSTOM_EFFECT"] is custom.handle_custom_effect


def test_plugins_package_is_gone():
    assert importlib.util.find_spec("plugins") is None


def test_custom_changes_are_mapped_back_to_the_real_characters(monkeypatch, sample_actor, sample_target):
    def fake(effect, actor, target, context=None):
        assert actor is not sample_actor and target is not sample_target
        return [(target, "APPLY_STATE", "出血", 2), (actor, "APPLY_STATE", "破裂", 1)], ["log"]

    monkeypatch.setattr(custom, "run_custom_effect", fake)

    _, logs, changes = process_skill_effects(
        [{"timing": "HIT", "type": "CUSTOM_EFFECT", "target": "target", "value": "出血氾濫"}],
        "HIT", sample_actor, sample_target,
    )

    assert (sample_target, "APPLY_STATE", "出血", 2) in changes
    assert (sample_actor, "APPLY_STATE", "破裂", 1) in changes
    assert "log" in logs
