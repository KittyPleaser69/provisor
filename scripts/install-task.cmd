@echo off
REM Registers a Windows Scheduled Task that scans every 15 minutes.
REM The scan itself no-ops outside US market hours (see src\util\market.js).
setlocal
set TASK=Provisor Market Scan
set RUNNER=%~dp0run-scan.cmd

schtasks /Create /TN "%TASK%" /TR "\"%RUNNER%\"" /SC MINUTE /MO 15 /F
if errorlevel 1 (
  echo.
  echo Failed to create the task. Try running this file as Administrator.
  exit /b 1
)

echo.
echo Task "%TASK%" created: every 15 minutes, market-hours gated.
echo   log:  data\scan-log.txt
echo   run:  schtasks /Run /TN "%TASK%"
echo   stop: schtasks /End /TN "%TASK%"
echo.
endlocal
