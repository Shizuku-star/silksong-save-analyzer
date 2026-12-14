@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
title 空洞骑士：丝之歌 - 本地存档分析器

cd /d "%~dp0"

set "PY_CMD="
where python >nul 2>&1
if %errorlevel%==0 (
    set "PY_CMD=python"
) else (
    where py >nul 2>&1
    if %errorlevel%==0 (
        set "PY_CMD=py -3"
    )
)

if "%PY_CMD%"=="" (
    echo [错误] 未检测到 Python 3，请先安装 Python 3.9+ 并勾选 "Add Python to PATH"。
    pause
    exit /b 1
)

echo 正在检查运行依赖（fastapi / uvicorn / pycryptodome）...
%PY_CMD% -c "import fastapi, uvicorn, Crypto" >nul 2>&1
if not %errorlevel%==0 (
    echo 检测到缺少依赖，正在自动安装...
    %PY_CMD% -m pip install --upgrade fastapi uvicorn pycryptodome
    if not !errorlevel!==0 (
        echo [错误] 依赖安装失败，请检查网络连接后重试。
        pause
        exit /b 1
    )
)

echo.
%PY_CMD% backend\server.py --host 127.0.0.1 --port 8765
if not %errorlevel%==0 (
    echo.
    echo [提示] 服务异常退出（可能是 8765 端口被占用，可尝试关闭旧窗口后重试）。
    pause
)
endlocal
