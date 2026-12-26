"""工房のページを手元だけに配る。画像の画素を読むため、ファイルを直接開かず http で開く。"""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

FOLDER = Path(__file__).resolve().parents[2] / "static/portrait_maker"


class Quiet(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        # 背景の絵は、アプリと同じ場所の URL で読む。
        return super().translate_path(path.removeprefix("/static/portrait_maker"))

    def log_message(self, *args):
        pass


@contextmanager
def serve(folder=FOLDER, port=0):
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Quiet, directory=str(folder)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/index.html"
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    with serve(port=8777) as url:
        print(f"立ち絵の工房: {url}（Enter で終了）")
        input()
