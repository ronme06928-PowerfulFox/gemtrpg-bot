"""画面検査が開く試遊サーバー。番地を変える時は環境変数 BOARD_PORT。"""
import os

PORT = int(os.environ.get("BOARD_PORT", 8773))
URL = f"http://127.0.0.1:{PORT}/"
