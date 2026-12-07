@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo [LOI] Chua tim thay Python tren may tinh nay.
  pause
  exit /b 1
)
python "%~dp0crawler\import_local.py" %*
echo.
pause

