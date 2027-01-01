@echo off
rem Launch the existing debug APK without keeping Android Studio or Gradle open.
powershell.exe -NoProfile -File "%~dp0android\run-pixel.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)
