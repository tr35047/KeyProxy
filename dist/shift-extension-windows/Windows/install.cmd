@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
set "InstallExitCode=%errorlevel%"
if not "%InstallExitCode%"=="0" echo Installation failed. Error code: %InstallExitCode%
pause
exit /b %InstallExitCode%
