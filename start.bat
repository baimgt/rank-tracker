@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1 || goto fail
if not exist "node_modules\.bin\tsx.cmd" (
 call install.bat
 if errorlevel 1 exit /b 1
)
if not exist "frontend\dist\index.html" (
 call npm.cmd run build
 if errorlevel 1 goto fail
)
echo Biarkan jendela ini terbuka selama streaming. Tekan Ctrl+C untuk berhenti.
if not defined RANKCAST_NO_OPEN set RANKCAST_OPEN=1
call npm.cmd start
if errorlevel 1 goto fail
exit /b 0
:fail
echo RankCast gagal dijalankan. Periksa Node.js 22.12+, port, dan pesan di atas.
pause
exit /b 1
