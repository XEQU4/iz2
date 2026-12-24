@echo off
rem Double-click: starts everything, opens the site and keeps it up to date.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview.ps1" %*
pause
