@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node.exe" (
  echo Extraia todo o pacote novo em outra pasta.
  pause
  exit /b 1
)
"runtime\node.exe" update-runtime.mjs
if errorlevel 1 pause
