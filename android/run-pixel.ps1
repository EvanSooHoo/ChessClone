$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = "$env:LOCALAPPDATA\Android\Sdk" }
$adb = "$sdk\platform-tools\adb.exe"
$avd = 'Pixel_10_PLS'

function Find-ChessEmulator {
    foreach ($line in (& $adb devices)) {
        if ($line -match '^(emulator-\d+)\s+device$') {
            $id = $Matches[1]
            if ((& $adb -s $id emu avd name) -contains $avd) { return $id }
        }
    }
}

$serial = Find-ChessEmulator
if (!$serial) {
    Write-Host "Starting $avd with 1536 MB and 2 CPU cores..."
    Start-Process "$sdk\emulator\emulator.exe" -ArgumentList @(
        '-avd', $avd, '-no-boot-anim', '-cores', '2', '-memory', '1536',
        '-no-snapshot', '-gpu', 'host'
    )
}
$deadline = (Get-Date).AddMinutes(4)
while (!$serial -or ((& $adb -s $serial shell getprop sys.boot_completed) -ne '1')) {
    if ((Get-Date) -gt $deadline) { throw "Timed out waiting for $avd" }
    Start-Sleep -Seconds 2
    $serial = Find-ChessEmulator
}
& $adb -s $serial install -r "$PSScriptRoot\app\build\outputs\apk\debug\app-debug.apk"
if ($LASTEXITCODE) { throw 'Could not install Chess Corner.' }

function Test-ChessMetro {
    try {
        $response = & curl.exe --fail --silent --show-error --max-time 3 'http://127.0.0.1:8081/status'
        return ($LASTEXITCODE -eq 0) -and ([string]$response -match 'packager-status:running')
    } catch { return $false }
}

if (!(Test-ChessMetro)) {
    Start-Process cmd.exe -ArgumentList '/k node_modules\.bin\expo.cmd start --dev-client --localhost --port 8081 --max-workers 1' -WorkingDirectory (Get-Location).Path
    $deadline = (Get-Date).AddSeconds(90)
    while (!(Test-ChessMetro)) {
        if ((Get-Date) -gt $deadline) { throw 'Metro did not start. Check the Expo window.' }
        Start-Sleep -Seconds 2
    }
}
& $adb -s $serial reverse tcp:8081 tcp:8081
if ($LASTEXITCODE) { throw 'Could not connect the emulator to Metro.' }
& $adb -s $serial shell am start -W -a android.intent.action.VIEW -d 'exp+chess-corner-native://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081' -p com.evansoohoo.chesscorner
if ($LASTEXITCODE) { throw 'Could not launch Chess Corner.' }
