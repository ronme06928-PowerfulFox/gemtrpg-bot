"""変更をまとめたファイルの検査・一括公開・一括の取り消し（F01「変更をまとめて取り込む」）。"""
import copy
import json
import os
os.environ["GEMTRPG_SKIP_IMPORT_STARTUP"] = "1"

import pytest
import extensions
from app import create_app
from extensions import db
from manager.catalog import repository as repo
from manager.catalog.change_set import FORMAT
from manager.catalog.kinds import KINDS, get_kind
from models import CatalogChangeSet, CatalogDraft, CatalogEntry, CatalogHistory, User
from scripts import catalog_changes
from tests.test_catalog_skill import catalog  # noqa: F401

SKILL = {"デフォルト名称": "乱斬", "分類": "物理", "距離": "近接", "属性": "斬撃",
         "基礎威力": "6", "ダイス威力": "+1d5", "チャットパレット": "6+1d5 【Ps-60 乱斬】"}


def put(kind, entry_id, payload, **fields):
    entry = CatalogEntry(kind=kind, entry_id=entry_id, revision=1,
                         payload={**get_kind(kind)["defaults"], **payload}, **fields)
    db.session.add(entry)
    repo.record_history(entry, "import")
    return entry


@pytest.fixture
def app():
    app = create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": "sqlite://",
                      "SQLALCHEMY_ENGINE_OPTIONS": {}}, run_startup=False, register_sockets=False)
    memories = [getattr(extensions, row["memory_name"]) for row in KINDS.values()]
    saved = [copy.deepcopy(memory) for memory in memories]
    with app.app_context():
        db.create_all()
        db.session.add_all([User(id="admin", name="admin", is_app_admin=True),
                            User(id="author", name="author", is_catalog_author=True)])
        put("buff", "Bu-60", {"name": "古いバフ", "description": "前の説明", "flavor": "残す"})
        put("buff", "Bu-61", {"name": "別のバフ"})
        put("skill", "Ps-60", SKILL)
        db.session.commit()
        yield app
        db.session.remove()
        db.drop_all()
    for memory, before in zip(memories, saved):
        memory.clear()
        memory.update(before)


def client(app, actor="admin"):
    result = app.test_client()
    if actor:
        with result.session_transaction() as session:
            session.update(user_id=actor, username=actor, auth_version=1)
    return result


def change(kind, entry_id, **fields):
    return {"kind": kind, "entry_id": entry_id,
            "fields": {key: {"before": before, "after": after} for key, (before, after) in fields.items()}}


NEW_BUFF = {"kind": "buff", "entry_id": "Bu-70", "payload": {"name": "新しいバフ"}}


def package(*entries, **extra):
    return {"package": {"format": FORMAT, "title": "第1陣", "note": "", "entries": list(entries), **extra}}


def post(app, path, body=None, actor="admin"):
    return client(app, actor).post(f"/api/catalog/changes{path}", json=body or {})


def row(kind, entry_id):
    db.session.expire_all()
    return CatalogEntry.query.filter_by(kind=kind, entry_id=entry_id).first()


def errors_of(app, *entries):
    response = post(app, "/preview", package(*entries))
    assert response.status_code == 200, response.json
    return [entry["errors"] for entry in response.json["entries"]]


@pytest.mark.parametrize("actor,status", [(None, 401), ("author", 403)])
def test_only_app_admin_can_use(app, actor, status):
    for path in ("/preview", "/confirm", "/1/undo"):
        assert post(app, path, package(NEW_BUFF), actor).status_code == status
    assert client(app, actor).get("/api/catalog/changes").status_code == status


