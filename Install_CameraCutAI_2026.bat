@echo off
setlocal
title CameraCut AI for Adobe Illustrator 2026 - Installer

echo ============================================================
echo   CameraCut AI Plugin Installer for Adobe Illustrator 2026
echo   (Compatible with Illustrator 2019 - 2026+)
echo ============================================================
echo.

:: Enable CEP PlayerDebugMode for the CURRENT logged-in user BEFORE UAC elevation
for %%V in (9 10 11 12 13 14) do (
    reg add "HKCU\Software\Adobe\CSXS.%%V" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
)

:: Check for Administrator privileges
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Requesting Administrator privileges to install plugin files...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"%~dp0Install_CameraCutAI_2026.ps1\"' -Verb RunAs -Wait"
    exit /b %errorlevel%
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install_CameraCutAI_2026.ps1"
exit /b %errorlevel%
