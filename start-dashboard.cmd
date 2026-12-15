@echo off
REM Starts the local dashboard and opens it in the default browser.
cd /d "%~dp0"
start "" http://127.0.0.1:8787
node src\cli.js serve
