$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if (-not (Test-Path (Join-Path $Root "dist\index.html"))) {
    Write-Host "[JARVIS] Building frontend bundle..." -ForegroundColor Cyan
    npm run build
}

$DesktopExe = Join-Path $Root "src-tauri\target\release\jarvis.exe"
if (-not (Test-Path $DesktopExe)) {
    Write-Host "[JARVIS] Building native desktop shell (Tauri v2 + WebView2)..." -ForegroundColor Cyan
    cargo build --release --manifest-path src-tauri/Cargo.toml
}

Write-Host "[JARVIS] Launching J.A.R.V.I.S. Desktop App..." -ForegroundColor Cyan
$env:JARVIS_ROOT = $Root
Start-Process -FilePath $DesktopExe -WorkingDirectory $Root
