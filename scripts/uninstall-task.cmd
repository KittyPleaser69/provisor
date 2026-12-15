@echo off
setlocal
set TASK=Provisor Market Scan
schtasks /Delete /TN "%TASK%" /F
echo.
echo Task "%TASK%" removed (if it existed).
endlocal
