@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -File "%~dp0network\ames-route.ps1" -Prepare
pause
