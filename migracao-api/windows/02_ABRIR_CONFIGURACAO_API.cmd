@echo off
setlocal
set "CENTRAL_API_DIR=%LOCALAPPDATA%\Central-Trabalho-API"
if not exist "%CENTRAL_API_DIR%" mkdir "%CENTRAL_API_DIR%"
start "" explorer.exe "%CENTRAL_API_DIR%"
