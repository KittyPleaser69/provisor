@echo off
REM Full self-check: unit tests, dashboard sanity, pipeline integrity on live data.
cd /d "%~dp0"
echo.
echo == unit tests ==
node --test tests\
if errorlevel 1 goto :fail
echo.
echo == dashboard ==
node tools\check-ui.js
if errorlevel 1 goto :fail
echo.
echo == pipeline integrity (live AAPL data) ==
node tools\diagnose.js AAPL
if errorlevel 1 goto :fail
echo.
echo == static build (GitHub Pages) ==
node tools\build-static.js
if errorlevel 1 goto :fail
node tools\check-static.js
if errorlevel 1 goto :fail
echo.
echo All checks passed.
exit /b 0
:fail
echo.
echo CHECKS FAILED.
exit /b 1
