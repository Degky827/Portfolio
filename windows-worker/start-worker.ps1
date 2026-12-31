[CmdletBinding()]
param(
    [switch]$Foreground,
    [switch]$SkipVoiceCheck
)

$ErrorActionPreference = 'Stop'

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $WorkerDir
$BackendDir = Join-Path $RepoRoot 'backend'
$EntryScript = Join-Path $BackendDir 'src\jobs\windowsVoice.worker.js'
$RuntimeDir = Join-Path $WorkerDir 'runtime'
$LogsDir = Join-Path $WorkerDir 'logs'
$LockFile = Join-Path $RuntimeDir 'worker.lock.json'
$VenvPython = Join-Path $WorkerDir '.venv\Scripts\python.exe'
$StdoutLog = Join-Path $LogsDir 'voice-worker.out.log'
$StderrLog = Join-Path $LogsDir 'voice-worker.err.log'

New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

# Check for already-running worker instance
if (Test-Path $LockFile) {
    try {
        $lock = Get-Content $LockFile -Raw | ConvertFrom-Json
        if ($lock.pid) {
            $existing = Get-Process -Id ([int]$lock.pid) -ErrorAction SilentlyContinue
            if ($existing) {
                Write-Host "Windows voice worker is already running (PID $($existing.Id))." -ForegroundColor Yellow
                exit 0
            }
        }
    } catch {
        # Ignore malformed stale lock file; worker acquisition cleans it safely
    }
}

# Prefer isolated virtual environment Python when present (no secrets modified)
if ((Test-Path $VenvPython) -and (-not $env:EDGE_TTS_PYTHON_BIN)) {
    $env:EDGE_TTS_PYTHON_BIN = $VenvPython
}
if (-not $env:WINDOWS_VOICE_WORKER_RUNTIME_DIR) {
    $env:WINDOWS_VOICE_WORKER_RUNTIME_DIR = $RuntimeDir
}

# Rotate oversized logs (> 5 MB)
foreach ($logPath in @($StdoutLog, $StderrLog)) {
    if ((Test-Path $logPath) -and ((Get-Item $logPath).Length -gt 5MB)) {
        Move-Item -Force $logPath "$logPath.bak"
    }
}

$nodeArgs = @($EntryScript)
if ($SkipVoiceCheck) {
    $nodeArgs += '--skip-voices'
}

if ($Foreground) {
    Write-Host 'Starting Windows voice worker in foreground mode...' -ForegroundColor Cyan
    Push-Location $RepoRoot
    try {
        & node @nodeArgs
        exit $LASTEXITCODE
    } finally {
        Pop-Location
    }
}

$proc = Start-Process `
    -FilePath 'node' `
    -ArgumentList $nodeArgs `
    -WorkingDirectory $RepoRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $StdoutLog `
    -RedirectStandardError $StderrLog `
    -PassThru

Start-Sleep -Seconds 2
$proc.Refresh()
if ($proc.HasExited) {
    Write-Error "Windows voice worker exited immediately (code $($proc.ExitCode)). Check $StderrLog"
    exit 1
}

Write-Host "Windows voice worker started cleanly (PID $($proc.Id))." -ForegroundColor Green
Write-Host "Logs: $StdoutLog"
