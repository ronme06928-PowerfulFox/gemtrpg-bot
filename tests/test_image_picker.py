import json
import subprocess
from io import BytesIO
from pathlib import Path
from unittest.mock import Mock

from extensions import db
from models import ImageRegistry, User


ROOT = Path(__file__).resolve().parents[1]


def test_picker_prepares_files_and_uploads_cropped_webp():
    script = r'''
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const drawn = [], encoded = [], forms = [], notices = [], revoked = [];
const nodes = new Map();
const node = () => ({style: {}, addEventListener() {}, remove() {}});
const modal = {...node(), querySelector(selector) {
  if (!nodes.has(selector)) nodes.set(selector, node());
  return nodes.get(selector);
}};
let failUpload = false, releaseUpload;
let nextSize = [4000, 2000];
class Image {
  set src(url) {
    if (!url.startsWith('blob:')) assert.equal(this.crossOrigin, 'anonymous');
    [this.naturalWidth, this.naturalHeight] = nextSize;
    this.onload?.();
  }
  async decode() {}
}
const window = {
  addEventListener() {}, removeEventListener() {}, showAppNotice(message) { notices.push(message); }
};
const document = {
  body: {appendChild() {}}, getElementById() { return null; },
  createElement(tag) {
    if (tag !== 'canvas') return modal;
    return {
      getContext() { return {drawImage(...args) { drawn.push(args.slice(1)); }}; },
      toBlob(done, type, quality) {
        encoded.push([this.width, this.height, type, quality]);
        done(new Blob(['encoded'], {type}));
      }
    };
  }
};
const context = vm.createContext({
  window, document, Image, FormData, console: {error() {}}, applySystemWindow() {},
  URL: {createObjectURL: () => 'blob:upload', revokeObjectURL: url => revoked.push(url)},
  async fetch(path, options) {
    assert.equal(path, '/api/upload_image');
    assert.equal(options.method, 'POST');
    forms.push(options.body);
    if (failUpload) return {ok: false, json: async () => ({error: 'rejected'})};
    await new Promise(resolve => { releaseUpload = resolve; });
    return {ok: true, json: async () => ({url: 'https://example.test/crop.webp', id: 'crop-id'})};
  }
});
vm.runInContext(fs.readFileSync('static/js/image_picker.js', 'utf8'), context);

const png = {type: 'image/png', name: 'upload.png'};
assert.equal((await context.preparePickerUpload(png, 'character')).type, 'image/webp');
assert.deepEqual(encoded.at(-1), [1024, 512, 'image/webp', 0.8]);
assert.equal((await context.preparePickerUpload(png, 'background')).type, 'image/webp');
assert.deepEqual(encoded.at(-1), [1920, 960, 'image/webp', 0.8]);
nextSize = [32, 120];
await context.preparePickerUpload(png, 'character');
assert.deepEqual(encoded.at(-1), [32, 120, 'image/webp', 0.8]);
const gif = {type: 'image/gif', name: 'animated.gif'};
assert.equal(await context.preparePickerUpload(gif, 'character'), gif);
await assert.rejects(context.preparePickerUpload({type: 'image/svg+xml', name: 'image.svg'}, 'character'));
assert.equal(encoded.length, 3);
assert.equal(revoked.length, 3);

nextSize = [800, 1600];
const original = {url: 'https://example.test/original.webp', name: 'original', visibility: 'gm'};
const selection = context.openImageCropperModal(original);
const click = nodes.get('#crop-apply-btn').onclick;
const upload = click();
await click();
releaseUpload();
await upload;
const result = await selection;
assert.equal(result.url, 'https://example.test/crop.webp');
assert.equal(result.croppedUrl, result.url);
assert.equal(result.originalUrl, original.url);
assert.deepEqual(encoded.at(-1), [512, 512, 'image/webp', 0.8]);
assert.deepEqual(drawn.at(-1), [0, 400, 800, 800, 0, 0, 512, 512]);
assert.equal(forms.length, 1);
assert.equal(forms[0].get('type'), 'crop');
assert.equal(forms[0].get('file').name.endsWith('.webp'), true);
assert.equal(forms[0].get('visibility'), 'gm');

failUpload = true;
const fallback = context.openImageCropperModal(original);
await nodes.get('#crop-apply-btn').onclick();
assert.equal((await fallback).croppedUrl, original.url);
assert.match(notices[0], /元画像を使用します/);
'''
    result = subprocess.run(
        ['node', '--input-type=module', '-e', script], cwd=ROOT,
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_portrait_maker_registers_the_picture_without_cropping():
    script = r'''
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const notices = [], selected = [], uploads = [];
let fail = true, removed = 0;
const makeWindow = () => {
  const parts = {'.modal-close-btn': {}, iframe: {}};
  return {style: {}, querySelector: selector => parts[selector]};
};
const document = {createElement: makeWindow};
const context = vm.createContext({
  window: {showAppNotice: message => notices.push(message)}, document, portraitMakerVersion: 'v1',
  console: {error() {}}, applySystemWindow() {},
});
vm.runInContext(fs.readFileSync('static/js/image_picker.js', 'utf8'), context);
context.preparePickerUpload = async (file, type) => { assert.equal(type, 'character'); return 'webp:' + file; };
context.uploadPickerImage = async (file, options) => {
  uploads.push([file, {...options}]);
  if (fail) throw new Error('rejected');
  return {url: 'https://example.test/maker.webp', id: 'maker-id', name: options.name};
};
context.maybeCropImageSelection = () => assert.fail('切り抜きを挟まない');

const children = [];
const modal = {isConnected: true, remove() { removed++; }, appendChild: child => children.push(child)};
const open = context.setupPortraitMaker(modal, image => selected.push({...image}));
assert.equal(children.length, 0);           // 開くまで素材を読み込まない
open();
const frame = children[0].querySelector('iframe');
assert.equal(frame.src, '/static/portrait_maker/index.html?v=v1');
assert.equal(frame.build, undefined);
children[0].querySelector('.modal-close-btn').onclick();
assert.equal(children[0].style.display, 'none');
open();
assert.equal(children.length, 1);           // 開き直しても作りかけが残る
assert.equal(children[0].style.display, 'flex');

await assert.rejects(frame.onPortrait('png', '工房_魔術師'), /rejected/);  // 理由は工房の中に出す
assert.equal(notices.length, 0);
assert.deepEqual([selected.length, removed], [0, 0]);

const saved = {format: 'maker77', scene: 'ruins', parts: {outfit: 8}, locks: []};
frame.src = 'opened';
open(saved);                                // 記録を渡すと、その姿で読み込み直す
assert.deepEqual([frame.build, frame.src, children.length], [saved, '/static/portrait_maker/index.html?v=v1', 1]);
frame.src = 'opened';
open();
assert.equal(frame.src, 'opened');          // 記録なしなら続きから

fail = false;
await frame.onPortrait('png', '工房_魔術師', saved);
assert.deepEqual(uploads[1], ['webp:png', {name: '工房_魔術師', type: 'character', build: saved}]);
const url = 'https://example.test/maker.webp#scene=ruins';  // 背景は焼き込まず、印で覚える
assert.deepEqual(selected, [{url, id: 'maker-id', name: '工房_魔術師', originalUrl: url, croppedUrl: url}]);
assert.equal(removed, 1);

assert.equal(context.makerSelection({url: 'a'}, {scene: ''}).croppedUrl, 'a');

modal.isConnected = false;                  // 登録中に窓を閉じたら設定しない
await frame.onPortrait('png', '工房_魔術師');
assert.equal(selected.length, 1);
'''
    result = subprocess.run(
        ['node', '--input-type=module', '-e', script], cwd=ROOT,
        capture_output=True, text=True, encoding='utf-8', timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_crop_upload_uses_registry_type_and_stays_out_of_gallery(tmp_path, monkeypatch):
    monkeypatch.setenv('GEMTRPG_SKIP_IMPORT_STARTUP', '1')
    import app as app_module

    app = app_module.create_app(
        config={'SQLALCHEMY_DATABASE_URI': f"sqlite:///{(tmp_path / 'images.db').as_posix()}"},
        run_startup=False, register_sockets=False,
    )
    uploader = Mock(side_effect=[
        {'secure_url': 'https://example.test/original.webp', 'public_id': 'original'},
        {'secure_url': 'https://example.test/crop.webp', 'public_id': 'crop'},
    ])
    monkeypatch.setattr(app_module.cloudinary.uploader, 'upload', uploader)
    with app.app_context():
        db.create_all()
        db.session.add(User(id='image-gm', name='gm'))
        db.session.commit()
    with app.test_client() as client:
        with client.session_transaction() as session:
            session.update(user_id='image-gm', username='gm', auth_version=1, attribute='GM')
        for kind in ('character', 'crop'):
            response = client.post('/api/upload_image', data={
                'type': kind, 'name': kind, 'visibility': 'gm',
                'file': (BytesIO(b'RIFF\x04\x00\x00\x00WEBP'), f'{kind}.webp', 'image/webp'),
            })
            assert response.status_code == 200
        assert response.json['url'] == 'https://example.test/crop.webp'
        assert response.json['visibility'] == 'gm'
        for query in ({}, {'type': 'user'}, {'q': 'char'}):
            assert [item['name'] for item in client.get('/api/images', query_string=query).json] == ['character']
        assert client.get('/api/images?type=crop').json == []
        with app.app_context():
            assert db.session.get(ImageRegistry, response.json['id']).type == 'crop'
    assert [call.kwargs for call in uploader.call_args_list] == [{'folder': 'gemtrpg/characters'}] * 2


def test_portrait_build_is_stored_with_the_picture(tmp_path, monkeypatch):
    monkeypatch.setenv('GEMTRPG_SKIP_IMPORT_STARTUP', '1')
    import app as app_module

    app = app_module.create_app(
        config={'SQLALCHEMY_DATABASE_URI': f"sqlite:///{(tmp_path / 'builds.db').as_posix()}"},
        run_startup=False, register_sockets=False,
    )
    uploader = Mock(return_value={'secure_url': 'https://example.test/a.webp', 'public_id': 'a'})
    monkeypatch.setattr(app_module.cloudinary.uploader, 'upload', uploader)
    with app.app_context():
        db.create_all()
        db.session.add(User(id='maker', name='maker'))
        db.session.commit()

    def send(client, **extra):
        return client.post('/api/upload_image', data={
            'type': 'character', 'name': '工房_燕尾服',
            'file': (BytesIO(b'RIFF\x04\x00\x00\x00WEBP'), 'a.webp', 'image/webp'), **extra,
        })

    build = {'format': 'maker77', 'parts': {'outfit': 8, 'hair': '#d63b32', 'sync': True}, 'locks': [True, False]}
    with app.test_client() as client:
        with client.session_transaction() as session:
            session.update(user_id='maker', username='maker', auth_version=1, attribute='Player')
        for bad in ('{', '[]', '{"format": "other"}', json.dumps({**build, 'parts': 'あ' * 4096})):
            assert send(client, build=bad).status_code == 400
        assert uploader.call_count == 0  # 断る記録は、画像も送らない
        assert send(client).status_code == 200
        assert send(client, build=json.dumps(build)).status_code == 200
        assert {json.dumps(row['build'], sort_keys=True) for row in client.get('/api/images').json} == {
            'null', json.dumps(build, sort_keys=True)}


def test_migration_adds_the_build_column_and_keeps_pictures(tmp_path):
    from flask import Flask
    from sqlalchemy import text

    from manager.db_migration import run_auto_migration

    app = Flask(__name__)
    app.config['SQLALCHEMY_DATABASE_URI'] = f"sqlite:///{(tmp_path / 'old.db').as_posix()}"
    db.init_app(app)
    with app.app_context():
        db.create_all()
        db.session.execute(text('ALTER TABLE image_registry DROP COLUMN build'))
        db.session.execute(text("INSERT INTO image_registry (id, name, url) VALUES ('old', '前の絵', 'https://example.test/old.webp')"))
        db.session.commit()
    run_auto_migration(app)
    run_auto_migration(app)
    with app.app_context():
        assert db.session.get(ImageRegistry, 'old').to_dict()['build'] is None
