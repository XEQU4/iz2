<#
.SYNOPSIS
    Build and run an isolated IZ2 security lab on the local network.

.DESCRIPTION
    Start rebuilds the Docker image from the current working tree every time and
    runs the normal Compose stack under the project name "iz2-lab", with its own
    database volume, fictional seed data, collection and AI jobs off, and the web
    service published on the Wi-Fi address (default port 8800). The working
    database, the native site and their data are not touched.

    The private environment file is artifacts/local/lab.env, created once by
    scripts/prepare_deploy.py with generated secrets. The current Wi-Fi address
    is written into its ALLOWED_HOSTS and CSRF_TRUSTED_ORIGINS on every start.

.EXAMPLE
    .\scripts\lab.ps1                 # rebuild, start, seed when empty, print the link
    .\scripts\lab.ps1 -Action Status
    .\scripts\lab.ps1 -Action Logs    # recent web log lines
    .\scripts\lab.ps1 -Action Stop    # stop; keeps the lab database
    .\scripts\lab.ps1 -Action Reset   # stop and delete the lab database volume
#>
[CmdletBinding()]
param(
    [ValidateSet('Start', 'Stop', 'Status', 'Logs', 'Reset')][string]$Action = 'Start',
    [int]$Port = 8800
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root 'artifacts/local/lab.env'
$project = 'iz2-lab'
$compose = "docker compose -p $project --env-file `"$envFile`" -f docker-compose.yml -f deploy/lab.compose.yml"

function Write-Step([string]$text) { Write-Output "-> $text" }

# Docker writes progress to stderr; cmd keeps it from becoming a PowerShell error.
function Invoke-Native([string]$command) {
    $output = & cmd.exe /d /c "$command 2>&1"
    $script:nativeExit = $LASTEXITCODE
    return $output
}

function Get-LanAddress {
    $adapter = Get-NetAdapter -Physical -ErrorAction SilentlyContinue |
        Where-Object { $_.Status -eq 'Up' -and $_.PhysicalMediaType -match '802\.11' } | Select-Object -First 1
    if (-not $adapter) { return $null }
    (Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1).IPAddress
}

function Set-EnvValue([string]$name, [string]$value) {
    $lines = [System.IO.File]::ReadAllLines($envFile)
    $found = $false
    $lines = foreach ($line in $lines) {
        if ($line -match "^$name=") { $found = $true; "$name=$value" } else { $line }
    }
    if (-not $found) { $lines = @($lines) + "$name=$value" }
    [System.IO.File]::WriteAllLines($envFile, $lines)
}

Set-Location $root
Invoke-Native 'docker info' | Out-Null
if ($nativeExit -ne 0) {
    $desktop = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path $desktop)) { throw 'Docker is not running and Docker Desktop was not found.' }
    Write-Step 'Starting Docker Desktop'
    Start-Process $desktop
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 3
        Invoke-Native 'docker info' | Out-Null
        if ($nativeExit -eq 0) { break }
    }
    if ($nativeExit -ne 0) { throw 'Docker did not start within three minutes.' }
}

if (-not (Test-Path $envFile)) {
    if ($Action -ne 'Start') { Write-Output 'The lab has never been started.'; return }
    Write-Step 'Private lab environment'
    # A clean clone has no artifacts folder yet.
    New-Item -ItemType Directory -Path (Split-Path -Parent $envFile) -Force | Out-Null
    & python scripts/prepare_deploy.py --project $project --ai template --output $envFile
    if ($LASTEXITCODE -ne 0) { throw 'prepare_deploy.py failed.' }
}

switch ($Action) {
    'Stop' { Invoke-Native "$compose down"; return }
    'Reset' { Invoke-Native "$compose down -v"; Write-Output 'The lab database volume was deleted.'; return }
    'Status' { Invoke-Native "$compose ps -a"; return }
    'Logs' { Invoke-Native "$compose logs --tail 200 web"; return }
}

# Other computers may reach the lab only on the home network recorded by
# scripts\iz2.ps1 -TrustHomeNetwork (gateway address and router MAC); elsewhere
# it listens on this computer only.
function Test-HomeNetwork {
    $config = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
        Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1
    $homeFile = Join-Path $root 'artifacts/local/home-network.json'
    if (-not $config -or -not (Test-Path $homeFile)) { return $false }
    $homeNet = Get-Content $homeFile -Raw | ConvertFrom-Json
    $address = $config.IPv4DefaultGateway.NextHop
    $mac = "$((Get-NetNeighbor -IPAddress $address -ErrorAction SilentlyContinue | Select-Object -First 1).LinkLayerAddress)"
    return ($address -eq $homeNet.gateway -and $mac -and $mac.ToUpperInvariant() -eq $homeNet.gateway_mac)
}
$atHome = Test-HomeNetwork
$lan = if ($atHome) { Get-LanAddress } else { $null }
$hosts = @('localhost', '127.0.0.1') + @($lan | Where-Object { $_ })
Write-Step "Lab settings ($(if ($atHome) { "home network, Wi-Fi address: $lan" } else { 'not the home network: this computer only' }))"
Set-EnvValue 'LAB_BIND' $(if ($atHome) { '0.0.0.0' } else { '127.0.0.1' })
Set-EnvValue 'WEB_PORT' "$Port"
# Its own edge subnet, so it can run beside the normal Compose project.
Set-EnvValue 'PROXY_SUBNET' '172.30.253.0/28'
Set-EnvValue 'WEB_PROXY_ADDRESS' '172.30.253.3'
Set-EnvValue 'PROXY_ADDRESS' '172.30.253.2'
Set-EnvValue 'ALLOWED_HOSTS' ($hosts -join ',')
Set-EnvValue 'CSRF_TRUSTED_ORIGINS' (($hosts | ForEach-Object { "http://${_}:$Port" }) -join ',')

Write-Step 'Building the image from the current code and starting the lab (first build takes several minutes)'
$output = Invoke-Native "$compose up --build -d --wait"
if ($nativeExit -ne 0) { $output | Select-Object -Last 40; throw 'The lab did not start.' }

Write-Step 'Fictional seed data (only when the lab database is empty)'
Invoke-Native "$compose exec -T -e IZ2_LAB=1 web python scripts/lab_seed.py" | Select-Object -Last 3

Write-Output ''
Write-Output 'IZ2 security lab is running (fictional data, own database):'
Write-Output "  This computer: http://127.0.0.1:$Port/app/"
if ($lan) { Write-Output "  Local network: http://${lan}:$Port/app/" }
Write-Output 'Stop: scripts\lab.cmd -Action Stop   Delete its data: scripts\lab.cmd -Action Reset'
