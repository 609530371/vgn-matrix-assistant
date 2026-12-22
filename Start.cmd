@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "NODEBIN="
for /f "usebackq delims=" %%I in (`powershell.exe -NoProfile -NonInteractive -Command "Get-AppxPackage OpenAI.CodexPrimaryRuntime* | Sort-Object {[version]$_.Version} -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1"`) do set "NODEBIN=%%I"
if not defined NODEBIN set "NODEBIN=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODEBIN%" (
  echo Please install Node.js 22 or 24 x64 in the default directory.
  pause
  exit /b 1
)
"%NODEBIN%" menu.cjs
if errorlevel 1 pause
