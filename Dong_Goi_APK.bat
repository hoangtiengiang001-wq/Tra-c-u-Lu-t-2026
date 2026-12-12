@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   DONG GOI ^& KY APK TU DONG - TRA CUU LUAT 2026 v2.3.1
echo ============================================================
echo.
python "%~dp0crawler\build_apk.py" --init-v2-keystore --out "%~dp0TraCuuLuat2026.apk"
if errorlevel 1 (
  echo.
  echo [LOI] Dong goi hoac ky APK that bai! Vui long kiem tra lai Python / Android SDK.
  pause
  exit /b 1
)
echo.
echo [HOAN TAT] Da dong goi ^& ky xong: %~dp0TraCuuLuat2026.apk
echo Ban co the chep vao dien thoai hoac tai len GitHub Releases.
pause
