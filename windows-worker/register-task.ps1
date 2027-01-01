[CmdletBinding()]
param(
    [string]$TaskName = 'PortfolioTelegramVoiceWorker',
    [ValidateSet('AtLogOn', 'AtStartup')]
    [string]$TriggerMode = 'AtLogOn',
    [switch]$Unregister
)

$ErrorActionPreference = 'Stop'

if ($Unregister) {
    $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($existing) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Unregistered scheduled task '$TaskName'." -ForegroundColor Green
    } else {
        Write-Host "Scheduled task '$TaskName' is not registered." -ForegroundColor Yellow
    }
    exit 0
}

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$StartScript = Join-Path $WorkerDir 'start-worker.ps1'

if (-not (Test-Path $StartScript)) {
    throw "Missing start script: $StartScript"
}

$actionArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$StartScript`" -Foreground"
$action = New-ScheduledTaskAction `
    -Execute 'powershell.exe' `
    -Argument $actionArgs `
    -WorkingDirectory (Split-Path -Parent $WorkerDir)

if ($TriggerMode -eq 'AtStartup') {
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $trigger.Delay = 'PT30S'
} else {
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $trigger.Delay = 'PT15S'
}

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -RestartCount 5 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description 'Free Windows 11 Edge TTS Voice Worker for Telegram Personal AI Assistant' `
    -Force | Out-Null

Write-Host "Registered Windows Task Scheduler job '$TaskName' ($TriggerMode)." -ForegroundColor Green
Write-Host "Start immediately with: Start-ScheduledTask -TaskName '$TaskName'"
