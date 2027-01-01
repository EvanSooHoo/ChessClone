$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Chess Corner - Android 14 diagnostic'
$deadline = (Get-Date).AddMinutes(10)
Write-Host 'Chess Corner - Android 14 diagnostic' -ForegroundColor Cyan
Write-Host 'Save your work and exit Android Studio. Close this window to cancel.'
Write-Host "This attempt expires at $($deadline.ToString('T'))."
$log = Join-Path $env:TEMP 'ChessCorner-API34-diagnostic.log'
Write-Host "Results: $log"
Start-Transcript -Path $log -Force | Out-Null
try {
    while (Get-Process -Name studio64 -ErrorAction SilentlyContinue) {
        if ((Get-Date) -ge $deadline) { throw 'Timed out waiting for Studio. Android was not started.' }
        Start-Sleep -Seconds 3
    }
    Write-Host 'Studio is closed. Waiting for memory to settle...'
    Start-Sleep -Seconds 10
    $free = [int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024)
    Write-Host "Available RAM after Studio exit: $free MiB"
    if ($free -lt 3072) { throw 'Below the diagnostic margin of 3072 MiB. Android was not started.' }
    if (Get-Process -Name studio64 -ErrorAction SilentlyContinue) { throw 'Studio reopened. Stopping.' }
    & "$PSScriptRoot\run-pixel.ps1" -Diagnose
    Write-Host 'Foreground checks passed. Check the emulator for the chessboard.' -ForegroundColor Green
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host "Stopped at $($_.InvocationInfo.ScriptName) line $($_.InvocationInfo.ScriptLineNumber)"
    exit 1
} finally {
    Stop-Transcript | Out-Null
}
