@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0VoltRGB.ps1" -Effekt Regenbogen %*
