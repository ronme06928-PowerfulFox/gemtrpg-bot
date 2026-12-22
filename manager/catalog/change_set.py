"""変更をまとめたファイルの検査・一括公開・一括の取り消し（F01「変更をまとめて取り込む」）。"""
from copy import deepcopy
from datetime import datetime

from extensions import db, socketio
from models import CatalogChangeSet, CatalogDraft, CatalogEntry, CatalogHistory
from . import repository
from .kinds import KINDS, LOAD_ORDER, CatalogValidationError, get_kind, inspect_payload, validate_entry_id
from .references import _display_name

FORMAT = "gemtrpg-catalog-changes-v1"
_MISSING = object()


def _is_change(value):
    return isinstance(value, dict) and value.keys() == {"before", "after"}


def _parse(package):
    """ファイルの形だけを確かめる。公開版との食い違いは項目ごとの問題として返す。"""
    def refuse(field, message):
        raise CatalogValidationError({field: message})

    if not isinstance(package, dict) or package.get("format") != FORMAT:
        refuse("format", "マスターデータの変更ファイルではありません")
    title, note, rows = package.get("title"), package.get("note", ""), package.get("entries")
    if not isinstance(title, str) or not title.strip() or len(title) > 120:
        refuse("title", "題は1〜120字で書いてください")
    if not isinstance(note, str):
        refuse("note", "説明は文字列で書いてください")
    if not isinstance(rows, list) or not rows:
        refuse("entries", "変更する項目がありません")
    seen = set()
    for index, row in enumerate(rows):
        field = f"entries[{index}]"
        if not isinstance(row, dict) or not isinstance(row.get("kind"), str) or row["kind"] not in KINDS:
            refuse(field, "種類が不正です")
        validate_entry_id(row["kind"], row.get("entry_id"))
        key = (row["kind"], row["entry_id"])
        if key in seen:
            refuse(field, f"{key[1]} が重複しています")
        seen.add(key)
        body = row.keys() - {"kind", "entry_id", "reason"}
        if not isinstance(row.get("reason", ""), str):
            refuse(field, "変更の理由は文字列で書いてください")
        if body == {"payload"}:
            if not isinstance(row["payload"], dict):
                refuse(field, "新しい項目の中身はオブジェクトで書いてください")
        elif body and body <= {"fields", "deprecated"}:
            fields = row.get("fields", {})
            if not isinstance(fields, dict) or not all(_is_change(value) for value in fields.values()):
                refuse(field, "直す項目は before と after の組で書いてください")
            mark = row.get("deprecated")
            if "deprecated" in row and not (_is_change(mark) and all(type(value) is bool for value in mark.values())):
                refuse(field, "廃止の印は before と after の真偽値で書いてください")
        else:
            refuse(field, "payload（新規）か、fields・deprecated（変更）のどちらかを書いてください")
    return title.strip(), note.strip(), rows


def _locked(keys):
    query = CatalogEntry.query.filter(CatalogEntry.kind.in_({kind for kind, _ in keys}),
                                      CatalogEntry.entry_id.in_({entry_id for _, entry_id in keys}))
    rows = query.order_by(CatalogEntry.kind, CatalogEntry.entry_id).with_for_update()
    return {(row.kind, row.entry_id): row for row in rows if (row.kind, row.entry_id) in keys}


def _write(entry, payload, deprecated, actor_id):
    entry.payload, entry.deprecated = payload, deprecated
    entry.revision = (entry.revision or 0) + 1
    entry.updated_by, entry.updated_at = actor_id, datetime.utcnow()


def _inspect(entry):
    problems = inspect_payload(entry.kind, entry.payload, entry_id=entry.entry_id, stage="approve")
    errors = {row["field"]: row["message"] for row in problems if row["level"] == "error"}
    return errors, [row for row in problems if row["level"] == "warning"]


def _apply_changes(row, before, errors):
    """変更前の値が合う項目だけを直した中身と、廃止の印を返す。"""
    after, deprecated = deepcopy(before["payload"]), before["deprecated"]
    changes = dict(row.get("fields", {}))
    if "deprecated" in row:
        changes["deprecated"] = row["deprecated"]
    for field, change in changes.items():
        current = deprecated if field == "deprecated" else before["payload"].get(field, _MISSING)
        if current == change["after"]:
            errors[field] = "すでに反映されています"
        elif current != change["before"]:
            errors[field] = "変更前の値が違います。ファイルを作った後に直されています"
        elif field == "deprecated":
            deprecated = change["after"]
        elif field == "name" and row["kind"] == "buff":
            # 書き込んだ後の検査では、元の内部名と比べられない。
            errors[field] = "公開済みの内部名は変更できません"
        else:
            after[field] = deepcopy(change["after"])
    if not changes:
        errors["fields"] = "変更がありません"
    return after, deprecated


