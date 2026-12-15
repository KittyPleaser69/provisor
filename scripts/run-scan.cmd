@echo off
REM Runs one market-hours-gated scan and appends output to data\scan-log.txt.
cd /d "%~dp0.."
if not exist "data" mkdir "data"
node src\cli.js scan-if-open >> data\scan-log.txt 2>&1
