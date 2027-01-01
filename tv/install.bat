@echo off
setlocal
cd /d "%~dp0"
title Suprasuta Gaze for LG TV
echo.
echo  Suprasuta Gaze: install on an LG TV
echo  -----------------------------------
echo  Before you go on, on the TV:
echo    1. The app "Developer Mode" is installed and you are signed in.
echo    2. "Dev Mode Status" is ON and the TV has restarted.
echo    3. "Key Server" is ON.
echo  The TV and this computer must be on the same Wi-Fi.
echo.
where node >nul 2>nul
if errorlevel 1 echo  Node.js is missing on this computer. Get it from nodejs.org and start again.& pause & exit /b 1
set "IP="
set /p "IP= IP address shown in the Developer Mode app (for example 192.168.1.20): "
echo %IP%| findstr /r "^[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*$" >nul
if errorlevel 1 echo  This is not an IP address.& pause & exit /b 1
set "RUN=npx -y -p @TOOL@"
echo.
echo  Getting LG's tool ready. The first time takes a minute.
call %RUN% ares-setup-device --remove suprasuta-tv >nul 2>nul
call %RUN% ares-setup-device --add suprasuta-tv --info "host=%IP%" --info "port=9922" --info "username=prisoner"
if errorlevel 1 goto bad
echo.
echo  Now type the passphrase: six letters or numbers at the bottom left of the Developer Mode app.
echo  Capital and small letters matter.
call %RUN% ares-novacom --device suprasuta-tv --getkey
if errorlevel 1 goto bad
echo.
rem LG's tool gives no error number when it fails, so its answer is read instead.
set "SAID=%TEMP%\suprasuta-gaze-install.txt"
echo  Installing the complete app with all pictures in 4K. It is large: this can take 5 to 10 minutes.
call %RUN% ares-install --device suprasuta-tv "suprasuta-gaze-complete.ipk" > "%SAID%" 2>&1
type "%SAID%"
findstr /i "Success" "%SAID%" >nul
if not errorlevel 1 goto good
findstr /i /c:"timed out" /c:"refused" /c:"ssh" /c:"EHOSTUNREACH" "%SAID%" >nul
if not errorlevel 1 goto bad
echo.
echo  The TV did not take the complete app, perhaps for lack of room. Trying the small one.
call %RUN% ares-install --device suprasuta-tv "suprasuta-gaze-small.ipk" > "%SAID%" 2>&1
type "%SAID%"
findstr /i "Success" "%SAID%" >nul
if errorlevel 1 goto bad
:good
call %RUN% ares-launch --device suprasuta-tv @ID@
echo.
echo  Done. Suprasuta Gaze should be opening on your TV now.
pause
exit /b 0
:bad
echo.
echo  It did not work. Check that Key Server is ON, that the IP address and the passphrase
echo  are right, and that both are on the same Wi-Fi. Then start this file again.
pause
exit /b 1
