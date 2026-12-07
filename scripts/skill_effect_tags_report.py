"""全スキルの自動タグと、計画70 §2.3 の棚卸しとの差を表示する。"""

import argparse
from collections import Counter
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from manager.cache_paths import BUFF_CATALOG_CACHE_FILE, GLOSSARY_CACHE_FILE, SKILLS_CACHE_FILE, load_json_cache
from manager.catalog.skill_effect_tags import derive_skill_effect_tags
from manager.catalog.skills import from_cache

FIXTURE = ROOT / "tests" / "fixtures" / "skill_effect_tags.json"
PLAN_COUNTS = {
    "亀裂付与": 17, "亀裂参照": 14, "亀裂崩壊": 4,
    "出血付与": 22, "出血参照": 11, "出血氾濫": 4,
    "破裂付与": 18, "破裂参照": 15, "破裂爆発": 7,
    "戦慄付与": 3, "戦慄参照": 2, "戦慄殺到": 1,
    "荊棘付与": 1, "荊棘飛散": 1,
    "凝魔付与": 5, "凝魔参照": 1, "凝魔消費": 5, "血漿転化": 1,
    "蓄力付与": 6, "蓄力参照": 4, "蓄力消費": 3, "爆破誘導": 1,
    "減速付与": 5, "加速付与": 2,
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-fixture", action="store_true", help="確認用の写しを更新する")
    args = parser.parse_args()
    glossary = load_json_cache(GLOSSARY_CACHE_FILE)
    buffs = load_json_cache(BUFF_CATALOG_CACHE_FILE)
    rows = {
        skill_id: derive_skill_effect_tags(from_cache(row)["特記処理"], glossary=glossary, buffs=buffs)
        for skill_id, row in sorted(load_json_cache(SKILLS_CACHE_FILE).items())
    }
    print(f"スキル別（全{len(rows)}件）")
    for skill_id, tags in rows.items():
        print(f"{skill_id}\t{'、'.join(tags) or 'なし'}")

    counts = Counter(tag for tags in rows.values() for tag in tags)
    print("\nタグ\t件数\t計画70 §2.3\t差")
    for tag in sorted(counts.keys() | PLAN_COUNTS.keys()):
        planned = PLAN_COUNTS.get(tag)
        delta = f"{counts[tag] - planned:+d}" if planned is not None else "—"
        baseline = planned if planned is not None else "—"
        print(f"{tag}\t{counts[tag]}\t{baseline}\t{delta}")

    if args.write_fixture:
        with FIXTURE.open("w", encoding="utf-8", newline="\n") as output:
            json.dump(rows, output, ensure_ascii=False, indent=2)
            output.write("\n")
        print(f"確認用の写しを更新しました（{FIXTURE.relative_to(ROOT)}）")


if __name__ == "__main__":
    main()
