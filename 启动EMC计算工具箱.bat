@echo off
title EMC Toolbox - DEKRA
cd /d "%~dp0"

echo ==================================================
echo   EMC 便捷电磁计算工具箱 - 本地启动服务
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node

if not exist "node_modules\.bin\vite.cmd" goto :install_deps
goto :start_server

:no_node
echo [错误] 未检测到 Node.js，请先安装 Node.js 后重试。
pause
exit /b 1

:install_deps
echo [提示] 首次运行，正在安装依赖...
call npm install --no-audit --no-fund
if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络连接。
    pause
    exit /b 1
)

:start_server
echo [提示] 正在启动本地服务并自动打开浏览器 (http://localhost:5179) ...
echo [提示] 手机与电脑在同一 Wi-Fi 下，可直接访问下方 Network 地址。
echo [提示] 关闭本窗口或按 Ctrl+C 即可停止服务。
echo.
call ".\node_modules\.bin\vite.cmd" --host --port 5179 --open
echo.
echo [提示] 服务已停止。
pause
