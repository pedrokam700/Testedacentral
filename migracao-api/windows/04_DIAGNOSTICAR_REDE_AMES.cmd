@echo off
setlocal
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0windows-network.mjs"
pause
