@echo off
setlocal
title Suprasuta Questionnaire: safe test
cd /d "%~dp0"
rem A separate learning folder. Your own learning is not opened and not changed.
set "SQ_DATA=%~dp0Test learning\data"
set "SQ_LIBRARY=%~dp0Test learning\QnA-Built-by-apps"
set "SQ_WORK=%~dp0Test learning\work"
set "SQ_PORT=4790"
echo This is a safe place to test. Your own learning is not touched.
echo The app opens in your browser. Close this black window to stop it.
call "Start Suprasuta Questionnaire.bat"
