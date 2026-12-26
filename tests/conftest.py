# tests/conftest.py
"""
pytest共通フィクスチャ
"""
import pytest
import sys
import os

# プロジェクトルートをパスに追加
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture(autouse=True)
def fresh_rules():
    """テストは図鑑の辞書を直に差し替えるので、前のテストで読んだスキルの定義を残さない。"""
    from manager.battle.skill_rules import forget_rules
    forget_rules()


@pytest.fixture
def buff_catalog_data():
    """起動しない戦闘単体テストでも、起動時と同じ共有辞書を用意する。"""
    from copy import deepcopy
    from extensions import all_buff_data
    from manager.cache_paths import BUFF_CATALOG_CACHE_FILE, load_json_cache
    before = deepcopy(all_buff_data)
    all_buff_data.clear()
    all_buff_data.update(load_json_cache(BUFF_CATALOG_CACHE_FILE))
    yield all_buff_data
    all_buff_data.clear()
    all_buff_data.update(before)


@pytest.fixture
def sample_actor():
    """テスト用の攻撃者キャラクター"""
    return {
        'id': 'actor1',
        'name': 'Attacker',
        'type': 'ally',
        'hp': 100,
        'maxHp': 100,
        'mp': 50,
        'maxMp': 50,
        'params': [
            {'label': '物理補正', 'value': 10},
            {'label': '魔法補正', 'value': 8},
            {'label': '敏捷', 'value': 12}
        ],
        'states': [
            {'name': 'FP', 'value': 3},
            {'name': '出血', 'value': 0},
            {'name': '破裂', 'value': 0},
            {'name': '亀裂', 'value': 0},
            {'name': '戦慄', 'value': 0},
            {'name': '荊棘', 'value': 0}
        ],
        'special_buffs': [],
        'flags': {},
    }

@pytest.fixture
def sample_target():
    """テスト用のターゲットキャラクター"""
    return {
        'id': 'target1',
        'name': 'Target',
        'type': 'enemy',
        'hp': 80,
        'maxHp': 80,
        'mp': 30,
        'maxMp': 30,
        'params': [
            {'label': '物理補正', 'value': 5},
            {'label': '魔法補正', 'value': 12},
            {'label': '敏捷', 'value': 8}
        ],
        'states': [
            {'name': 'FP', 'value': 2},
            {'name': '出血', 'value': 0},
            {'name': '破裂', 'value': 0},
            {'name': '亀裂', 'value': 0},
            {'name': '戦慄', 'value': 0},
            {'name': '荊棘', 'value': 0}
        ],
        'special_buffs': [],
        'flags': {},
    }


_SEED_VALIDATED = {}


@pytest.fixture(autouse=True)
def _reuse_catalog_seed_validation(monkeypatch):
    """取り込みの検査は同じキャッシュなら同じ結果なので、全件テストで1回だけ行う。"""
    repository = sys.modules.get("manager.catalog.repository")
    if repository is None:
        return
    import json
    from copy import deepcopy

    seed, validate = repository.seed_kind_if_empty, repository.validate_payload

    def seed_once(kind):
        def remembered(kind_, payload, *, entry_id=None, published_ids=None, **kwargs):
            key = (kind_, entry_id, ids, json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str))
            if key not in _SEED_VALIDATED:
                _SEED_VALIDATED[key] = validate(kind_, payload, entry_id=entry_id,
                                                published_ids=published_ids, **kwargs)
            return deepcopy(_SEED_VALIDATED[key])

        ids = None
        real_cache = repository.load_json_cache

        def cache_with_ids(name):
            nonlocal ids
            cache = real_cache(name)
            ids = frozenset(cache) if isinstance(cache, dict) else None
            return cache

        with monkeypatch.context() as patch:
            patch.setattr(repository, "validate_payload", remembered)
            patch.setattr(repository, "load_json_cache", cache_with_ids)
            return seed(kind)

    monkeypatch.setattr(repository, "seed_kind_if_empty", seed_once)


@pytest.fixture(autouse=True)
def _fast_password_hash(monkeypatch):
    """参加コードと PIN の暗号化は、テストでは速い設定にする（照合は保存した方式に従う）。"""
    from functools import partial
    from werkzeug.security import generate_password_hash

    fast = partial(generate_password_hash, method="pbkdf2:sha256:1")
    for name in ("manager.join_code", "manager.auth", "manager.account_auth"):
        module = sys.modules.get(name)
        if module is not None:
            monkeypatch.setattr(module, "generate_password_hash", fast)
