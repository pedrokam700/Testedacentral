@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node.exe" (
  echo O runtime do pacote esta ausente. Extraia todo o ZIP em uma pasta nova.
  pause
  exit /b 1
)
"runtime\node.exe" serve.mjs --edge
if errorlevel 1 pause
