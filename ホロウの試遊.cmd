@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
set "playtest_python=C:\Users\yharu\anaconda3\python.exe"
if not exist "%playtest_python%" set "playtest_python=python"
"%playtest_python%" -u "%~dp0scripts\hollow_playtest.py" %*
set "playtest_status=%errorlevel%"
pause
exit /b %playtest_status%
