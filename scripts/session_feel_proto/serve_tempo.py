"""緩急版の戦闘試遊。計画73の試遊サーバーを読み込み、画面だけ差し替えて別のポートで動かす。

使い方: python scripts/session_feel_proto/serve_tempo.py [--no-browser] [ポート]
"""
import importlib.util
from pathlib import Path
import sys
import webbrowser

HERE = Path(__file__).resolve().parents[2]
PAGE = HERE / "_local/session_feel_proto/battle_tempo.html"
SOURCE = next(p for root in (HERE, HERE.parents[2]) if (p := root / "scripts/battle_board_proto/serve.py").exists())


def main():
    from werkzeug.serving import make_server
    from werkzeug.wrappers import Response

    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("board_serve", SOURCE)
    board = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(board)

    def app(environ, start):
        if environ["REQUEST_METHOD"] == "GET" and environ["PATH_INFO"] == "/":
            page = Response(PAGE.read_bytes(), mimetype="text/html", headers={"Cache-Control": "no-store"})
            return page(environ, start)
        return board.app(environ, start)

    port = int(next((a for a in sys.argv[1:] if a.isdigit()), 8783))
    server = make_server("127.0.0.1", port, app, threaded=True)
    url = f"http://127.0.0.1:{port}/?party=3"
    print(url, flush=True)
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)
    server.serve_forever()


if __name__ == "__main__":
    main()
