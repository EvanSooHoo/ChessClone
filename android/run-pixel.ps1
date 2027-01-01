$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = "$env:LOCALAPPDATA\Android\Sdk" }
$adb = "$sdk\platform-tools\adb.exe"
$avd = 'ChessCorner_API34'
$diagnose = $args -contains '-Diagnose'
# The emulator raises API 34 to 2560 MiB unless -lowram is supplied.
$guestMiB = 1024
$startupMiB = $guestMiB + 512

function Measure-ChessStage([string]$stage) {
    $memory = Get-CimInstance Win32_OperatingSystem
    $available = [int]($memory.FreePhysicalMemory / 1024)
    Write-Host "[$stage] Windows available RAM: $available MiB"
    if ($diagnose -and $serial -and $available -ge 768 -and $stage -notin 'Booting','Waiting for Metro') {
        & $adb -s $serial shell dumpsys meminfo -s | Select-String 'Total RAM:|Free RAM:|Used RAM:' | Out-Host
    }
    if ($serial -and $available -lt 512) {
        if ($startedHere -and ((& $adb -s $serial emu avd name) -contains $avd)) {
            & $adb -s $serial emu kill
        }
        throw "Low host RAM at $stage ($available MiB). Stopping the launch."
    }
}

function Find-ChessEmulator {
    foreach ($line in (& $adb devices)) {
        if ($line -match '^(emulator-\d+)\s+device$') {
            $id = $Matches[1]
            if ((& $adb -s $id emu avd name) -contains $avd) { return $id }
        }
    }
}

$apk = "$PSScriptRoot\app\build\outputs\apk\debug\app-debug.apk"
if (!(Test-Path -LiteralPath $apk)) { throw 'Build the debug APK once using Android Studio before launching.' }
$serial = Find-ChessEmulator
$startedHere = $false
if ($diagnose -and $serial) { throw 'For a baseline, close ChessCorner_API34 first.' }
if (!$serial) {
    if ($diagnose) { Measure-ChessStage 'Before emulator' }
    if (Get-Process -Name 'qemu-system-*' -ErrorAction SilentlyContinue) {
        throw 'Close the other emulator before starting Chess Corner.'
    }
    $os = Get-CimInstance Win32_OperatingSystem
    $freeMB = [int]($os.FreePhysicalMemory / 1024)
    if ($freeMB -lt $startupMiB -or $os.FreeVirtualMemory -lt 3MB) {
        throw "Only $freeMB MiB RAM available. This profile requires $startupMiB MiB free and 3 GiB commit headroom."
    }
    if ((Get-PSDrive C).Free -lt 8GB) {
        throw 'Free at least 8 GB on C: before booting Android.'
    }
    Write-Host "Starting $avd with -lowram, $guestMiB MiB, 2 cores and hardware OpenGL."
    $startedHere = $true
    Start-Process "$sdk\emulator\emulator.exe" -ArgumentList @(
        '-avd', $avd, '-no-boot-anim', '-cores', '2', '-lowram', '-memory', $guestMiB,
        '-no-snapshot', '-no-audio', '-gpu', 'host', '-feature', '-Vulkan'
    )
}
$deadline = (Get-Date).AddMinutes(4)
while (!$serial -or ((& $adb -s $serial shell getprop sys.boot_completed) -ne '1')) {
    if ($startedHere -and $serial) { Measure-ChessStage 'Booting' }
    if ((Get-Date) -gt $deadline) { throw "Timed out waiting for $avd" }
    Start-Sleep -Seconds 2
    $serial = Find-ChessEmulator
}
if ((& $adb -s $serial shell getprop ro.build.version.sdk) -ne '34') {
    throw "Expected Android 14 (API 34) on $avd."
}
if ($diagnose) { Start-Sleep -Seconds 10 }
Measure-ChessStage 'Android idle'
if ($diagnose) {
    & $adb -s $serial shell am start -W -a android.settings.SETTINGS
    if ($LASTEXITCODE) { throw 'Android Settings failed to launch.' }
    Start-Sleep -Seconds 5
    $focus = & $adb -s $serial shell dumpsys activity activities | Select-String 'topResumedActivity|mResumedActivity'
    if (!($focus -match 'com.android.settings')) { throw 'Settings failed to reach the foreground.' }
    Measure-ChessStage 'Settings foreground'
    & $adb -s $serial shell input keyevent KEYCODE_HOME
    & $adb -s $serial shell df -h /data
}
$package = 'com.evansoohoo.chesscorner'
$installed = & $adb -s $serial shell pm path $package | Select-Object -First 1
$reuse = $false
if ($installed -match '^package:(/data/app/[A-Za-z0-9._/+=~-]+/base\.apk)$') {
    $remoteHash = & $adb -s $serial shell sha256sum $Matches[1]
    $reuse = ($LASTEXITCODE -eq 0 -and ($remoteHash -split '\s+')[0] -eq (Get-FileHash -LiteralPath $apk).Hash)
}
if ($reuse) {
    Write-Host 'Identical APK already installed. Skipping transfer.'
} else {
    Write-Host "Installing $apk on $serial"
    & $adb -s $serial install --no-streaming -r $apk
    if ($LASTEXITCODE) {
        $reason = & $adb -s $serial logcat -d -t 200 -s PackageManager PackageInstaller installd | Select-Object -Last 12
        throw "APK install failed on $avd. Package manager log: $($reason -join ' ')"
    }
}
Measure-ChessStage 'APK ready, before Metro'

function Test-ChessMetro {
    try {
        $response = & curl.exe --fail --silent --show-error --max-time 3 'http://127.0.0.1:8082/status'
        return ($LASTEXITCODE -eq 0) -and ([string]$response -match 'packager-status:running')
    } catch { return $false }
}

if (!(Test-ChessMetro)) {
    Start-Process cmd.exe -ArgumentList '/k node_modules\.bin\expo.cmd start --dev-client --localhost --port 8082 --max-workers 1' -WorkingDirectory (Get-Location).Path
    $deadline = (Get-Date).AddSeconds(90)
    while (!(Test-ChessMetro)) {
        if ($startedHere) { Measure-ChessStage 'Waiting for Metro' }
        if ((Get-Date) -gt $deadline) { throw 'Metro did not start. Check the Expo window.' }
        Start-Sleep -Seconds 2
    }
}
& $adb -s $serial reverse tcp:8082 tcp:8082
if ($LASTEXITCODE) { throw 'Could not connect the emulator to Metro.' }
& $adb -s $serial shell am start -W -a android.intent.action.VIEW -d 'exp+chess-corner-native://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8082' -p com.evansoohoo.chesscorner
if ($LASTEXITCODE) { throw 'Could not launch Chess Corner.' }
if ($diagnose) {
    foreach ($seconds in 10, 30, 60) {
        Start-Sleep -Seconds $seconds
        Measure-ChessStage "Chess Corner after another $seconds seconds"
        $focus = & $adb -s $serial shell dumpsys activity activities | Select-String 'topResumedActivity|mResumedActivity'
        if (!($focus -match 'com.evansoohoo.chesscorner')) { throw "Chess Corner lost foreground: $focus" }
    }
}