def test_preview_shows_before_and_after_without_writing(app):
    rule = {"schema": "skill_json_rule_v2", "effects": [{"type": "APPLY_BUFF", "timing": "HIT", "target": "target", "buff_id": "Bu-70"}]}
    skill = {**change("skill", "Ps-60", 基礎威力=("6", "1"), 特記処理=({}, rule)), "reason": "連撃にする"}
    response = post(app, "/preview", package(skill, NEW_BUFF, note="説明"))
    assert response.status_code == 200
    assert response.json["title"] == "第1陣" and response.json["note"] == "説明"
    first, second = response.json["entries"]
    # 新しいバフは同じファイルにあるので、参照先が無いとは言わない。
    assert first["errors"] == {} and second["errors"] == {}
    assert (first["operation"], first["name"], first["reason"]) == ("update", "乱斬", "連撃にする")
    assert first["before"]["基礎威力"] == "6" and first["after"]["基礎威力"] == "1"
    assert first["after"]["ダイス威力"] == "+1d5"
    assert any(problem["field"] == "チャットパレット" for problem in first["warnings"])
    assert second["operation"] == "new" and second["before"] is None and second["after"]["default_duration"] == 1
    assert row("buff", "Bu-70") is None
    assert row("skill", "Ps-60").payload["基礎威力"] == "6" and row("skill", "Ps-60").revision == 1


def test_confirm_publishes_everything_once_and_keeps_other_fields(app, monkeypatch):
    sent = []
    monkeypatch.setattr("manager.catalog.change_set.socketio.emit", lambda *args: sent.append(args))
    body = package(change("buff", "Bu-60", description=("前の説明", "後の説明")),
                   {**change("buff", "Bu-61"), "deprecated": {"before": False, "after": True}},
                   change("skill", "Ps-60", 基礎威力=("6", "1")), NEW_BUFF)
    response = post(app, "/confirm", body)
    assert response.status_code == 200, response.json
    current = row("buff", "Bu-60")
    assert current.payload["description"] == "後の説明" and current.payload["flavor"] == "残す"
    assert current.revision == 2 and current.updated_by == "admin"
    assert row("buff", "Bu-61").deprecated is True
    assert row("buff", "Bu-70").revision == 1
    assert extensions.all_skill_data["Ps-60"]["基礎威力"] == "1"
    assert extensions.all_buff_data["Bu-70"]["name"] == "新しいバフ"
    assert {args[1]["kind"] for args in sent} == {"buff", "skill"} and len(sent) == 2
    history = CatalogHistory.query.filter_by(entry_id="Bu-60", revision=2).one()
    assert history.action == "publish" and history.actor_user_id == "admin"
    listed = client(app).get("/api/catalog/changes").json["changes"]
    assert [entry["title"] for entry in listed] == ["第1陣"]
    assert listed[0]["created_by_name"] == "admin" and listed[0]["undone_at"] is None
    assert [entry["entry_id"] for entry in listed[0]["entries"]] == ["Bu-60", "Bu-61", "Ps-60", "Bu-70"]


def test_one_problem_publishes_nothing(app):
    body = package(change("buff", "Bu-60", description=("前の説明", "後の説明")),
                   change("skill", "Ps-60", 分類=("物理", "未知")))
    response = post(app, "/confirm", body)
    assert response.status_code == 422 and "Ps-60" in response.json["errors"]
    assert row("buff", "Bu-60").revision == 1
    assert CatalogChangeSet.query.count() == 0 and CatalogHistory.query.count() == 3


def test_stale_before_value_stops_but_other_field_edits_do_not(app):
    entry = row("buff", "Bu-60")
    entry.payload = {**entry.payload, "description": "本番で直した"}
    db.session.commit()
    [errors] = errors_of(app, change("buff", "Bu-60", description=("前の説明", "後の説明")))
    assert "変更前の値が違います" in errors["description"]
    assert errors_of(app, change("buff", "Bu-60", flavor=("残す", "変える"))) == [{}]
    assert errors_of(app, change("buff", "Bu-60", description=("x", "本番で直した"))) == [
        {"description": "すでに反映されています"}]


