@echo off
rem One-time setup (and updates) for DP Jewels. Double-click this file.
rem
rem 1. Clears the "downloaded from the internet" mark from every file in this folder, so a
rem    kit extracted from a downloaded zip does not trigger security prompts.
rem 2. Runs setup.ps1 from this folder with -ExecutionPolicy Bypass, so Windows' script
rem    policy does not block it. setup.ps1 shows its own message boxes.
rem The folder path is passed through an environment variable to avoid quoting problems.
set "DPJ_KIT_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-ChildItem -LiteralPath $env:DPJ_KIT_DIR -Recurse -File | Unblock-File -ErrorAction SilentlyContinue"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
