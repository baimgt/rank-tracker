$ErrorActionPreference = "Stop"
$root = Join-Path $env:TEMP ('RankCast-OBS-' + [guid]::NewGuid())
$bin = Join-Path $root 'bin\64bit'
$cfg = Join-Path $root 'config\obs-studio'
$scenes = Join-Path $cfg 'basic\scenes'
$profile = Join-Path $cfg 'basic\profiles\RankCast'
$utf = New-Object System.Text.UTF8Encoding($false)
New-Item -ItemType Directory -Path $scenes,$profile | Out-Null
foreach ($dir in @('bin','data','obs-plugins')) {
 Copy-Item -LiteralPath (Join-Path 'C:\Program Files\obs-studio' $dir) -Destination $root -Recurse
}
$config = @"
[General]
FirstRun=false
LicenseAccepted=true
AutoUpdate=false
LastVersion=537002240
Pre19Defaults=false
[Basic]
Profile=RankCast
ProfileDir=RankCast
SceneCollection=RankCast
SceneCollectionFile=RankCast
ConfigOnNewProfile=false
[BasicWindow]
PreviewEnabled=true
"@
foreach ($filename in @('global.ini','user.ini')) { [IO.File]::WriteAllText((Join-Path $cfg $filename),$config,$utf) }
[IO.File]::WriteAllText((Join-Path $profile 'basic.ini'),"[General]`nName=RankCast`n[Video]`nBaseCX=640`nBaseCY=340`nOutputCX=640`nOutputCY=340`nFPSCommon=60`n",$utf)
$scene = @'
{"name":"RankCast","current_scene":"Test","current_program_scene":"Test","scene_order":[{"name":"Test"}],"sources":[{"name":"Test","id":"scene","versioned_id":"scene","settings":{"items":[{"name":"HUD","visible":true,"id":1,"pos":{"x":0,"y":0},"scale":{"x":1,"y":1}}]}},{"name":"HUD","id":"browser_source","versioned_id":"browser_source","settings":{"url":"http://127.0.0.1:3197/overlay/demo","width":640,"height":340,"fps":60,"fps_custom":true,"shutdown":false}}]}
'@
[IO.File]::WriteAllText((Join-Path $scenes 'RankCast.json'),$scene,$utf)
$hostLog = Join-Path $root 'metrics.txt'
$hostProcess = Start-Process -FilePath node.exe -ArgumentList '--import tsx tests/obs.ts' -RedirectStandardOutput $hostLog -RedirectStandardError (Join-Path $root 'host.log') -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 2
$obs = Start-Process -FilePath (Join-Path $bin 'obs64.exe') -WorkingDirectory $bin -ArgumentList '--portable --multi --disable-updater --profile RankCast --collection RankCast --scene Test' -WindowStyle Hidden -PassThru
try {
 Start-Sleep -Seconds 21
 Get-Content -LiteralPath $hostLog
 Get-Content -LiteralPath (Join-Path $root 'host.log')
 Get-ChildItem (Join-Path $cfg 'logs') | ForEach-Object {Get-Content $_.FullName | Select-String 'HUD|browser_source|RankCast|portable|fps:|CPU Name|Failed to initialize'}
 Write-Output $root
} finally {
 if (!$obs.HasExited) {
  [void]$obs.CloseMainWindow()
  if (!$obs.WaitForExit(4000)) {Stop-Process -Id $obs.Id}
 }
 if (!$hostProcess.HasExited) {Stop-Process -Id $hostProcess.Id}
}
