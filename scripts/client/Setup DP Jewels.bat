@echo off
rem One-time setup (and updates) for DP Jewels. Double-click this file.
rem It runs setup.ps1 from this same folder; that script shows its own message boxes.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
