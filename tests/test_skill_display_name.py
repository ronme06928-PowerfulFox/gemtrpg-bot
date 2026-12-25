import json
import subprocess
from pathlib import Path

from manager.battle import exchange_log, runtime_actions, skill_names


MASTER = {"E-23": {"デフォルト名称": "根で圧し潰す"}}


def test_log_name_falls_back_to_master_name():
    for actor in ({"commands": "1d6 【Ps-00 基本の一太刀】"}, None):
        assert runtime_actions.format_skill_name_for_log("E-23", MASTER["E-23"], actor) == "E-23: 根で圧し潰す"


def test_custom_name_accepts_space_and_colon_separators():
    commands = "1d6 【Ps-00 基本の一太刀】\n2+1d8 【E-23：何がなんでも】 【E-24: 薙ぎ払い】"
    assert skill_names.skill_name_from_commands({"commands": commands}, "E-23") == "何がなんでも"
    assert skill_names.skill_name_from_commands({"commands": commands}, "E-24") == "薙ぎ払い"
    assert skill_names.skill_name_from_commands({"commands": commands}, "E-2") == ""
    assert runtime_actions.format_skill_name_for_log("E-23", MASTER["E-23"], {"commands": commands}) == "E-23: 何がなんでも"


def test_log_uses_actor_command_name(monkeypatch):
    monkeypatch.setattr(exchange_log, "all_skill_data", MASTER)
    state = {"characters": [{"id": "foe", "name": "マンティス", "commands": "2+1d8+1d3 【E-23 何がなんでも】"},
                            {"id": "hero", "name": "ツイン", "commands": "1d6 【E-23 別の名前】"}]}
    step = {"kind": "clash", "outcome": "draw", "attacker_actor_id": "foe", "defender_actor_id": "hero",
            "defender_skill_id": "E-23", "outcome_payload": {"skill_id": "E-23"}}
    detail = exchange_log.step_log(step, state)[1]
    assert (detail["attacker"]["skill_name"], detail["defender"]["skill_name"]) == ("何がなんでも", "別の名前")
    state["characters"][0]["commands"] = ""
    assert exchange_log.step_log(step, state)[1]["attacker"]["skill_name"] == "根で圧し潰す"


def test_client_custom_name_helper():
    script = r"""
import { skillNameFromCommands } from './static/js/battle/utils/SkillUtils.js';
const commands = '1d6 【Ps-00 基本の一太刀】\n2+1d8 【E-23：何がなんでも】 [E-24 薙ぎ払い]';
process.stdout.write(JSON.stringify(['Ps-00', 'E-23', 'E-24', 'E-2'].map(id => skillNameFromCommands({ commands }, id))));
"""
    result = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True,
                            encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == ["基本の一太刀", "何がなんでも", "薙ぎ払い", ""]


def test_hand_uses_actor_command_name_and_falls_back_to_master():
    script = f"""
globalThis.window = {{ allSkillData: {json.dumps(MASTER, ensure_ascii=False)} }};
const {{ candidates, skillName }} = await import('./static/js/battle/core/declare_rules.js');
const actor = {{ commands: '2+1d10 【E-23 何がなんでも】' }};
process.stdout.write(JSON.stringify([
  skillName(actor, 'E-23'), skillName({{ commands: '' }}, 'E-23'), candidates(actor).map(row => row.name),
]));
"""
    result = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True,
                            encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    assert json.loads(result.stdout) == ["何がなんでも", "根で圧し潰す", ["何がなんでも"]]