def test_rejects_drafts_renames_missing_and_used_ids(app):
    repo.create_draft("buff", "author", target_id="Bu-60")
    errors = errors_of(app, change("buff", "Bu-60", description=("前の説明", "後")),
                       change("buff", "Bu-61", name=("別のバフ", "改名")),
                       change("buff", "Bu-99", description=("", "x")),
                       {**NEW_BUFF, "payload": {"name": "別のバフ"}})
    assert "下書き" in errors[0]["entry_id"]
    assert errors[1]["name"] == "公開済みの内部名は変更できません"
    assert "公開データがありません" in errors[2]["entry_id"]
    assert "重複" in errors[3]["name"]
    assert "使われています" in errors_of(app, {**NEW_BUFF, "entry_id": "Bu-61"})[0]["entry_id"]


@pytest.mark.parametrize("entries", [
    [], [{"kind": "unknown", "entry_id": "x", "payload": {}}], [NEW_BUFF, NEW_BUFF],
    [{"kind": "buff", "entry_id": "Bu-60"}], [{**NEW_BUFF, "fields": {"name": {"before": "", "after": "x"}}}],
    [{**NEW_BUFF, "entry_id": "bad"}], [{**NEW_BUFF, "typo": 1}],
    [{"kind": "buff", "entry_id": "Bu-60", "fields": {"description": "値だけ"}}],
    [{"kind": "buff", "entry_id": "Bu-60", "deprecated": {"before": 0, "after": 1}}],
])
def test_malformed_files_are_refused(app, entries):
    assert post(app, "/preview", package(*entries)).status_code == 422


def test_wrong_format_or_title_is_refused(app):
    assert post(app, "/preview", {"package": {"format": "gemtrpg-units-v1", "entries": []}}).status_code == 422
    assert post(app, "/preview", package(NEW_BUFF, title=" ")).status_code == 422
    assert post(app, "/preview").status_code == 422


def test_undo_restores_the_whole_set(app):
    body = package(change("buff", "Bu-60", description=("前の説明", "後の説明")), NEW_BUFF,
                   {"kind": "buff", "entry_id": "Bu-61", "deprecated": {"before": False, "after": True}})
    change_id = post(app, "/confirm", body).json["id"]
    response = post(app, f"/{change_id}/undo")
    assert response.status_code == 200 and response.json["undone_by_name"] == "admin"
    restored = row("buff", "Bu-60")
    assert restored.payload["description"] == "前の説明" and restored.revision == 3
    assert row("buff", "Bu-61").deprecated is False
    assert row("buff", "Bu-70").deprecated is True
    assert extensions.all_buff_data["Bu-60"]["description"] == "前の説明"
    assert CatalogHistory.query.filter_by(entry_id="Bu-60", revision=3).one().action == "restore"
    assert CatalogHistory.query.filter_by(entry_id="Bu-70", revision=2).one().action == "deprecate"
    assert post(app, f"/{change_id}/undo").status_code == 409
    assert post(app, "/999/undo").status_code == 404


def test_undo_stops_when_anything_was_edited_later(app):
    body = package(change("buff", "Bu-60", description=("前の説明", "後の説明")),
                   change("buff", "Bu-61", description=("", "後")))
    change_id = post(app, "/confirm", body).json["id"]
    repo.set_deprecated("buff", "Bu-61", True, "admin")
    response = post(app, f"/{change_id}/undo")
    assert response.status_code == 409 and "Bu-61" in response.json["error"]
    assert row("buff", "Bu-60").revision == 2
    assert client(app).get("/api/catalog/changes").json["changes"][0]["undone_at"] is None


