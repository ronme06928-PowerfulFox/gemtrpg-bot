@echo off
setlocal
cd /d "%~dp0"
node scripts\battle_board_proto\build.mjs
if errorlevel 1 goto failed
curl.exe --silent --fail --max-time 3 http://127.0.0.1:8773/ -o NUL
if not errorlevel 1 (
  start "" "http://127.0.0.1:8773/"
  exit /b 0
)
.venv\Scripts\python.exe scripts\battle_board_proto\serve.py
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
