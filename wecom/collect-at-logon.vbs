' Noma: silent board/WeChat collection, invoked by Task Scheduler.
' Launches cmd.exe explicitly (avoids the "Open File - Security Warning"
' dialog that ShellExecute shows for .bat files), hidden window, no wait.
Option Explicit
Dim sh, self, dir, bat
Set sh = CreateObject("WScript.Shell")
self = WScript.ScriptFullName
dir = Left(self, InStrRev(self, "\"))
bat = dir & "run_collect.bat"
sh.CurrentDirectory = dir
sh.Run "cmd.exe /c """ & bat & """", 0, False
