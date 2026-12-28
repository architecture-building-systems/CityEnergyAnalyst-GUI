# Temporary: checks the packaged installer on a machine with the old CityEnergyAnalyst layout
$ErrorActionPreference = 'Stop'
$setup = (Get-ChildItem out -Filter '*Setup*.exe' | Select-Object -First 1).FullName
$exe = 'CEA-4 Desktop.exe'
$old = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'CityEnergyAnalyst'
$standalone = "$env:LOCALAPPDATA\Programs"
$envDir = "$env:LOCALAPPDATA\cea-env"

function Check($ok, $what) {
    if (-not $ok) { throw "FAILED: $what" }
    Write-Host "ok: $what"
}
function Wait-Until($condition) {
    foreach ($i in 1..60) { if (& $condition) { return $true }; Start-Sleep 1 }
    return $false
}
function Install($arguments) {
    $process = Start-Process $setup $arguments -Wait -PassThru
    Check ($process.ExitCode -eq 0) "installer ran ($arguments)"
}
function Find-Standalone { @(Get-ChildItem $standalone -Recurse -Filter $exe -ErrorAction SilentlyContinue) }

# As the old CityEnergyAnalyst installer did it
Install "/CEABUNDLE /S /D=$old\app"
Check (Test-Path "$old\app\$exe") 'old layout: app is in the "app" folder'

# As someone does who downloads the new installer
Install '/S'
Check (Test-Path "$old\app\$exe") 'new installer updates the app where it is'
Check ((Find-Standalone).Count -eq 0) 'new installer makes no second copy'

New-Item "$envDir\x" -ItemType File -Force | Out-Null
New-Item "$old\My project\zone.shp" -ItemType File -Force | Out-Null
Start-Process "$old\app\Uninstall CEA-4 Desktop.exe" '/S' -Wait
Check (Wait-Until { -not (Test-Path "$old\app\$exe") }) 'silent uninstall removes the app'
Check (Test-Path "$envDir\x") 'silent uninstall keeps the environment'
Check (Test-Path "$old\My project\zone.shp") 'uninstall keeps projects'

# On a machine that never had CEA
Install '/S'
$installed = Find-Standalone
Check ($installed.Count -eq 1) "fresh install is per user: $($installed.FullName)"
$link = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter 'CEA*.lnk'
Check ($null -ne $link) "fresh install has a Start menu shortcut: $($link.Name)"

Start-Process "$($installed.DirectoryName)\Uninstall CEA-4 Desktop.exe" '/S --delete-app-data' -Wait
Check (Wait-Until { (Find-Standalone).Count -eq 0 }) 'uninstall removes the app'
Check (Wait-Until { -not (Test-Path $envDir) }) '--delete-app-data removes the environment'
Write-Host 'PASSED'
exit 0
