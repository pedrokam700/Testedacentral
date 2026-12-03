@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node.exe" (
  echo Extraia todo o ZIP da Central API em uma pasta nova.
  pause
  exit /b 1
)
"runtime\node.exe" serve.mjs --setup
if errorlevel 1 pause
