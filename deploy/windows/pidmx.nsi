; piDMX Windows installer (NSIS). Built by tools/make-windows-installer.mjs:
;   makensis -DVERSION=0.3.0 -DSTAGE=<folder with node.exe and app\> deploy/windows/pidmx.nsi
; Installs for the current user (no admin needed), so piDMX can update itself later.
; The show and settings live in %USERPROFILE%\.pidmx and are kept when piDMX is updated or removed.

Unicode true
!include "MUI2.nsh"
!ifndef VERSION
  !error "Pass -DVERSION=x.y.z"
!endif
!ifndef STAGE
  !error "Pass -DSTAGE=folder"
!endif
!ifndef OUTFILE
  !define OUTFILE "piDMX-Setup-${VERSION}.exe"
!endif

Name "piDMX ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\piDMX"
InstallDirRegKey HKCU "Software\piDMX" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "piDMX ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "piDMX"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "piDMX lighting controller installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "piDMX"

!define MUI_ICON "pidmx.ico"
!define MUI_UNICON "pidmx.ico"
!define MUI_WELCOMEPAGE_TEXT "This installs piDMX ${VERSION}, the lighting controller.$\r$\n$\r$\npiDMX runs on this PC with no internet needed. Phones on the same Wi-Fi can open it too.$\r$\n$\r$\nIt checks for updates by itself and only installs them when you say so (or when the lights are idle)."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION OpenPiDMX
!define MUI_FINISHPAGE_RUN_TEXT "Open piDMX now"
!define MUI_FINISHPAGE_TEXT "piDMX is installed. Open it from the Start menu.$\r$\n$\r$\nThe first time, Windows may ask whether piDMX can use the network: allow it on private networks so phones can connect."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function OpenPiDMX
  Exec '"$SYSDIR\wscript.exe" "$INSTDIR\piDMX.vbs"'
FunctionEnd

Section "piDMX" SecMain
  SectionIn RO
  ; stop a running copy so its files can be replaced
  IfFileExists "$INSTDIR\stop-pidmx.ps1" 0 +2
    nsExec::Exec 'powershell -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\stop-pidmx.ps1"'
  SetOutPath "$INSTDIR\runtime"
  File "${STAGE}\node.exe"
  SetOutPath "$INSTDIR"
  File "pidmx.ico"
  File "piDMX.vbs"
  File "stop-pidmx.ps1"
  File "${STAGE}\app\launcher.mjs"
  ; the launcher picks the newest installed version when state.json is missing
  Delete "$INSTDIR\state.json"
  RMDir /r "$INSTDIR\versions\${VERSION}"
  SetOutPath "$INSTDIR\versions\${VERSION}"
  File /r "${STAGE}\app\*.*"
  SetOutPath "$INSTDIR"

  CreateDirectory "$SMPROGRAMS\piDMX"
  CreateShortcut "$SMPROGRAMS\piDMX\piDMX.lnk" "$SYSDIR\wscript.exe" '"$INSTDIR\piDMX.vbs"' "$INSTDIR\pidmx.ico" 0
  CreateShortcut "$SMPROGRAMS\piDMX\Stop piDMX.lnk" "powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\stop-pidmx.ps1"' "$INSTDIR\pidmx.ico" 0
  CreateShortcut "$SMPROGRAMS\piDMX\Uninstall piDMX.lnk" "$INSTDIR\Uninstall piDMX.exe"

  WriteRegStr HKCU "Software\piDMX" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "DisplayName" "piDMX"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "Publisher" "piDMX"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "DisplayIcon" "$INSTDIR\pidmx.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "UninstallString" '"$INSTDIR\Uninstall piDMX.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX" "NoRepair" 1
  WriteUninstaller "$INSTDIR\Uninstall piDMX.exe"
SectionEnd

Section "Desktop shortcut" SecDesktop
  CreateShortcut "$DESKTOP\piDMX.lnk" "$SYSDIR\wscript.exe" '"$INSTDIR\piDMX.vbs"' "$INSTDIR\pidmx.ico" 0
SectionEnd

Section "Start piDMX when Windows starts (keeps the lights running)" SecStartup
  CreateShortcut "$SMSTARTUP\piDMX.lnk" "$SYSDIR\wscript.exe" '"$INSTDIR\piDMX.vbs" /background' "$INSTDIR\pidmx.ico" 0
SectionEnd

Section "Uninstall"
  nsExec::Exec 'powershell -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\stop-pidmx.ps1"'
  Delete "$DESKTOP\piDMX.lnk"
  Delete "$SMSTARTUP\piDMX.lnk"
  RMDir /r "$SMPROGRAMS\piDMX"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\piDMX"
  DeleteRegKey HKCU "Software\piDMX"
SectionEnd
