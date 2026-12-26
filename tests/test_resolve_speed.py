"""解決の計算を軽くする仕組みが、値を取り違えないこと（性能計画「解決の計算の軽量化」）。"""
import json
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from extensions import all_buff_data
from manager.battle import clash_host, skill_rules
from manager.buffs.catalog import find_buff_by_name, get_buff_effect
from manager.catalog import repository
from tests.battle_table import Table, char, skill


@pytest.fixture
def catalog():
    before = dict(all_buff_data)
    all_buff_data.clear()
    all_buff_data["Bu-X"] = {"id": "Bu-X", "name": "鋭刃", "effect": {"stat_mods": {"物理補正": 1}}}
    yield all_buff_data
    all_buff_data.clear()
    all_buff_data.update(before)


def test_buff_lookup_follows_the_catalog_as_it_changes(catalog):
    assert get_buff_effect("鋭刃") == {"stat_mods": {"物理補正": 1}}
    catalog["Bu-X"] = {"id": "Bu-X", "name": "鋭刃", "effect": {"stat_mods": {"物理補正": 5}}}   # 公開
    assert get_buff_effect("鋭刃")["stat_mods"] == {"物理補正": 5}
    catalog["Bu-X"] = {**catalog["Bu-X"], "name": "重刃"}   # 改名
    catalog["Bu-Y"] = {"id": "Bu-Y", "name": "鋭刃", "effect": {}}
    assert (find_buff_by_name("鋭刃")["id"], find_buff_by_name("重刃")["id"]) == ("Bu-Y", "Bu-X")
    catalog.clear()
    assert get_buff_effect("鋭刃") is None


def test_a_rule_is_parsed_once_until_the_catalog_is_loaded_again(monkeypatch, catalog):
    data = {"id": "atk", "特記処理": json.dumps({"schema": "skill_json_rule_v2", "tags": ["攻撃"], "effects": [
        {"timing": "HIT", "type": "APPLY_BUFF", "target": "target", "buff_id": "Bu-X", "data": {"count": 1}}]})}
    rule = skill_rules.read_rule_data(data)
    assert rule["effects"][0]["buff_name"] == "鋭刃" and skill_rules.read_rule_data(dict(data)) is rule
    skill_rules._extract_rule_data_from_skill(data)["effects"][0]["data"]["count"] = 9   # 渡した写しは、元に響かない
    assert rule["effects"][0]["data"] == {"count": 1}
    renamed = SimpleNamespace(entry_id="Bu-X")
    monkeypatch.setattr(repository, "CatalogEntry", MagicMock(**{
        "query.filter_by.return_value.order_by.return_value.all.return_value": [renamed]}))
    monkeypatch.setattr(repository, "to_memory_entry", lambda kind, row: {"id": "Bu-X", "name": "重刃", "effect": {}})
    repository.load_kind_into_memory("buff")
    assert skill_rules.read_rule_data(data)["effects"][0]["buff_name"] == "重刃"


def test_views_reread_only_the_people_who_changed(monkeypatch, catalog):
    """何度見ても、読み直した時と同じ値になる。変わっていない人は読み直さない。"""
    calls = {"view": [], "read": []}
    view, read = clash_host._Host.view, clash_host._Host.read

    def checked(host, person):
        seen = view(host, person)
        assert seen == read(host, person)
        calls["view"].append(person["id"])
        return seen

    monkeypatch.setattr(clash_host._Host, "view", checked)
    monkeypatch.setattr(clash_host._Host, "read", lambda host, person: calls["read"].append(person["id"]) or read(host, person))
    effects = [{"timing": "HIT", "type": "APPLY_STATE", "target": "target", "state_name": "出血", "value": 2},
               {"timing": "HIT", "type": "APPLY_BUFF", "target": "target", "buff_id": "Bu-X", "lasting": 2}]
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy", buffs=[{"name": "鋭刃", "lasting": 1, "delay": 0}]),
                  char("見物", "ally"))
    table.slot("a", "A", skill("atk", 5, [4, 4], effects=effects), "b", 9)
    table.slot("b", "B", skill("idle"), "a", 5).battle["intents"].pop("b")
    table.run()
    assert table.value("B", "出血") and calls["read"].count("B") > 1
    assert calls["read"].count("見物") == 1 < calls["view"].count("見物")


def test_the_calculation_leaves_the_whole_state_to_the_last_delivery(monkeypatch):
    """全体の状態は、計算の後に1回だけ送る（phase_flow）。計算の中では送らない。"""
    table = Table(monkeypatch, char("A", "ally"), char("B", "enemy"))
    table.slot("a", "A", skill("atk", 3, [4]), "b").slot("b", "B", skill("ans", 1, [4]), "a").battle["phase"] = "resolve_mass"
    table.run()
    events = [event for event, _ in table.sent]
    assert "battle_state_updated" not in events
    assert events.index("battle_phase_changed") < events.index("battle_resolve_trace_appended") < events.index("battle_round_finished")
