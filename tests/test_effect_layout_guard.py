"""効果のコードの置き場所を守る検査（REPO-EFFECT-LAYOUT 段階6、決まりは B01「効果のコードの置き場所」）。

落ちたら検査を緩めず、コードの置き場所を直す。
"""
import json
import re
from pathlib import Path

from manager.buffs.handlers.registry import buff_registry
from manager.buffs.value_driven import VALUE_DRIVEN_BUFF_IDS

ROOT = Path(__file__).resolve().parents[1]

# DB の effect が空で、動きをコードが持つバフ。新しく足すときは置き場所を書く。
CODE_OWNED_BUFFS = {
    "Bu-05": "再回避の説明用。動きは戦闘の側が持つ（manager/battle/reaction_slots.py、resolve_steps.py の keep_evading）",
    **{buff_id: "出身国の名札（manager/battle/origin_effects.py の ORIGIN_BONUS_BUFFS と出身国の関数）"
       for buff_id in ("Bu-10", *(f"Bu-{n}" for n in range(13, 28)))},
    "Bu-28": "色彩（manager/battle/origin_effects.py の COLORATION_*）",
    "Bu-30": "蓄力（manager/buffs/stack_resources.py）",
    "Bu-31": "凝魔（manager/buffs/stack_resources.py）",
    "Bu-48": "凝魔-血漿の表示用（manager/battle/effect_presentation.py）",
    "Bu-49": "蓄力-誘爆の表示用（manager/battle/effect_presentation.py）",
    "Bu-50": "荊棘重絡（manager/buffs/apply.py の付与の分岐）",
}


def _registered_buff_ids():
    if not buff_registry.list_registered():
        buff_registry.auto_discover()
    return set(buff_registry.list_registered())


def test_plugins_folder_is_not_recreated():
    assert not (ROOT / "plugins").exists()


def test_no_effect_files_at_the_top_of_manager():
    names = [path.name for path in (ROOT / "manager").glob("*.py")]
    assert [name for name in names if re.search(r"buff|effect|bleed", name)] == []


def test_every_buff_has_a_known_source():
    buffs = json.loads((ROOT / "data/cache/buff_catalog_cache.json").read_text(encoding="utf-8"))
    owned = _registered_buff_ids() | VALUE_DRIVEN_BUFF_IDS | set(CODE_OWNED_BUFFS)

    unknown = sorted(buff_id for buff_id, row in buffs.items() if not row.get("deprecated") and not row.get("effect") and buff_id not in owned)

    assert unknown == []


def test_a_buff_is_defined_in_one_place_only():
    assert _registered_buff_ids() & VALUE_DRIVEN_BUFF_IDS == set()
    assert _registered_buff_ids() & set(CODE_OWNED_BUFFS) == set()
    assert VALUE_DRIVEN_BUFF_IDS & set(CODE_OWNED_BUFFS) == set()


def test_no_catch_all_utils_module():
    assert not (ROOT / "manager" / "utils.py").exists()


def test_no_sys_modules_lazy_imports():
    pattern = re.compile(r"sys\.modules\.get\(")
    hits = [str(path.relative_to(ROOT)) for path in (ROOT / "manager").rglob("*.py")
            if pattern.search(path.read_text(encoding="utf-8"))]

    assert hits == []
