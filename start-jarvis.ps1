$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if (-not (Test-Path (Join-Path $Root "dist\index.html"))) {
    Write-Host "[JARVIS] Building frontend bundle..." -ForegroundColor Cyan
    npm run build
}

Write-Host "[JARVIS] Starting J.A.R.V.I.S. server on http://localhost:3456 ..." -ForegroundColor Cyan
Start-Job -ScriptBlock {
    Start-Sleep -Seconds 2
    Start-Process "http://localhost:3456"
} | Out-Null

node server/index.js
