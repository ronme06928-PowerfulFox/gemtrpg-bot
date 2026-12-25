"""戦闘の音の試聴ページを配る（計画55 §14 段階0）。

python scripts/sound_lab/listen/serve.py

本番のソース（static/）をそのまま読ませるので、ビルドは要らない。手元のDBもアプリも使わない。
"""
import argparse
import json
import re
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PLANS = ROOT / "_local/sound_lab/plans"
# 配る場所。盤面のコードが読む data/ は2ファイルだけにする。
PLACES = {"/static/": ROOT / "static", "/plans/": PLANS, "/": HERE}
DATA = ("/data/skill_tag_names.json", "/data/skill_no_correction_notes.json")
TYPES = {".js": "text/javascript", ".json": "application/json", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".svg": "image/svg+xml", ".webp": "image/webp"}

def plans():
    """案の名前 → 音の名前 → URLの並び。set-2 は set の2種類目。書き出し直した音をすぐ聴けるよう、更新時刻を付ける。"""
    found = {}
    for path in sorted(PLANS.glob("*/*"), key=lambda path: (path.parent.name, path.stem)):
        if path.suffix in (".wav", ".mp3"):
            name = re.sub(r"-\d$", "", path.stem)
            url = f"/plans/{quote(path.parent.name)}/{quote(path.name)}?v={path.stat().st_mtime_ns}"
            found.setdefault(path.parent.name, {}).setdefault(name, []).append(url)
    return found


class Handler(SimpleHTTPRequestHandler):
    extensions_map = SimpleHTTPRequestHandler.extensions_map | TYPES

    def translate_path(self, path):
        path = unquote(urlsplit(path).path)
        if path in DATA:
            return str(ROOT / path[1:])
        prefix = next(key for key in PLACES if path.startswith(key))
        target = (PLACES[prefix] / path[len(prefix):]).resolve()
        return str(target if target.is_relative_to(PLACES[prefix]) else HERE / "none")

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/plans.json":
            return self.reply("application/json", json.dumps(plans(), ensure_ascii=False))
        return super().do_GET()

    def reply(self, kind, text):
        body = text.encode()
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8774)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{args.port}/"
    print("試聴ページ", url, "（終わる時は Ctrl+C）", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
