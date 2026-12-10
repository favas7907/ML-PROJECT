#Requires -Version 5.1
<#
.SYNOPSIS
  Voice Authenticity Lab — Local Health & Readiness Check Script (scripts/check-local.ps1)
.DESCRIPTION
  Checks the local Python inference service (/health, /ready, /model-info) on 127.0.0.1:8001
  and the Node.js application backend (/api/health, /api/detection/providers) on 127.0.0.1:3000.
#>

$ErrorActionPreference = "Continue"
$MlBase = "http://127.0.0.1:8001"
$AppBase = "http://127.0.0.1:3000"

Write-Host "=============================================================" -ForegroundColor Cyan
Write-Host " Voice Authenticity Lab - Local Diagnostic Check" -ForegroundColor Cyan
Write-Host "=============================================================" -ForegroundColor Cyan

# 1. Check Local Python ML Service Health
try {
    $mlHealth = Invoke-RestMethod -Uri "$MlBase/health" -Method Get -TimeoutSec 3 -ErrorAction Stop
    Write-Host "[PASS] Local ML Service Process: ALIVE ($MlBase/health)" -ForegroundColor Green
} catch {
    Write-Host "[FAIL] Local ML Service Process: UNREACHABLE ($MlBase/health)" -ForegroundColor Red
}

# 2. Check Local Model Readiness
try {
    $mlReady = Invoke-RestMethod -Uri "$MlBase/ready" -Method Get -TimeoutSec 3 -ErrorAction Stop
    if ($mlReady.ready -eq $true) {
        Write-Host "[PASS] Local Model Readiness: READY ($MlBase/ready)" -ForegroundColor Green
        Write-Host "       Model: $($mlReady.model_name) @ $($mlReady.model_version)" -ForegroundColor Gray
        Write-Host "       Device: $($mlReady.device)" -ForegroundColor Gray
    } else {
        Write-Host "[WARN] Local Model Readiness: NOT READY ($MlBase/ready)" -ForegroundColor Yellow
    }
} catch {
    Write-Host "[FAIL] Local Model Readiness: NOT READY / UNREACHABLE ($MlBase/ready)" -ForegroundColor Red
}

# 3. Check Application Backend Health
try {
    $appHealth = Invoke-RestMethod -Uri "$AppBase/api/health" -Method Get -TimeoutSec 3 -ErrorAction Stop
    Write-Host "[PASS] Application Backend: $($appHealth.status.ToUpper()) ($AppBase/api/health)" -ForegroundColor Green
    Write-Host "       Firebase Project: $($appHealth.firebase_project_id)" -ForegroundColor Gray
} catch {
    Write-Host "[FAIL] Application Backend: UNREACHABLE ($AppBase/api/health)" -ForegroundColor Red
}

# 4. Check Detection Providers Status
try {
    $providers = Invoke-RestMethod -Uri "$AppBase/api/detection/providers" -Method Get -TimeoutSec 4 -ErrorAction Stop
    Write-Host "[INFO] Active Detection Provider: $($providers.active_provider)" -ForegroundColor Cyan
    foreach ($p in $providers.providers) {
        $stateStr = if ($p.ready) { "READY" } elseif ($p.configured) { "CONFIGURED" } else { "UNCONFIGURED" }
        $color = if ($p.ready) { "Green" } else { "Yellow" }
        Write-Host "       - [$($p.id)] $($p.label): $stateStr (Model: $($p.model_name))" -ForegroundColor $color
    }
} catch {
    Write-Host "[FAIL] Provider Status Endpoint: UNREACHABLE ($AppBase/api/detection/providers)" -ForegroundColor Red
}

Write-Host "=============================================================" -ForegroundColor Cyan
