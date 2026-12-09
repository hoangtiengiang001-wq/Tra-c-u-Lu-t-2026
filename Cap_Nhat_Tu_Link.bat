@echo off
chcp 65001 >nul
title Cap nhat nhanh VBQPPL tu duong link — Tra cuu Luat 2026
cd /d "%~dp0"
echo ============================================================
echo   NHAP NHANH VAN BAN QUY PHAM PHAP LUAT TU DUONG LINK
echo   Ho tro: congbao.chinhphu.vn, vanban.chinhphu.vn,
echo           vanban.bocongan.gov.vn, vksndtc.gov.vn, .docx/.pdf
echo ============================================================
echo.
set /p DOC_URL="Dan duong link van ban va bam Enter: "
if "%DOC_URL%"=="" (
  echo Ban chua nhap duong link.
  pause
  exit /b 1
)
python crawler\import_url.py "%DOC_URL%"
echo.
pause

