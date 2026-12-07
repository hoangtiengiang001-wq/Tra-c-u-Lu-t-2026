@echo off
title Tra cuu Luat 2026 - Dang khoi dong may chu cuc bo...
cd /d "%~dp0"
set PORT=8765
echo Dang mo ung dung Tra cuu Luat 2026 tai http://localhost:%PORT%/
start "" "http://localhost:%PORT%/"
python -m http.server %PORT% --bind 127.0.0.1
pause
