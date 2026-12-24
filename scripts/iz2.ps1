<#
.SYNOPSIS
    Start, stop or check the local IZ2 workspace on this Windows machine.

.DESCRIPTION
    Start brings up what the local workspace needs, in order:
      1. Docker Desktop and the "redis" container (created if missing);
      2. a check that the PostgreSQL service is running (it is not started:
         that needs administrator rights);
      3. with -Lan only, and only on the trusted home network (below): the
         LAN address in .env, when artifacts/local/update-lan-host.ps1 exists;
      4. a frontend build when its files changed since the last one (-Build
         forces it, -NoBuild skips it), then collectstatic;
      5. the Django development server in the background, without the
         autoreloader (an edit in progress cannot take the site down). It
         listens on 127.0.0.1 only; -Lan opens it to the local network
         (0.0.0.0) for a phone on the same Wi-Fi, but only when the default
         gateway matches artifacts/local/home-network.json (its address and
         MAC). On any other network -Lan is refused and the site stays local;
      6. optionally background collection (-Collect), through scripts/background.ps1.
    It never applies migrations or changes saved data. Logs and the server PID
    go to artifacts/local/ (ignored by Git).

    Docker Compose (docker-compose.yml, DEPLOY.md) is the production-like stack
    with its own database volume; this script runs the local database instead.

.EXAMPLE
    .\scripts\iz2.ps1                  # start the site on 127.0.0.1 only
    .\scripts\iz2.ps1 -Lan             # also reachable from the home Wi-Fi only
    .\scripts\iz2.ps1 -TrustHomeNetwork  # record the current network as home (run at home)
    .\scripts\iz2.ps1 -Collect         # start the site and background collection
    .\scripts\iz2.ps1 -Build           # rebuild the frontend even if nothing changed
    .\scripts\iz2.ps1 -Action Status
    .\scripts\iz2.ps1 -Action Stop     # stops the site and background collection
#>
[CmdletBinding()]
param(
    [ValidateSet('Start', 'Stop', 'Status')][string]$Action = 'Start',
    [switch]$Collect,
    [switch]$Build,
    [switch]$NoBuild,
    [switch]$Lan,
    [switch]$TrustHomeNetwork,
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.venv/Scripts/python.exe'
$runtime = Join-Path $root 'artifacts/local'
$pidFile = Join-Path $runtime 'runserver.pid'
$log = Join-Path $runtime 'runserver.log'
$dockerExe = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
Set-Location $root

function Write-Step($text) { Write-Host "-> $text" -ForegroundColor Cyan }

# Native tools write warnings to stderr, which Windows PowerShell 5.1 turns into
# terminating errors under ErrorActionPreference=Stop; run them through cmd.
function Invoke-Native([string]$command) {
    $output = cmd /c "$command 2>nul"
    return @{ Code = $LASTEXITCODE; Output = ($output -join "`n").Trim() }
}

function Test-Docker {
    return (Invoke-Native 'docker info').Code -eq 0
}

function Get-RedisState {
    $result = Invoke-Native 'docker inspect -f "{{.State.Status}}" redis'
    if ($result.Code -ne 0) { return $null }
    return $result.Output
}

function Get-PortOwners {
    @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
}

function Stop-Site {
    if (Test-Path $pidFile) {
        $id = [int](Get-Content $pidFile -Raw)
        # runserver starts a reloader child; stop the whole tree.
        Invoke-Native "taskkill /PID $id /T /F" | Out-Null
        Remove-Item $pidFile -ErrorAction SilentlyContinue
    }
    foreach ($owner in Get-PortOwners) { Invoke-Native "taskkill /PID $owner /T /F" | Out-Null }
}

function Get-LanAddress {
    # The connected wireless adapter, whatever its localized name.
    $adapter = Get-NetAdapter -Physical -ErrorAction SilentlyContinue |
        Where-Object { $_.Status -eq 'Up' -and $_.PhysicalMediaType -match '802\.11' } | Select-Object -First 1
    if (-not $adapter) { return $null }
    return Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty IPAddress
}

function Get-Gateway {
    $config = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
        Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1
    if (-not $config) { return $null }
    $address = $config.IPv4DefaultGateway.NextHop
    $neighbor = Get-NetNeighbor -IPAddress $address -ErrorAction SilentlyContinue | Select-Object -First 1
    return [pscustomobject]@{ Address = $address; Mac = "$($neighbor.LinkLayerAddress)".ToUpperInvariant() }
}

# The home network is a gateway address plus that router's MAC, recorded locally
# (artifacts/ is ignored by Git). The address alone is not enough: 192.168.0.1
# is the default of many routers, a cafe's included.
$homeFile = Join-Path $root 'artifacts/local/home-network.json'
function Test-HomeNetwork {
    $gateway = Get-Gateway
    if (-not $gateway) { return 'no default gateway' }
    if (-not (Test-Path $homeFile)) { return "no home network recorded (run -TrustHomeNetwork at home)" }
    $homeNet = Get-Content $homeFile -Raw | ConvertFrom-Json
    if ($gateway.Address -ne $homeNet.gateway) { return "gateway $($gateway.Address) is not the home gateway" }
    if (-not $gateway.Mac -or $gateway.Mac -ne $homeNet.gateway_mac) { return 'the gateway is not the home router (MAC differs)' }
    return $null
}

function Test-Url($url) {
    try { return (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5).StatusCode }
    catch { return $null }
}

# One value for everything the frontend build reads, uncommitted edits included.
function Get-FrontendState {
    $frontend = Join-Path $root 'frontend'
    $files = @(Get-ChildItem -Path (Join-Path $frontend 'src'), (Join-Path $frontend 'public') -Recurse -File) +
        @(Get-ChildItem -Path $frontend -File | Where-Object { $_.Name -match '\.(json|ts|html)$' })
    $lines = $files | Sort-Object FullName | ForEach-Object {
        $_.FullName.Substring($frontend.Length) + ' ' + (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
    }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($lines -join "`n"))) }
    finally { $sha.Dispose() }
}

