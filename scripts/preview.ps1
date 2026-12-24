<#
.SYNOPSIS
    Show the working branch in the browser and keep it up to date.

.DESCRIPTION
    Double-click scripts\preview.cmd and leave its window open. It:
      1. takes the latest commits of the current branch (fast-forward only:
         local changes and commits are never overwritten);
      2. starts the database checks and Django through scripts/iz2.ps1 when
         nothing answers on port 8000;
      3. starts Vite on port 5173 when it is not running, and opens the site;
      4. looks for new commits every 20 seconds. The page refreshes by itself;
         Django restarts only when Python code, templates or shared styles changed.
    Packages are installed exactly as the lock files say when those files change;
    that happens at the next start of this script. Migrations are never applied.
    Closing the window ends the updates; the site keeps running until
    "scripts\preview.cmd -Stop".
#>
[CmdletBinding()]
param([switch]$Stop, [switch]$Once)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root 'frontend'
$log = Join-Path $root 'artifacts/local/vite.log'
$site = 'http://127.0.0.1:5173/'
New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null
Set-Location $root
# Ask for no password in this window; report the failure instead.
$env:GIT_TERMINAL_PROMPT = '0'

function Write-Step($text) { Write-Host ('{0:HH:mm:ss}  {1}' -f (Get-Date), $text) -ForegroundColor Cyan }

# Native tools write notes to stderr, which PowerShell 5.1 treats as errors.
function Invoke-Native([string]$command) {
    $output = cmd /c "$command 2>&1"
    return @{ Code = $LASTEXITCODE; Output = ($output -join "`n").Trim() }
}

function Get-PortOwners([int]$port) {
    @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
}

function Start-Django {
    # Vite serves the interface here, so the built one can wait for iz2.ps1.
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'iz2.ps1') -NoBuild
    if ($LASTEXITCODE -ne 0) { throw 'Django did not start; the reason is above.' }
}

function Start-Vite {
    if (Get-PortOwners 5173) { return }
    if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
        Write-Step 'Installing the frontend packages (first run)'
        Push-Location $frontend
        try { cmd /c 'npm.cmd ci'; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } }
        finally { Pop-Location }
    }
    Write-Step 'Starting Vite'
    # Through WMI, like Django in iz2.ps1: it outlives this window.
    $created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create `
        -Arguments @{ CommandLine = "cmd.exe /c npm.cmd run dev > `"$log`" 2>&1"; CurrentDirectory = $frontend }
    if ($created.ReturnValue -ne 0) { throw "Could not start Vite (code $($created.ReturnValue))." }
    for ($i = 0; $i -lt 60; $i++) {
        if (Get-PortOwners 5173) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "Vite did not start. See $log"
}

# Both lock files in one line; it is saved after they were installed.
$stamp = Join-Path $root 'artifacts/local/packages.txt'
function Get-LockState {
    return (@('uv.lock', 'frontend/package-lock.json') |
        ForEach-Object { (Get-FileHash (Join-Path $root $_) -Algorithm SHA256).Hash }) -join ' '
}

function Install-Packages {
    $wanted = Get-LockState
    if ((Test-Path $stamp) -and (Get-Content $stamp -Raw).Trim() -eq $wanted) { return }
    Write-Step 'Installing the packages from the lock files'
    # Running programs keep their files locked on Windows.
    foreach ($port in 5173, 8000) {
        foreach ($owner in Get-PortOwners $port) { Invoke-Native "taskkill /PID $owner /T /F" | Out-Null }
    }
    $sync = Invoke-Native 'uv sync --frozen'
    if ($sync.Code -ne 0) { Write-Warning "uv sync failed; the site keeps the old Python packages:`n$($sync.Output)" }
    Push-Location $frontend
    try {
        $npm = Invoke-Native 'npm.cmd ci'
        if ($npm.Code -ne 0) { throw "npm ci failed:`n$($npm.Output)" }
    } finally { Pop-Location }
    if ($sync.Code -eq 0) { Set-Content -Path $stamp -Value $wanted }
}

# Returns the changed paths, or nothing when there is no news.
function Update-Branch {
    $before = (Invoke-Native 'git rev-parse HEAD').Output
    $pull = Invoke-Native 'git pull --ff-only'
    if ($pull.Code -ne 0) {
        if ($script:pullProblem -ne $pull.Output) {
            $script:pullProblem = $pull.Output
            Write-Warning "The latest commits were not taken:`n$($pull.Output)"
        }
        return
    }
    $script:pullProblem = $null
    $after = (Invoke-Native 'git rev-parse HEAD').Output
    if ($before -eq $after) { return }
    Write-Step ('Updated: ' + (Invoke-Native 'git log -1 --format=%s').Output)
    $changed = (Invoke-Native "git diff --name-only $before $after").Output -split "`n"
    if ($changed -match '/migrations/') { Write-Warning 'New migrations arrived. Make a backup, then run: python manage.py migrate' }
    if ($changed -match '^(uv\.lock|frontend/package-lock\.json)$') { Write-Warning 'New package versions arrived. Close this window and start preview.cmd again to install them.' }
    return $changed
}

function Test-Backend($paths) { return [bool]($paths -match '^(apps|config|templates|logging_setup|static)/') }

if ($Stop) {
    foreach ($owner in Get-PortOwners 5173) { Invoke-Native "taskkill /PID $owner /T /F" | Out-Null }
    & (Join-Path $PSScriptRoot 'iz2.ps1') -Action Stop
    exit 0
}

$branch = (Invoke-Native 'git rev-parse --abbrev-ref HEAD').Output
Write-Step "Branch: $branch"
$changed = Update-Branch
Install-Packages
if ((Test-Backend $changed) -or -not (Get-PortOwners 8000)) { Start-Django }
Start-Vite
Write-Step "Ready: $site"
Start-Process $site
if ($Once) { exit 0 }

Write-Step 'Leave this window open: new commits appear on the site by themselves.'
while ($true) {
    Start-Sleep -Seconds 20
    try { if (Test-Backend (Update-Branch)) { Start-Django } }
    catch { Write-Warning $_.Exception.Message }
}
