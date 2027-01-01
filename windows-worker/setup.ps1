[CmdletBinding()]
param(
    [switch]$SkipNpmInstall,
    [switch]$RegisterStartupTask,
    [ValidateSet('AtLogOn', 'AtStartup')]
    [string]$TriggerMode = 'AtLogOn'
)

$ErrorActionPreference = 'Stop'

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $WorkerDir
$BackendDir = Join-Path $RepoRoot 'backend'
$VenvDir = Join-Path $WorkerDir '.venv'
$VenvPython = Join-Path $VenvDir 'Scripts\python.exe'
$RequirementsPath = Join-Path $WorkerDir 'requirements.txt'
$RuntimeDir = Join-Path $WorkerDir 'runtime'
$LogsDir = Join-Path $WorkerDir 'logs'
$BackendEnvPath = Join-Path $BackendDir '.env'

Write-Host '=== Windows 11 Voice Worker Setup ===' -ForegroundColor Cyan

# 1. Verify Node.js
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    throw 'Node.js >= 18 is required. Install Node.js LTS from https://nodejs.org/ and re-run setup.ps1.'
}
$nodeVersion = (& node -v).Trim()
Write-Host "[OK] Node.js found: $nodeVersion" -ForegroundColor Green

# 2. Verify Python
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    throw 'Python >= 3.10 is required. Install Python 3.12+ and re-run setup.ps1.'
}
$pythonVersion = (& python --version 2>&1).ToString().Trim()
Write-Host "[OK] Python found: $pythonVersion" -ForegroundColor Green

# 3. Create / update isolated virtual environment
if (-not (Test-Path $VenvPython)) {
    Write-Host "Creating Python virtual environment in $VenvDir..." -ForegroundColor Yellow
    & python -m venv $VenvDir
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create Python virtual environment.' }
}

Write-Host 'Installing Python requirements (edge-tts)...' -ForegroundColor Yellow
& $VenvPython -m pip install --upgrade pip --quiet
& $VenvPython -m pip install -r $RequirementsPath
if ($LASTEXITCODE -ne 0) { throw 'Failed to install Python packages from requirements.txt.' }

# 4. Verify English and Amharic voices at runtime
Write-Host 'Verifying English & Amharic Edge TTS voices...' -ForegroundColor Yellow
$voicesOutput = & $VenvPython -m edge_tts --list-voices 2>&1 | Out-String
if ($LASTEXITCODE -ne 0) {
    throw 'Failed to query Edge TTS voices. Verify internet connectivity and retry.'
}

$expectedVoices = @('en-US-AriaNeural', 'en-US-GuyNeural', 'am-ET-MekdesNeural', 'am-ET-AmehaNeural')
foreach ($voice in $expectedVoices) {
    if ($voicesOutput -match [regex]::Escape($voice)) {
        Write-Host "  [OK] Voice available: $voice" -ForegroundColor Green
    } else {
        Write-Warning "Voice $voice was not listed by Edge TTS right now."
    }
}

# 5. Install backend Node dependencies if missing
if (-not $SkipNpmInstall -and -not (Test-Path (Join-Path $BackendDir 'node_modules'))) {
    Write-Host 'Installing backend Node.js dependencies...' -ForegroundColor Yellow
    & npm --prefix $BackendDir ci
    if ($LASTEXITCODE -ne 0) { throw 'Failed to install backend dependencies.' }
}

# 6. Prepare local runtime and logs directories
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

# 7. Check environment file presence (never store secrets in scripts)
if (-not (Test-Path $BackendEnvPath)) {
    Write-Warning "Missing $BackendEnvPath. Copy .env.example to backend/.env and set MONGO_URI, JWT_SECRET, TELEGRAM_BOT_TOKEN, and TELEGRAM_ASSISTANT_ALLOWED_USER_ID before starting the worker."
} else {
    $envLines = Get-Content $BackendEnvPath -ErrorAction SilentlyContinue
    $requiredKeys = @('MONGO_URI', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_ASSISTANT_ALLOWED_USER_ID')
    foreach ($key in $requiredKeys) {
        $hasKey = $envLines | Where-Object { $_ -match "^\s*$key\s*=\s*\S+" }
        if ($hasKey) {
            Write-Host "  [OK] Env configured: $key" -ForegroundColor Green
        } else {
            Write-Warning "  [MISSING] $key is not set in backend/.env"
        }
    }
}

# 8. Optional Windows Task Scheduler registration
if ($RegisterStartupTask) {
    $registerScript = Join-Path $WorkerDir 'register-task.ps1'
    & $registerScript -TriggerMode $TriggerMode
}

Write-Host ''
Write-Host 'Setup complete.' -ForegroundColor Cyan
Write-Host 'Next steps:'
Write-Host '  1. Health check:   .\windows-worker\health-check.ps1'
Write-Host '  2. Start worker:   .\windows-worker\start-worker.ps1'
Write-Host '  3. Startup task:   .\windows-worker\register-task.ps1'