# npm writes node_modules/.package-lock.json at the end of an install.
function Test-FrontendPackages {
    $installed = Get-Item (Join-Path $root 'frontend/node_modules/.package-lock.json') -Force -ErrorAction SilentlyContinue
    $wanted = Get-Item (Join-Path $root 'frontend/package-lock.json')
    return [bool]($installed -and $installed.LastWriteTimeUtc -ge $wanted.LastWriteTimeUtc)
}

if ($TrustHomeNetwork) {
    $gateway = Get-Gateway
    if (-not $gateway -or -not $gateway.Mac) { throw 'No default gateway with a known MAC address.' }
    New-Item -ItemType Directory -Force (Split-Path $homeFile) | Out-Null
    @{ gateway = $gateway.Address; gateway_mac = $gateway.Mac; recorded_utc = (Get-Date).ToUniversalTime().ToString('o') } |
        ConvertTo-Json | Set-Content -Path $homeFile -Encoding utf8
    Write-Output "Home network recorded: gateway $($gateway.Address)."
    exit 0
}

if ($Action -eq 'Status') {
    $owners = Get-PortOwners
    Write-Output ('Site on :' + $Port + ': ' + $(if ($owners) { 'running (PID ' + ($owners -join ', ') + ')' } else { 'stopped' }))
    Write-Output ('Docker: ' + $(if (Test-Docker) { 'running' } else { 'stopped' }))
    if (Test-Docker) { Write-Output ('Redis: ' + $(if (Get-RedisState) { Get-RedisState } else { 'missing' })) }
    $service = Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Select-Object -First 1
    Write-Output ('PostgreSQL: ' + $(if ($service) { $service.Status } else { 'service not found' }))
    & (Join-Path $PSScriptRoot 'background.ps1') -Action Status
    exit 0
}

if ($Action -eq 'Stop') {
    Write-Step 'Stopping background collection'
    try { & (Join-Path $PSScriptRoot 'background.ps1') -Action Stop } catch { Write-Warning $_.Exception.Message }
    Write-Step 'Stopping the site'
    Stop-Site
    Write-Output 'Stopped. Docker, Redis and PostgreSQL keep running.'
    exit 0
}

if (-not (Test-Path $python)) { throw 'Run "uv sync --frozen" first.' }

Write-Step 'Docker Desktop'
if (-not (Test-Docker)) {
    if (-not (Test-Path $dockerExe)) { throw 'Docker Desktop is not installed.' }
    Start-Process $dockerExe
    $deadline = (Get-Date).AddMinutes(3)
    while (-not (Test-Docker)) {
        if ((Get-Date) -gt $deadline) { throw 'Docker Desktop did not start within 3 minutes.' }
        Start-Sleep -Seconds 3
    }
}

Write-Step 'Redis container'
$state = Get-RedisState
if (-not $state) {
    $result = Invoke-Native 'docker run -d --name redis --restart unless-stopped -p 6379:6379 redis:7-alpine'
    if ($result.Code -ne 0) { throw 'Could not create the redis container.' }
} elseif ($state -ne 'running') {
    if ((Invoke-Native 'docker start redis').Code -ne 0) { throw 'Could not start the redis container.' }
}

Write-Step 'PostgreSQL service'
$service = Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($service -and $service.Status -ne 'Running') {
    throw "PostgreSQL ($($service.Name)) is $($service.Status). Start it as administrator: Start-Service $($service.Name)"
}


