@echo off
setlocal
title CameraCut AI for Adobe Illustrator 2026 - Uninstaller

net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"%~dp0Uninstall_CameraCutAI_2026.ps1\"' -Verb RunAs -Wait"
    exit /b %errorlevel%
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Uninstall_CameraCutAI_2026.ps1"
exit /b %errorlevel%
