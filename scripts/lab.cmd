@echo off
rem Double-click or run "scripts\lab.cmd [-Action Stop|Status|Logs|Reset] [-Port 8800]".
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0lab.ps1" %*
if "%~1"=="" pause
