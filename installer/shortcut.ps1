param([string]$Target)
$wsh = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Startup'))) {
  $link = $wsh.CreateShortcut((Join-Path $dir 'NormaAgent.lnk'))
  $link.TargetPath = Join-Path $Target 'runtime\node\node.exe'
  $link.Arguments = '"' + (Join-Path $Target 'start.mjs') + '"'
  $link.WorkingDirectory = $Target
  $link.WindowStyle = 7
  $link.Save()
}
$info = Get-Content -LiteralPath (Join-Path $Target 'install-info.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$web = $wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Norma.url'))
$web.TargetPath = $info.server
$web.Save()
