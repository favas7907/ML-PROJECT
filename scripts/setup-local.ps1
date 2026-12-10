#Requires -Version 5.1
<#
.SYNOPSIS
  Voice Authenticity Lab — Local Windows Setup Script (scripts/setup-local.ps1)
.DESCRIPTION
  Checks prerequisites (Node.js, npm, Python 3.10+, FFmpeg), installs npm dependencies,
  creates the Python virtual environment in ml-service/.venv, installs Python dependencies,
  and initializes .env from .env.example if not already present. Safe to rerun.
#>

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "=============================================================" -ForegroundColor Cyan
Write-Host " Voice Authenticity Lab — Local Environment Setup" -ForegroundColor Cyan
Write-Host "=============================================================" -ForegroundColor Cyan

# 1. Verify Node.js & npm
if (-not (Get-Command "node" -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js is not installed or not in PATH. Install Node.js 20 LTS from https://nodejs.org/"
    exit 1
}
$NodeVersion = (& node -v).Trim()
Write-Host "[OK] Node.js detected: $NodeVersion" -ForegroundColor Green

if (-not (Get-Command "npm" -ErrorAction SilentlyContinue)) {
    Write-Error "npm is not available in PATH."
    exit 1
}
$NpmVersion = (& npm -v).Trim()
Write-Host "[OK] npm detected: v$NpmVersion" -ForegroundColor Green

# 2. Verify Python 3.10 or 3.11 (PyTorch 2.6 requires Python <= 3.12, preferably 3.11 or 3.10)
$PythonCmd = $null
$PythonVenvArgs = @("-m", "venv")

# Check for py launcher with 3.11 or 3.10 first
if (Get-Command "py" -ErrorAction SilentlyContinue) {
    foreach ($ver in @("-3.11", "-3.10")) {
        $vTest = (& py $ver -c "import sys; print(sys.version)" 2>&1).ToString().Trim()
        if ($LASTEXITCODE -eq 0 -and $vTest -match "3\.(10|11)") {
            $PythonCmd = "py"
            $PythonVenvArgs = @($ver, "-m", "venv")
            $PyVersion = (& py $ver --version 2>&1).ToString().Trim()
            break
        }
    }
}

if (-not $PythonCmd) {
    foreach ($candidate in @("python", "python3", "py")) {
        if (Get-Command $candidate -ErrorAction SilentlyContinue) {
            $vTest = (& $candidate -c "import sys; print(sys.version_info[0], sys.version_info[1])" 2>&1).ToString().Trim()
            if ($vTest -match "^3\s+(10|11|12)") {
                $PythonCmd = $candidate
                $PyVersion = (& $candidate --version 2>&1).ToString().Trim()
                break
            } elseif ($vTest -match "^3\s+\d+") {
                if (-not $PythonCmd) {
                    $PythonCmd = $candidate
                    $PyVersion = (& $candidate --version 2>&1).ToString().Trim()
                }
            }
        }
    }
}

if (-not $PythonCmd) {
    Write-Error "Python 3.10+ is not installed or not in PATH. Install Python 3.10 or 3.11 from https://www.python.org/"
    exit 1
}
Write-Host "[OK] Python detected ($PythonCmd): $PyVersion" -ForegroundColor Green

# 3. Check FFmpeg (Optional for MP3/M4A/WebM container conversion; WAV/FLAC work natively via soundfile)
if (Get-Command "ffmpeg" -ErrorAction SilentlyContinue) {
    Write-Host "[OK] FFmpeg detected in PATH (multi-container audio decoding enabled)." -ForegroundColor Green
} else {
    Write-Host "[WARN] FFmpeg not found in PATH. WAV, FLAC, and OGG decode natively via libsndfile; install FFmpeg (e.g., 'winget install Gyan.FFmpeg') for M4A/AAC/WebM support." -ForegroundColor Yellow
}

# 4. Initialize .env from .env.example if missing
$EnvFile = Join-Path $RepoRoot ".env"
$EnvExample = Join-Path $RepoRoot ".env.example"
if (-not (Test-Path $EnvFile)) {
    Copy-Item -Path $EnvExample -Destination $EnvFile
    Write-Host "[OK] Created .env from .env.example (default: DETECTOR_PROVIDER=self_hosted)." -ForegroundColor Green
} else {
    Write-Host "[OK] Existing .env preserved." -ForegroundColor Green
}

# 5. Install Node.js dependencies
Write-Host "`n[Step 1/2] Installing Node.js dependencies..." -ForegroundColor Cyan
& npm install --legacy-peer-deps
if ($LASTEXITCODE -ne 0) {
    Write-Error "npm install failed with exit code $LASTEXITCODE."
    exit $LASTEXITCODE
}

# 6. Create Python virtual environment in ml-service/.venv & install requirements
$MlServiceDir = Join-Path $RepoRoot "ml-service"
$VenvDir = Join-Path $MlServiceDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "`n[Step 2/2] Creating Python virtual environment at ml-service/.venv..." -ForegroundColor Cyan
    & $PythonCmd @PythonVenvArgs $VenvDir
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to create Python virtual environment."
        exit $LASTEXITCODE
    }
} else {
    Write-Host "`n[Step 2/2] Reusing existing Python virtual environment at ml-service/.venv..." -ForegroundColor Cyan
}

Write-Host "Installing Python ML inference dependencies from ml-service/requirements.txt..." -ForegroundColor Cyan
& $VenvPython -m pip install --upgrade pip
& $VenvPython -m pip install -r (Join-Path $MlServiceDir "requirements.txt")
if ($LASTEXITCODE -ne 0) {
    Write-Error "pip install failed with exit code $LASTEXITCODE."
    exit $LASTEXITCODE
}

Write-Host "`n=============================================================" -ForegroundColor Green
Write-Host " Setup Complete!" -ForegroundColor Green
Write-Host " Next step: Run .\scripts\start-local.ps1 to launch the app." -ForegroundColor Green
Write-Host "=============================================================" -ForegroundColor Green
