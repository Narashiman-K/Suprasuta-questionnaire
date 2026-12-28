; Updating or removing the app while it is open: it is asked to save and close by itself, so no "please close the app" box appears.
; If it has not closed after about seven seconds, Windows closes it. Every step of learning is saved as it happens.
!macro customCheckAppRunning
  ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    nsExec::Exec `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit`
    Pop $0
    nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -Command "for ($$i = 0; $$i -lt 48; $$i++) { $$p = @(Get-Process -Name '${PRODUCT_FILENAME}' -ErrorAction SilentlyContinue); if (-not $$p) { exit 0 }; if ($$i -ge 28) { $$p | Stop-Process -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 250 }"`
    Pop $0
  ${endIf}
!macroend

; Removing the app also removes "start with Windows". An update keeps it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
  ${endIf}
!macroend
