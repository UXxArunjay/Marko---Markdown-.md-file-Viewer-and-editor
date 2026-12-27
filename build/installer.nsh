; Force-close a running Marko (and its child processes) before install,
; update or uninstall, so setup never loops on "Marko cannot be closed".
!macro customCheckAppRunning
  DetailPrint "Closing Marko if it is running..."
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 1500
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 500

  ; Back up user data (settings, assistant config, recent files) before the
  ; old version is removed, so nothing is lost during update/reinstall.
  DetailPrint "Backing up your Marko settings..."
  nsExec::Exec 'cmd /c rmdir /s /q "%LOCALAPPDATA%\marko-userdata-backup"'
  Pop $0
  nsExec::Exec 'cmd /c xcopy "%APPDATA%\marko-markdown-editor" "%LOCALAPPDATA%\marko-userdata-backup\" /E /I /H /Y /Q'
  Pop $0
!macroend

; If the old version's own uninstaller fails (old builds could not close a
; running app, or lacked admin rights), do not stop. The new files are
; installed over the old ones and the uninstall entry is rewritten.
!macro customUnInstallCheck
  ${if} $R0 != 0
    DetailPrint "Old uninstaller returned $R0. Continuing with install over it."
    nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
    Pop $0
  ${endif}
  ClearErrors
!macroend

!macro customUnInstallCheckCurrentUser
  ${if} $R0 != 0
    DetailPrint "Old per-user uninstaller returned $R0. Continuing with install."
  ${endif}
  ClearErrors
!macroend

!macro customInstall
  ; Restore the backed-up user data after the new version is installed.
  DetailPrint "Restoring your Marko settings..."
    nsExec::Exec 'cmd /c xcopy "%LOCALAPPDATA%\marko-userdata-backup" "%APPDATA%\marko-markdown-editor\" /E /I /H /Y /Q'
    Pop $0
    nsExec::Exec 'cmd /c rmdir /s /q "%LOCALAPPDATA%\marko-userdata-backup"'

  DetailPrint "Registering Marko File Associations and Open With capabilities..."

  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe" "" "Marko - Markdown Viewer and Editor"
  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe" "FriendlyAppName" "Marko"
  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe" "ApplicationDescription" "Universal Markdown Viewer and Editor"
  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe\DefaultIcon" "" "$appExe,0"
  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe\shell\open\command" "" '"$appExe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe\SupportedTypes" ".md" ""
  WriteRegStr HKCU "Software\Classes\Applications\Marko.exe\SupportedTypes" ".markdown" ""

  WriteRegStr HKCU "Software\Classes\Marko.md" "" "Markdown Document"
  WriteRegStr HKCU "Software\Classes\Marko.md" "FriendlyTypeName" "Markdown Document"
  WriteRegStr HKCU "Software\Classes\Marko.md\DefaultIcon" "" "$appExe,0"
  WriteRegStr HKCU "Software\Classes\Marko.md\shell\open\command" "" '"$appExe" "%1"'

  WriteRegStr HKCU "Software\Classes\.md\OpenWithProgids" "Marko.md" ""
  WriteRegStr HKCU "Software\Classes\.markdown\OpenWithProgids" "Marko.md" ""
  WriteRegStr HKCU "Software\Classes\.md\OpenWithList\Marko.exe" "" ""
  WriteRegStr HKCU "Software\Classes\.markdown\OpenWithList\Marko.exe" "" ""

  WriteRegStr HKCU "Software\Marko\Capabilities" "ApplicationName" "Marko"
  WriteRegStr HKCU "Software\Marko\Capabilities" "ApplicationDescription" "Universal Markdown Viewer and Editor"
  WriteRegStr HKCU "Software\Marko\Capabilities\FileAssociations" ".md" "Marko.md"
  WriteRegStr HKCU "Software\Marko\Capabilities\FileAssociations" ".markdown" "Marko.md"
  WriteRegStr HKCU "Software\RegisteredApplications" "Marko" "Software\Marko\Capabilities"

  ; Notify Windows shell of association changes
  System::Call 'Shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\Applications\Marko.exe"
  DeleteRegKey HKCU "Software\Classes\Marko.md"
  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "Marko.md"
  DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "Marko.md"
  DeleteRegKey HKCU "Software\Classes\.md\OpenWithList\Marko.exe"
  DeleteRegKey HKCU "Software\Classes\.markdown\OpenWithList\Marko.exe"
  DeleteRegKey HKCU "Software\Marko"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Marko"

  System::Call 'Shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
