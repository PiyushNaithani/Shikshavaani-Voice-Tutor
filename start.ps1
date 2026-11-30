# ShikshaVaani – single-command startup for Windows PowerShell
# Usage: .\start.ps1

$ErrorActionPreference = "Stop"
$ProjectRoot = $PSScriptRoot

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  ShikshaVaani – Starting up" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

Set-Location $ProjectRoot

# 1. Ensure .env exists
if (-not (Test-Path ".env")) {
    if (Test-Path ".env.example") {
        Copy-Item ".env.example" ".env"
        Write-Host "[ENV] .env created from .env.example" -ForegroundColor Yellow
        Write-Host "[ENV] Open .env and add your GEMINI_API_KEY before continuing." -ForegroundColor Yellow
    } else {
        Write-Host "[ENV] WARNING: .env not found and no .env.example to copy from." -ForegroundColor Red
    }
}

# 2. Activate virtual environment or install packages
$venvPath = $null
if (Test-Path "venv\Scripts\Activate.ps1") { $venvPath = "venv\Scripts\Activate.ps1" }
elseif (Test-Path ".venv\Scripts\Activate.ps1") { $venvPath = ".venv\Scripts\Activate.ps1" }

if ($venvPath) {
    Write-Host "[VENV] Activating $venvPath ..." -ForegroundColor Green
    & $venvPath
} else {
    Write-Host "[VENV] No venv found. Installing packages globally..." -ForegroundColor Yellow
    pip install -r requirements.txt --quiet
}

# 3. Install / verify packages
Write-Host "[PKG] Verifying packages..." -ForegroundColor Green
pip install -r requirements.txt --quiet

# 4. Check if port 5000 is in use
$port = 5000
if ($env:PORT) { $port = [int]$env:PORT }

$existing = netstat -ano | Select-String ":$port\s" | Select-String "LISTENING"
if ($existing) {
    $pid = ($existing -split "\s+")[-1]
    Write-Host "[PORT] Port $port in use by PID $pid. Attempting to free it..." -ForegroundColor Yellow
    try {
        Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
        Write-Host "[PORT] PID $pid stopped." -ForegroundColor Green
    } catch {
        Write-Host "[PORT] Could not stop PID $pid. Please close the process manually." -ForegroundColor Red
    }
}

# 5. Start Flask
Write-Host ""
Write-Host "[START] Launching ShikshaVaani on http://localhost:$port ..." -ForegroundColor Cyan
Write-Host "[START] Press Ctrl+C to stop." -ForegroundColor Cyan
Write-Host ""

$env:FLASK_DEBUG = "true"
python app.py
