[CmdletBinding()]
param(
    [switch]$SkipVoices
)

$ErrorActionPreference = 'Stop'

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $WorkerDir
$BackendDir = Join-Path $RepoRoot 'backend'
$EntryScript = Join-Path $BackendDir 'src\jobs\windowsVoice.worker.js'
$RuntimeDir = Join-Path $WorkerDir 'runtime'
$VenvPython = Join-Path $WorkerDir '.venv\Scripts\python.exe'

if ((Test-Path $VenvPython) -and (-not $env:EDGE_TTS_PYTHON_BIN)) {
    $env:EDGE_TTS_PYTHON_BIN = $VenvPython
}
if (-not $env:WINDOWS_VOICE_WORKER_RUNTIME_DIR) {
    $env:WINDOWS_VOICE_WORKER_RUNTIME_DIR = $RuntimeDir
}

$argsList = @($EntryScript, '--health')
if ($SkipVoices) {
    $argsList += '--skip-voices'
}

Push-Location $RepoRoot
try {
    & node @argsList
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
