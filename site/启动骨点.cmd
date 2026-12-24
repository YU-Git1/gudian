@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1

where.exe node.exe >nul 2>&1
if errorlevel 1 (
    echo 未找到 Node.js，请安装 Node.js 22.18 或更高版本后重试。
    goto failed
)
if not exist "node_modules\vite\bin\vite.js" (
    echo 缺少项目依赖，请在 site 目录下运行 npm ci 后重试。
    goto failed
)
if not exist "dist\index.html" goto missing
if not exist "dist\assets\" goto missing

echo 骨点本地预览。请保持此窗口打开，关闭窗口即可停止服务。

node.exe "node_modules\vite\bin\vite.js" preview --host 127.0.0.1 --open
if errorlevel 1 goto failed
popd
exit /b 0

:missing
echo 未找到完整的 dist 目录，请在 site 目录下运行 npm run build 后重试。

:failed
popd
pause
exit /b 1
