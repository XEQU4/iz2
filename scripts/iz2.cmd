@echo off
rem Double-click or run "scripts\iz2.cmd [-Collect] [-Build] [-Action Stop|Status]".
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iz2.ps1" %*
if "%~1"=="" pause
