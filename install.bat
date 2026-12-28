@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1 || goto fail
node -e "if (+process.versions.node.split('.')[0] < 22) process.exit(1)" || goto fail
call npm.cmd ci --no-audit --no-fund || goto fail
call npm.cmd run build || goto fail
echo RankCast siap. Jalankan start.bat
exit /b 0
:fail
echo Instalasi gagal. Pastikan Node.js 22.12+ dan npm tersedia serta koneksi internet aktif.
pause
exit /b 1
