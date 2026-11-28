' piDMX for Windows: starts the engine in the background (no black window) and opens it like an app.
'   piDMX.vbs              start (if needed) and open the window
'   piDMX.vbs /background  only start it (used by "Start piDMX when Windows starts")
Option Explicit
Dim sh, fso, dir, url, i, ok, background
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://localhost:8080/"
background = (WScript.Arguments.Count > 0)

Function Up()
  On Error Resume Next
  Dim x : Set x = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  x.setTimeouts 500, 500, 1000, 1000
  x.Open "GET", url & "api/health", False
  x.Send
  Up = (Err.Number = 0 And x.Status = 200)
End Function

If Not Up() Then
  ' the launcher keeps piDMX running, installs updates and goes back to the old version if one fails
  sh.Run """" & dir & "\runtime\node.exe"" """ & dir & "\launcher.mjs"" --log --port 8080", 0, False
  ok = False
  For i = 1 To 40
    WScript.Sleep 500
    If Up() Then ok = True : Exit For
  Next
  If Not ok And Not background Then
    MsgBox "piDMX did not start. The log is in " & dir & "\logs", vbExclamation, "piDMX"
    WScript.Quit 1
  End If
End If

If Not background Then
  ' open as its own window (Edge app mode), or in the normal browser if Edge is missing
  On Error Resume Next
  sh.Run "msedge --app=" & url & " --window-size=1400,900", 1, False
  If Err.Number <> 0 Then Err.Clear : sh.Run url, 1, False
End If
