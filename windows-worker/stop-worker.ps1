[CmdletBinding()]
param(
    [int]$TimeoutSeconds = 12
)

$ErrorActionPreference = 'Stop'

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $WorkerDir 'runtime'
$LockFile = Join-Path $RuntimeDir 'worker.lock.json'
$StopFile = Join-Path $RuntimeDir 'worker.stop'

if (-not (Test-Path $LockFile)) {
    Remove-Item -Force $StopFile -ErrorAction SilentlyContinue
    Write-Host 'No active worker lock file found. Worker is not running.' -ForegroundColor Yellow
    exit 0
}

try {
    $lock = Get-Content $LockFile -Raw | ConvertFrom-Json
    $targetPid = [int]$lock.pid
} catch {
    Remove-Item -Force $LockFile -ErrorAction SilentlyContinue
    Remove-Item -Force $StopFile -ErrorAction SilentlyContinue
    Write-Host 'Removed unreadable stale lock file.' -ForegroundColor Yellow
    exit 0
}

$proc = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
if (-not $proc) {
    Remove-Item -Force $LockFile -ErrorAction SilentlyContinue
    Remove-Item -Force $StopFile -ErrorAction SilentlyContinue
    Write-Host "Worker PID $targetPid is no longer running. Cleaned stale lock file." -ForegroundColor Yellow
    exit 0
}

Write-Host "Stopping Windows voice worker (PID $targetPid) gracefully..." -ForegroundColor Cyan

# Signal the Node worker to drain in-flight jobs, disconnect MongoDB, and exit cleanly
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
Set-Content -Path $StopFile -Value (Get-Date).ToString('o') -Encoding UTF8

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 300
    $stillRunning = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
    if (-not $stillRunning) {
        Remove-Item -Force $LockFile -ErrorAction SilentlyContinue
        Remove-Item -Force $StopFile -ErrorAction SilentlyContinue
        Write-Host 'Windows voice worker stopped cleanly.' -ForegroundColor Green
        exit 0
    }
}

Write-Warning "Worker PID $targetPid did not exit within $TimeoutSeconds seconds. Forcing termination..."
Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue
Remove-Item -Force $LockFile -ErrorAction SilentlyContinue
Remove-Item -Force $StopFile -ErrorAction SilentlyContinue
Write-Host 'Windows voice worker stopped.' -ForegroundColor Yellow
