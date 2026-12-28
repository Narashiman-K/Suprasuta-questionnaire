@echo off
setlocal
title Suprasuta Questionnaire
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org and try again. & pause & exit /b 1)
if not exist "node_modules\fastify" (
  echo First start: installing what the app needs. This takes a minute or two.
  call npm install --include=dev --no-fund --no-audit || (echo Installation failed. Check your internet connection and try again. & pause & exit /b 1)
)
if not exist "web\dist\index.html" call npm run build || (echo The screens could not be built. & pause & exit /b 1)
node --disable-warning=ExperimentalWarning server\main.ts
if errorlevel 1 pause