# -Lan only on the home network; anywhere else the site stays on this computer.
$openLan = $false
$bindReason = 'local only (no -Lan)'
if ($Lan) {
    $refusal = Test-HomeNetwork
    if ($refusal) {
        Write-Warning "-Lan refused: $refusal. Serving on 127.0.0.1 only."
        $bindReason = "local only: -Lan refused, $refusal"
    } else {
        $openLan = $true
        $bindReason = 'home Wi-Fi (gateway and router MAC match the recorded home network)'
    }
}

$lanScript = Join-Path $root 'artifacts/local/update-lan-host.ps1'
if ($openLan -and (Test-Path $lanScript)) {
    Write-Step 'LAN address in .env'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $lanScript
}

# Django serves the built frontend; an old build would show the old interface.
$buildStamp = Join-Path $runtime 'frontend-build.txt'
$frontendState = if ($NoBuild) { $null } else { Get-FrontendState }
$isBuilt = (Test-Path (Join-Path $root 'static/frontend/vite-manifest.json')) -and
    (Test-Path $buildStamp) -and (Get-Content $buildStamp -Raw).Trim() -eq $frontendState
if ($Build -or (-not $NoBuild -and -not $isBuilt)) {
    Write-Step 'Frontend build'
    Push-Location (Join-Path $root 'frontend')
    # npm and Django log to stderr; exit codes decide success here.
    $ErrorActionPreference = 'Continue'
    try {
        if (-not (Test-FrontendPackages)) {
            & npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed. Close the preview (scripts\preview.cmd -Stop) and try again.' }
        }
        & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    } finally { Pop-Location }
    $ErrorActionPreference = 'Stop'
    Set-Content -Path $buildStamp -Value (Get-FrontendState)
}

# Pages look their assets up in the collected manifest: a stylesheet that was
# added since the last start would answer 500 until it is collected.
Write-Step 'Collecting static files'
$collected = Invoke-Native "`"$python`" manage.py collectstatic --noinput"
if ($collected.Code -ne 0) { throw 'collectstatic failed. Run: .venv\Scripts\python.exe manage.py collectstatic' }

$bind = if ($openLan) { '0.0.0.0' } else { '127.0.0.1' }
# Links in account emails start with the address this run prints (SITE_URL); the
# process value wins over .env, so a new Wi-Fi address applies at the next start.
$siteHost = '127.0.0.1'
if ($openLan) { $lanNow = Get-LanAddress; if ($lanNow) { $siteHost = $lanNow } }
$siteUrl = "http://${siteHost}:$Port"
Write-Step "Django server on ${bind}:$Port"
Stop-Site
# Created through WMI so the server inherits no handles from this script: a
# caller that pipes this script's output is not held open by the server.
$command = "cmd.exe /c `"set `"SITE_URL=$siteUrl`"&& `"$python`" manage.py runserver --noreload ${bind}:$Port > `"$log`" 2>&1`""
$created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create `
    -Arguments @{ CommandLine = $command; CurrentDirectory = $root }
if ($created.ReturnValue -ne 0) { throw "Could not start the server (code $($created.ReturnValue))." }
Set-Content -Path $pidFile -Value $created.ProcessId
$local = "http://127.0.0.1:$Port/app/"
$status = $null
for ($i = 0; $i -lt 40 -and -not $status; $i++) { Start-Sleep -Milliseconds 750; $status = Test-Url $local }
if ($status -ne 200) { throw "The site did not answer at $local. See $log" }

if ($Collect) {
    Write-Step 'Background collection'
    # Only the worker lines count: a source stage can also read 'running'.
    $running = (& (Join-Path $PSScriptRoot 'background.ps1') -Action Status) -match '^(worker|beat): running'
    if ($running) { Write-Output 'Background collection is already running.' }
    else { & (Join-Path $PSScriptRoot 'background.ps1') -Action Start }
}

Write-Output ''
Write-Output "IZ2 is running. Logs: $log"
Write-Output "  Listening on ${bind}:$Port - $bindReason"
Write-Output "  Email links start with $siteUrl"
Write-Output "  This computer: $local"
if ($openLan) {
    # Not $lan: PowerShell names ignore case, and $Lan is the switch.
    $lanAddress = Get-LanAddress
    if ($lanAddress) { Write-Output "  Phone (same Wi-Fi): http://${lanAddress}:$Port/app/" }
} else {
    Write-Output '  Only this computer can open it; add -Lan for a phone on the same Wi-Fi.'
}
Write-Output 'Stop with: .\scripts\iz2.ps1 -Action Stop'
