"""制作に使うCC0音源が手元にない場合のみ、記録した公開試聴版を取得する。"""
import hashlib
import json
from pathlib import Path
import re
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[2] / '_local/sound_sources/strike'


def restore():
    sources = json.loads((HERE / 'sources.json').read_text(encoding='utf-8'))
    if sum(s['size'] for s in sources) > 200_000_000:
        raise ValueError('音源の合計が200 MBを超えています')
    CACHE.mkdir(parents=True, exist_ok=True)
    for s in sources:
        if not s['use']:
            continue
        url = s['src']
        match = re.fullmatch(r'https://cdn\.freesound\.org/previews/\d+/(\d+)_\d+-hq\.mp3', url)
        if not match or s['licence'] != 'https://creativecommons.org/publicdomain/zero/1.0/':
            raise ValueError(url)
        path = CACHE / (match[1] + '.mp3')
        if path.exists():
            content = path.read_bytes()
        else:
            with urlopen(url, timeout=60) as response:
                if response.url != url or response.headers.get_content_type() != 'audio/mpeg':
                    raise ValueError(url)
                content = response.read(s['size'] + 1)
        if len(content) != s['size'] or hashlib.sha256(content).hexdigest() != s['sha256']:
            raise ValueError(f'音源を確認してください {path}')
        if not path.exists():
            with path.open('xb') as file:
                file.write(content)
        print(path.name, len(content))


if __name__ == '__main__':
    restore()
