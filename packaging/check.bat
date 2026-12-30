@echo off
chcp 65001 >nul
cd /d "%~dp0"
sc-remote.exe --check
echo.
pause
