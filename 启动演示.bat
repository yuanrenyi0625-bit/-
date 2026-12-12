@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 衣序演示服务器
echo ============================================
echo   衣序 · 本地演示服务器
echo ============================================
if exist "E:\node.exe" (
  echo 使用 E:\node.exe
  "E:\node.exe" server\server.mjs
  goto :done
)
where node >nul 2>nul
if errorlevel 1 (
  echo 未找到 Node，退回 Python 静态服务器。
  echo 注意：这种方式 AI / Mock 接口不可用，只能看页面。
  echo.
  ipconfig | findstr /i "IPv4"
  echo.
  start "" http://127.0.0.1:8000/
  python -m http.server 8000 --directory public --bind 0.0.0.0
) else (
  node server\server.mjs
)
:done
pause
