"""マスターデータの変更ファイルを作り、写しのDBで検査・反映する（F01「変更をまとめて取り込む」）。

  python scripts/catalog_changes.py make edits.json -o changes.json
  python scripts/catalog_changes.py check changes.json --db _local/agent_db/copy.db
  python scripts/catalog_changes.py apply changes.json --db _local/agent_db/copy.db
本番への公開は、アプリ管理者が管理画面の「変更を取り込む」で行う。
"""
import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def make(edits, catalogs):
    """変更後の値だけの指定に、手元のキャッシュから変更前の値を補う。catalogs は種類ごとの公開データ。"""
    from manager.catalog.change_set import FORMAT
    from manager.catalog.kinds import KINDS
    from manager.catalog.repository import _cache_payload
    from manager.catalog.skills import standard_palette

    if unknown := edits.keys() - {"title", "note"} - KINDS.keys():
        raise ValueError(f"未対応の項目です: {'、'.join(sorted(unknown))}")
    entries = []
    for kind in KINDS:
        for entry_id, edit in edits.get(kind, {}).items():
            row = {"kind": kind, "entry_id": entry_id, "reason": edit.get("reason", "")}
            if "payload" in edit:
                entries.append({**row, "payload": edit["payload"]})
                continue
            record = catalogs.get(kind, {}).get(entry_id)
            if record is None:
                raise ValueError(f"{entry_id} が手元の公開データにありません。新しい項目は payload で書いてください")
            before = _cache_payload(kind, record)
            after = {**before, **edit.get("fields", {})}
            palette = "チャットパレット"
            if kind == "skill" and palette not in edit.get("fields", {}) \
                    and before[palette] == standard_palette(before, entry_id):
                after[palette] = standard_palette(after, entry_id)
            fields = {key: {"before": before.get(key), "after": value}
                      for key, value in after.items() if key not in before or before[key] != value}
            if fields:
                row["fields"] = fields
            if "deprecated" in edit:
                row["deprecated"] = {"before": record.get("deprecated") is True, "after": edit["deprecated"]}
            if not {"fields", "deprecated"} & row.keys():
                raise ValueError(f"{entry_id} に変更がありません")
            entries.append(row)
    return {"format": FORMAT, "title": edits.get("title", ""), "note": edits.get("note", ""), "entries": entries}


def _print_report(report):
    for row in report["entries"]:
        label = "新規" if row["operation"] == "new" else "変更"
        print(f"{'NG' if row['errors'] else 'OK'} {label} {row['kind']} {row['entry_id']} {row['name']}")
        for field, message in row["errors"].items():
            print(f"   問題 {field}: {message}")
        for problem in row["warnings"]:
            print(f"   注意 {problem['field']}: {problem['message']}")
    failed = sum(bool(row["errors"]) for row in report["entries"])
    print(f"{len(report['entries'])}件中、問題 {failed}件")
    return failed


def _with_database(path, task):
    os.environ["GEMTRPG_DISABLE_DEFAULT_APP"] = "1"
    from app import create_app, run_startup_tasks
    if not Path(path).is_file():
        raise SystemExit(f"写しのDBがありません: {path}")
    uri = "sqlite:///" + str(Path(path).resolve()).replace(os.sep, "/")
    application = create_app(config={"SQLALCHEMY_DATABASE_URI": uri}, run_startup=False, register_sockets=False)
    run_startup_tasks(application)
    with application.app_context():
        return task()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    command = commands.add_parser("make", help="変更後の値だけの指定から、変更ファイルを作る")
    command.add_argument("source")
    command.add_argument("-o", "--output", required=True)
    for name, text in (("check", "写しのDBで検査する。DBは変えない"), ("apply", "写しのDBへ反映する")):
        command = commands.add_parser(name, help=text)
        command.add_argument("source")
        command.add_argument("--db", required=True)
    args = parser.parse_args(argv)
    data = json.loads(Path(args.source).read_text(encoding="utf-8"))
    if args.command == "make":
        from manager.cache_paths import load_json_cache
        from manager.catalog.kinds import KINDS
        try:
            package = make(data, {kind: load_json_cache(row["cache_file"]) or {} for kind, row in KINDS.items()})
        except ValueError as exc:
            raise SystemExit(str(exc)) from exc
        Path(args.output).write_text(json.dumps(package, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
        print(f"{args.output} に {len(package['entries'])}件を書きました")
        return 0

    def task():
        from manager.catalog.change_set import confirm, preview
        if _print_report(preview(data)):
            return 1
        if args.command == "apply":
            confirm(data, None)
            print("写しのDBへ反映しました")
        return 0

    return _with_database(args.db, task)


if __name__ == "__main__":
    raise SystemExit(main())
