#Requires -Version 5.1
<#
.SYNOPSIS
  Voice Authenticity Lab — Local Windows Startup Script (scripts/start-local.ps1)
.DESCRIPTION
  Starts the local Python FastAPI inference service (127.0.0.1:8001) and the
  Node.js + React application server (127.0.0.1:3000), waits for readiness,
  and stores child PIDs in .local-pids.json for clean shutdown via stop-local.ps1.
#>

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$MlHost = "127.0.0.1"
$MlPort = 8001
$AppHost = "127.0.0.1"
$AppPort = 3000
$PidFile = Join-Path $RepoRoot ".local-pids.json"

Write-Host "=============================================================" -ForegroundColor Cyan
Write-Host " Starting Voice Authenticity Lab (Local Workstation Mode)" -ForegroundColor Cyan
Write-Host "=============================================================" -ForegroundColor Cyan

$VenvPython = Join-Path $RepoRoot "ml-service\.venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    Write-Error "Python virtual environment not found at $VenvPython. Run .\scripts\setup-local.ps1 first."
    exit 1
}

function Test-PortListening([int]$Port) {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return ($null -ne $conn)
}

function Get-PortPid([int]$Port) {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) { return $conn.OwningProcess }
    return $null
}

$MlPid = $null
if (Test-PortListening -Port $MlPort) {
    Write-Host "[INFO] Port $MlPort is already listening. Reusing running local ML inference service." -ForegroundColor Yellow
} else {
    Write-Host "[1/2] Launching Local Python FastAPI Inference Service on http://${MlHost}:${MlPort} ..." -ForegroundColor Cyan
    $MlDir = Join-Path $RepoRoot "ml-service"
    $MlProc = Start-Process -FilePath $VenvPython `
        -ArgumentList @("-m", "uvicorn", "main:app", "--host", $MlHost, "--port", "$MlPort") `
        -WorkingDirectory $MlDir `
        -PassThru -WindowStyle Minimized
    $MlPid = $MlProc.Id
    Write-Host "      Started ML service process (PID: $MlPid). Waiting for model readiness..." -ForegroundColor Gray

    $Ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 2
        try {
            $resp = Invoke-RestMethod -Uri "http://${MlHost}:${MlPort}/ready" -Method Get -TimeoutSec 3 -ErrorAction Stop
            if ($resp.ready -eq $true) {
                $Ready = $true
                Write-Host "[OK] Local Model Ready: $($resp.model_name) ($($resp.model_version)) on device '$($resp.device)'" -ForegroundColor Green
                break
            }
        } catch {
            # Model still loading
        }
    }
    if (-not $Ready) {
        Write-Warning "Local ML service is still initializing weights or downloading from Hugging Face. Check http://${MlHost}:${MlPort}/ready."
    }
}

$AppPid = $null
if (Test-PortListening -Port $AppPort) {
    Write-Host "[INFO] Port $AppPort is already listening. Application server is already active." -ForegroundColor Yellow
} else {
    Write-Host "[2/2] Launching Voice Authenticity Lab Application Server on http://localhost:${AppPort} ..." -ForegroundColor Cyan
    $NpmCmd = if (Get-Command "npm.cmd" -ErrorAction SilentlyContinue) { "npm.cmd" } else { "npm" }
    $AppProc = Start-Process -FilePath $NpmCmd `
        -ArgumentList @("run", "dev") `
        -WorkingDirectory $RepoRoot `
        -PassThru -WindowStyle Minimized
    $AppPid = $AppProc.Id
    Write-Host "      Started Application Server process (PID: $AppPid)." -ForegroundColor Gray

    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Seconds 1
        try {
            $health = Invoke-RestMethod -Uri "http://${AppHost}:${AppPort}/api/health" -Method Get -TimeoutSec 2 -ErrorAction Stop
            if ($health.status -eq "ok") {
                Write-Host "[OK] Application Server Ready on http://localhost:${AppPort}" -ForegroundColor Green
                break
            }
        } catch {
            # Waiting for Express + Vite startup
        }
    }
}

$realMlPid = Get-PortPid -Port $MlPort
if ($realMlPid) { $MlPid = $realMlPid }
$realAppPid = Get-PortPid -Port $AppPort
if ($realAppPid) { $AppPid = $realAppPid }

$PidData = @{
    ml_service_pid = $MlPid
    app_server_pid = $AppPid
    started_at     = (Get-Date).ToString("o")
}
$PidData | ConvertTo-Json | Set-Content -Path $PidFile -Encoding UTF8

Write-Host "`n=============================================================" -ForegroundColor Green
Write-Host " Voice Authenticity Lab is running locally:" -ForegroundColor Green
Write-Host "   Application URL : http://localhost:${AppPort}" -ForegroundColor White
Write-Host "   ML Service URL  : http://${MlHost}:${MlPort}/ready" -ForegroundColor White
Write-Host "   Health Check    : .\scripts\check-local.ps1" -ForegroundColor Gray
Write-Host "   Stop Services   : .\scripts\stop-local.ps1" -ForegroundColor Gray
Write-Host "=============================================================" -ForegroundColor Green
