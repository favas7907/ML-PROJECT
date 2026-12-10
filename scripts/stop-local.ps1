#Requires -Version 5.1
<#
.SYNOPSIS
  Voice Authenticity Lab — Local Shutdown Script (scripts/stop-local.ps1)
.DESCRIPTION
  Stops the local application and Python ML inference processes recorded in .local-pids.json
  and ensures ports 3000 and 8001 are freed without terminating unrelated processes.
#>

$ErrorActionPreference = "Continue"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$PidFile = Join-Path $RepoRoot ".local-pids.json"

Write-Host "=============================================================" -ForegroundColor Cyan
Write-Host " Stopping Voice Authenticity Lab Local Processes" -ForegroundColor Cyan
Write-Host "=============================================================" -ForegroundColor Cyan

if (Test-Path $PidFile) {
    try {
        $PidData = Get-Content -Path $PidFile -Raw | ConvertFrom-Json
        foreach ($prop in @("app_server_pid", "ml_service_pid")) {
            $targetPid = $PidData.$prop
            if ($null -ne $targetPid) {
                $proc = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
                if ($null -ne $proc) {
                    Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue
                    Write-Host "[OK] Stopped $prop (PID: $targetPid)." -ForegroundColor Green
                } else {
                    Write-Host "[INFO] Process $prop (PID: $targetPid) is already stopped." -ForegroundColor Gray
                }
            }
        }
    } finally {
        Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    }
} else {
    Write-Host "[INFO] No .local-pids.json file found." -ForegroundColor Yellow
}

# Ensure ports 3000 and 8001 are completely freed
foreach ($port in @(3000, 8001)) {
    $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn -and $conn.OwningProcess) {
        Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] Stopped process listening on port $port (PID: $($conn.OwningProcess))." -ForegroundColor Green
    }
}

Write-Host "=============================================================" -ForegroundColor Cyan
