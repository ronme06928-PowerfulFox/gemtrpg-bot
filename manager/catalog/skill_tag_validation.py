"""管理画面で使えるスキルタグの候補と、保存前の検査。"""
from flask import has_app_context

import extensions
from manager.skill_tag_names import CATEGORY_TAGS, MANUAL_SKILL_TAGS
from .skill_effect_tags import effect_tag_names


def walk_objects(value, path):
    if isinstance(value, dict):
        yield path, value
        for key, child in value.items():
            yield from walk_objects(child, f"{path}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from walk_objects(child, f"{path}[{index}]")


def _published_glossary():
    if not has_app_context():
        return extensions.all_glossary_data
    from models import CatalogEntry
    return {row.entry_id: {**row.payload, "deprecated": row.deprecated}
            for row in CatalogEntry.query.filter_by(kind="glossary").all()}


def _glossary_tag_options(glossary):
    return [{"id": key, "name": row["display_name"]} for key, row in sorted(glossary.items())
            if row.get("category") == "スキルタグ" and row.get("display_name") and not row.get("deprecated")]


def manual_tag_options():
    glossary = _published_glossary()
    reserved = effect_tag_names(glossary)
    return [row for row in _glossary_tag_options(glossary) if row["name"] not in reserved]


def _manual_tags(payload):
    rule = payload.get("特記処理")
    tags = rule.get("tags") if isinstance(rule, dict) else None
    return {tag for tag in tags if isinstance(tag, str) and tag} if isinstance(tags, list) else set()


def possible_skill_tags(edited_skill=None):
    """分類・戦闘が読む手付けタグ・公開用語・実在する手付けタグ・作り得る自動タグを集約する。"""
    glossary = _published_glossary()
    possible = effect_tag_names(glossary)
    possible.update(CATEGORY_TAGS | MANUAL_SKILL_TAGS)
    possible.update(row["name"] for row in _glossary_tag_options(glossary))
    if has_app_context():
        from models import CatalogEntry
        payloads = (row.payload for row in CatalogEntry.query.filter_by(kind="skill"))
    else:
        # 配信済みの tags には分類・手付け・自動タグが含まれる。
        possible.update(tag for row in extensions.all_skill_data.values() for tag in row.get("tags", [])
                        if isinstance(tag, str))
        payloads = ()
    for payload in payloads:
        possible.update(_manual_tags(payload))
    if edited_skill is not None:
        possible.update(_manual_tags(edited_skill))
    return possible


def manual_tag_error(payload):
    tags = _manual_tags(payload)
    reserved = tags & effect_tag_names(_published_glossary()) if tags else set()
    if reserved:
        return f"自動タグは手で指定できません: {'、'.join(sorted(reserved))}"
    return None


def inspect_tag_conditions(value, path, add, *, edited_skill=None):
    known = None
    known_match = None
    for field, row in walk_objects(value, path):
        checks = []
        if row.get("param") == "tags":
            checks.append((f"{field}.value", row.get("value"), False))
        if isinstance(match := row.get("match"), dict):
            checks.append((f"{field}.match.tags", match.get("tags"), True))
        for location, values, normalized in checks:
            items = enumerate(values) if isinstance(values, list) else [(None, values)]
            for index, tag in items:
                if not isinstance(tag, str) or not tag.strip():
                    continue
                if known is None:
                    known = possible_skill_tags(edited_skill)
                    known_match = {name.strip().lower() for name in known}
                matches = tag.strip().lower() in known_match if normalized else tag in known
                if matches:
                    continue
                add(location if index is None else f"{location}[{index}]",
                    f"どのスキルにも付き得ないタグです: {tag}", "warning")
