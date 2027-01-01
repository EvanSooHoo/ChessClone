$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdk 'platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { throw "Android Debug Bridge not found: $adb" }

# Pick exactly one connected physical Pixel 10. Ignore all emulator transports.
$pixel10 = @()
foreach ($line in (& $adb devices -l)) {
    if ($line -match '^(\S+)\s+device(?:\s|$)' -and $Matches[1] -notmatch '^emulator-') {
        $serial = $Matches[1]
        $model = (& $adb -s $serial shell getprop ro.product.model).Trim()
        if ($model -eq 'Pixel 10') { $pixel10 += $serial }
    }
}
if ($pixel10.Count -ne 1) { throw "Expected exactly one connected physical Pixel 10; found $($pixel10.Count). No app was installed." }
$serial = $pixel10[0]
$basePackage = 'com.evansoohoo.chesscorner'
$devPackage = "$basePackage.dev"
Write-Host "Target: physical Pixel 10 ($serial)"
Write-Host "Install target: $devPackage (the existing $basePackage package is not modified)"

function Get-MetroResponse {
    try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:8082/status' } catch { $null }
}

$metro = Get-MetroResponse
if ($metro) {
    $metroRoot = [System.Uri]::UnescapeDataString([string]$metro.Headers['X-React-Native-Project-Root'])
    $metroStatus = [System.Text.Encoding]::UTF8.GetString([byte[]]$metro.Content).Trim()
    if ($metroStatus -ne 'packager-status:running' -or $metroRoot.TrimEnd('\') -ine $projectRoot.TrimEnd('\')) {
        throw "Port 8082 is serving a different project. I will not stop or replace that server."
    }
} else {
    $node = (Get-Command node -ErrorAction Stop).Source
    $expoCli = Join-Path $projectRoot 'node_modules\expo\bin\cli'
    if (-not (Test-Path -LiteralPath $expoCli)) { throw "Expo CLI not found: $expoCli" }
    $logRoot = Join-Path $PSScriptRoot 'build'
    New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
    $stdoutLog = Join-Path $logRoot 'metro-pixel10.stdout.log'
    $stderrLog = Join-Path $logRoot 'metro-pixel10.stderr.log'
    $metroProcess = Start-Process -FilePath $node -ArgumentList @($expoCli, 'start', '--dev-client', '--localhost', '--port', '8082', '--max-workers', '1') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
    Write-Host "Starting this project's Metro server on port 8082 (PID $($metroProcess.Id))."
    $deadline = (Get-Date).AddSeconds(90)
    do {
        Start-Sleep -Seconds 2
        $metro = Get-MetroResponse
        if ($metro) {
            $metroRoot = [System.Uri]::UnescapeDataString([string]$metro.Headers['X-React-Native-Project-Root'])
            $metroStatus = [System.Text.Encoding]::UTF8.GetString([byte[]]$metro.Content).Trim()
            if ($metroStatus -eq 'packager-status:running' -and $metroRoot.TrimEnd('\') -ieq $projectRoot.TrimEnd('\')) { break }
            throw 'Port 8082 became occupied by a different project. No app was installed.'
        }
        if ((Get-Date) -ge $deadline) { throw "Metro did not become ready. Logs: $stdoutLog and $stderrLog" }
    } while ($true)
}

$originalInstalled = & $adb -s $serial shell pm path $basePackage
if ($LASTEXITCODE -ne 0 -or -not ($originalInstalled -match 'package:')) {
    throw "The existing $basePackage app was not found on this Pixel. No app was installed."
}
$originalTimesBefore = @(& $adb -s $serial shell dumpsys package $basePackage | Select-String '^\s+(firstInstallTime|lastUpdateTime)=')

Push-Location $PSScriptRoot
try {
    & .\gradlew.bat :app:assembleDebug --no-daemon -PreactNativeArchitectures=arm64-v8a
    if ($LASTEXITCODE -ne 0) { throw 'Gradle failed to build the Pixel arm64 debug app.' }
} finally {
    Pop-Location
}

$apk = Join-Path $PSScriptRoot 'app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path -LiteralPath $apk)) { throw "Debug APK not found: $apk" }
$aapt = Get-ChildItem (Join-Path $sdk 'build-tools') -Filter aapt.exe -Recurse -File | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
if (-not $aapt) { throw 'Android build-tools aapt.exe was not found.' }
$packageLine = (& $aapt dump badging $apk | Select-String '^package:' | Select-Object -First 1).ToString()
if ($packageLine -notmatch "name='$([regex]::Escape($devPackage))'") { throw "Refusing to install unexpected APK identity: $packageLine" }

$devInstalled = & $adb -s $serial shell pm list packages $devPackage
if ($devInstalled -notmatch "package:$([regex]::Escape($devPackage))") {
    & $adb -s $serial install $apk
} else {
    & $adb -s $serial install -r --no-streaming $apk
}
if ($LASTEXITCODE -ne 0) { throw "Install failed for $devPackage." }

& $adb -s $serial reverse tcp:8082 tcp:8082
if ($LASTEXITCODE -ne 0) { throw 'Could not forward the Metro port over USB.' }
$devUrl = 'exp+chess-corner-native://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8082'
& $adb -s $serial shell am start -W -a android.intent.action.VIEW -d $devUrl -p $devPackage
if ($LASTEXITCODE -ne 0) { throw "Could not launch $devPackage." }

$deadline = (Get-Date).AddSeconds(30)
do {
    Start-Sleep -Seconds 2
    $focusLine = & $adb -s $serial shell dumpsys activity activities | Select-String 'topResumedActivity' | Select-Object -First 1
    $focus = [string]$focusLine
    if ($focus -match [regex]::Escape($devPackage)) { break }
} while ((Get-Date) -lt $deadline)
if ($focus -notmatch [regex]::Escape($devPackage)) { throw "The dev app did not reach the foreground. Current activity: $focus" }

$originalTimesAfter = @(& $adb -s $serial shell dumpsys package $basePackage | Select-String '^\s+(firstInstallTime|lastUpdateTime)=')
if (($originalTimesBefore -join [Environment]::NewLine) -ne ($originalTimesAfter -join [Environment]::NewLine)) {
    throw "The original app's install timestamps changed unexpectedly. Before: $originalTimesBefore After: $originalTimesAfter"
}
Write-Host "Launched $devPackage on the physical Pixel 10. Original package timestamps are unchanged."