def _stage(rows, actor_id=None):
    """全件をセッションへ当ててから検査する。確定と取り消しは呼び出し側が行う。"""
    keys = {(row["kind"], row["entry_id"]) for row in rows}
    current = _locked(keys)
    drafts = {(row.kind, row.target_id) for row in CatalogDraft.query.all()}
    used = {tuple(row) for row in db.session.query(CatalogHistory.kind, CatalogHistory.entry_id).distinct()}
    report, staged = [], []
    for row in rows:
        kind, entry_id = key = row["kind"], row["entry_id"]
        defaults, entry, errors = get_kind(kind)["defaults"], current.get(key), {}
        new = "payload" in row
        before = None
        if new:
            after, deprecated = {**deepcopy(defaults), **deepcopy(row["payload"])}, False
            if entry is not None or key in used:
                errors["entry_id"] = "このIDはすでに使われています"
        elif entry is None:
            after, deprecated, errors["entry_id"] = {}, False, "公開データがありません"
        else:
            before = {"payload": {**deepcopy(defaults), **deepcopy(entry.payload)}, "deprecated": entry.deprecated}
            after, deprecated = _apply_changes(row, before, errors)
        if key in drafts:
            errors["entry_id"] = "下書きがあります。公開するか取り下げてから取り込んでください"
        item = {"kind": kind, "entry_id": entry_id, "operation": "new" if new else "update",
                "name": _display_name(after, entry_id), "reason": row.get("reason", ""),
                "revision": entry.revision if entry is not None else None,
                "before": before and before["payload"], "after": after,
                "deprecated": [bool(before and before["deprecated"]), deprecated],
                "errors": errors, "warnings": []}
        report.append(item)
        if errors:
            continue
        if new:
            entry = CatalogEntry(kind=kind, entry_id=entry_id)
            db.session.add(entry)
        _write(entry, after, deprecated, actor_id)
        staged.append((item, entry))
    db.session.flush()
    for item, entry in staged:
        item["errors"], item["warnings"] = _inspect(entry)
    return report, staged


def _refresh(kinds):
    """読み直しは全員の画面で起きるので、変わった種類ごとに1回だけ知らせる。"""
    reload = set(kinds) | ({"skill"} if {"glossary", "buff"} & set(kinds) else set())
    for kind in LOAD_ORDER:
        if kind in reload:
            repository.load_kind_into_memory(kind)
    for kind in sorted(kinds):
        socketio.emit("catalog_updated", {"kind": kind})


def preview(package):
    title, note, rows = _parse(package)
    try:
        report, _ = _stage(rows)
    finally:
        db.session.rollback()
    return {"title": title, "note": note, "entries": report}


@repository._transaction
def confirm(package, actor_id):
    title, note, rows = _parse(package)
    report, staged = _stage(rows, actor_id)
    errors = {item["entry_id"]: " / ".join(item["errors"].values()) for item in report if item["errors"]}
    if errors:
        raise CatalogValidationError(errors)
    for _, entry in staged:
        repository.record_history(entry, "publish", actor_id)
    change_set = CatalogChangeSet(title=title, note=note, created_by=actor_id, entries=[
        {"kind": entry.kind, "entry_id": entry.entry_id, "name": item["name"],
         "before": item["revision"], "after": entry.revision} for item, entry in staged])
    db.session.add(change_set)
    db.session.commit()
    _refresh({entry["kind"] for entry in change_set.entries})
    return change_set


@repository._transaction
def undo(change_set_id, actor_id):
    change_set = CatalogChangeSet.query.filter_by(id=change_set_id).with_for_update().one()
    if change_set.undone_at is not None:
        raise repository.CatalogConflictError("すでに取り消しています")
    current = _locked({(row["kind"], row["entry_id"]) for row in change_set.entries})
    edited = [row["entry_id"] for row in change_set.entries
              if getattr(current.get((row["kind"], row["entry_id"])), "revision", None) != row["after"]]
    if edited:
        raise repository.CatalogConflictError(f"取り込みの後に直された項目があるため、まとめて戻せません: {'、'.join(edited)}")
    restored = []
    for row in change_set.entries:
        entry = current[row["kind"], row["entry_id"]]
        if row["before"] is None:
            _write(entry, entry.payload, True, actor_id)
            action = "deprecate"
        else:
            old = CatalogHistory.query.filter_by(kind=entry.kind, entry_id=entry.entry_id, revision=row["before"]).one()
            _write(entry, deepcopy(old.payload), old.deprecated, actor_id)
            action = "restore"
            restored.append(entry)
        repository.record_history(entry, action, actor_id)
    change_set.undone_by, change_set.undone_at = actor_id, datetime.utcnow()
    db.session.flush()
    errors = {entry.entry_id: " / ".join(found) for entry in restored if (found := _inspect(entry)[0].values())}
    if errors:
        raise CatalogValidationError(errors)
    db.session.commit()
    _refresh({row["kind"] for row in change_set.entries})
    return change_set
