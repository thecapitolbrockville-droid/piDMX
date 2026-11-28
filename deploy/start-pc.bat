@echo off
rem piDMX on a Windows PC (no Pi needed). First time: install Node.js 22 from nodejs.org, then double-click this file.
cd /d "%~dp0\.."
if not exist node_modules ( call npm ci )
if not exist packages\engine\dist\engine.js ( call npm run build )
start "" http://localhost:8080
node packages\engine\dist\engine.js --port 8080
pause