def test_make_fills_before_values_and_the_standard_palette(app):
    edits = {"title": "第1陣", "skill": {"Ps-60": {"reason": "連撃", "fields": {"基礎威力": "1"}}},
             "buff": {"Bu-70": {"payload": {"name": "新しいバフ"}}, "Bu-61": {"deprecated": True}}}
    catalogs = {"skill": {"Ps-60": {**SKILL, "tags": ["攻撃"]}}, "buff": {"Bu-61": {"name": "別のバフ"}}}
    made = catalog_changes.make(edits, catalogs)
    by_id = {entry["entry_id"]: entry for entry in made["entries"]}
    assert by_id["Ps-60"]["fields"]["基礎威力"] == {"before": "6", "after": "1"}
    assert by_id["Ps-60"]["fields"]["チャットパレット"]["after"] == "1+1d5 【Ps-60 乱斬】"
    assert by_id["Bu-61"]["deprecated"] == {"before": False, "after": True}
    preview = post(app, "/preview", {"package": json.loads(json.dumps(made))}).json
    assert all(not entry["errors"] for entry in preview["entries"])
    assert preview["entries"][0]["warnings"] == []
    # 定型でないチャットパレットは、書いた人の意図があるので触らない。
    catalogs["skill"]["Ps-60"]["チャットパレット"] = "手書き"
    fields = catalog_changes.make(edits, catalogs)["entries"][0]["fields"]
    assert set(fields) == {"基礎威力"}
    with pytest.raises(ValueError, match="Ps-99"):
        catalog_changes.make({"title": "x", "skill": {"Ps-99": {"fields": {"基礎威力": "1"}}}}, catalogs)


def test_plan74_changes_are_in_the_cache_and_pass_every_check(catalog):
    """計画74の変更ファイルは、ブランチのキャッシュと同じ中身。キャッシュの全件が承認の検査を通る。"""
    from manager.cache_paths import load_json_cache
    from manager.catalog.kinds import inspect_payload
    catalogs = {kind: load_json_cache(KINDS[kind]["cache_file"]) for kind in ("skill", "buff", "glossary")}
    glossary = catalogs["glossary"]
    for term in glossary.values():
        assert all(word not in str(term) for word in ("衝突", "連撃", "ダイスを失"))
    by_name = {term["display_name"]: term for term in glossary.values()}
    assert "待機" not in by_name
    assert "マッチ威力補正" in by_name["マッチ威力"]["long"]
    for category, stat in (("防御", "生命力"), ("回避", "敏捷")):
        correction = by_name[category + "補正"]
        assert stat + "/4" in correction["long"]
        assert correction["term_id"] in by_name[category]["links"]
    assert all(set(term["links"]) <= glossary.keys() for term in glossary.values())
    latest = {}
    for name in ("plan74", "plan74_glossary"):  # 公開する順
        package = json.loads((catalog_changes.ROOT / f"data/changes/{name}.json").read_text(encoding="utf-8"))
        for entry in package["entries"]:
            assert (entry["kind"], entry["entry_id"]) not in latest  # 2つのファイルで直すと、先の束を取り消せない
            fields = latest.setdefault((entry["kind"], entry["entry_id"]), {})
            fields.update(entry.get("payload", {}))
            for key, row in entry.get("fields", {}).items():
                assert fields.get(key, row["before"]) == row["before"]
                fields[key] = row["after"]
            if "deprecated" in entry:
                assert catalogs[entry["kind"]][entry["entry_id"]]["deprecated"] == entry["deprecated"]["after"]
    for (kind, entry_id), fields in latest.items():
        payload = repo._cache_payload(kind, catalogs[kind][entry_id])
        assert {key: payload[key] for key in fields} == fields
    problems = [(entry_id, row["field"], row["message"]) for kind, records in catalogs.items() for entry_id, record in records.items()
                for row in inspect_payload(kind, repo._cache_payload(kind, record), entry_id=entry_id, stage="approve")
                if row["level"] == "error"]
    assert problems == []


def test_cache_patch_has_the_published_shape():
    before = {**SKILL, "スキルID": "Ps-60", "tags": ["攻撃"], "特記処理": ""}
    package = {"entries": [{"kind": "skill", "entry_id": "Ps-60",
                            "fields": {"特記処理": {"before": {}, "after": {"hard_dice": [1]}}}}]}
    row = catalog_changes.patched(package, {"skill": {"Ps-60": before}})["skill", "Ps-60"]
    assert (row["tags"], row["特記処理"], row["スキルID"]) == (["攻撃", "強硬スキル"], '{"hard_dice": [1]}', "Ps-60")
