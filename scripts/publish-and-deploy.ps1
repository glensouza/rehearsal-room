# Run from a normal Windows PowerShell terminal with GitHub and SSH access.
[CmdletBinding()]
param(
    [ValidatePattern('^[a-zA-Z0-9_.-]+@[a-zA-Z0-9_.-]+$')]
    [string]$Server = 'root@10.10.10.177',
    [ValidateRange(0, 65535)]
    [int]$Port = 0
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$gitProjectRoot = $projectRoot.Replace('\', '/')
$deployBase = '/opt/rehearsal-room'

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE). Deployment stopped." }
}

function Invoke-ProjectGit {
    param([string[]]$Arguments)
    # The sandbox and interactive Windows user have different file owners.
    # Trust this exact project for this command; leave global Git settings intact.
    Invoke-Checked 'git' (@('-c', "safe.directory=$gitProjectRoot") + $Arguments)
}

Push-Location $projectRoot
$archive = $null
try {
    foreach ($program in @('git', 'ssh', 'scp', 'tar')) {
        Get-Command $program -ErrorAction Stop | Out-Null
    }
    if (!(Test-Path -LiteralPath '.env')) { throw 'Create .env from .env.example and set DIRECTOR_PASSWORD first.' }
    $passwordLine = Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^DIRECTOR_PASSWORD=.+$' }
    if (!$passwordLine -or $passwordLine -match 'replace-with-your-own-password') {
        throw 'Set a real DIRECTOR_PASSWORD in .env first.'
    }
    $passwordLine = $null
    $catalog = Get-Content -Raw -LiteralPath 'seed/catalog.json' | ConvertFrom-Json
    if ($catalog.defaultId -notmatch '^[a-z0-9][a-z0-9-]{0,79}$' -or
        !(Test-Path -LiteralPath "seed/library/$($catalog.defaultId)/song.json")) {
        throw 'Private arrangement files are missing. Restore seed/library before deploying.'
    }
    $changes = Invoke-ProjectGit @('status', '--porcelain')
    if ($changes) { throw 'Commit application changes before deploying. Ignored music and .env stay private.' }
    $origin = Invoke-ProjectGit @('remote', 'get-url', 'origin')
    if ($origin -notmatch '^(https://github\.com/|git@github\.com:)glensouza/rehearsal-room(\.git)?$') {
        throw 'Expected origin glensouza/rehearsal-room. Check git remote -v.'
    }
    $branch = Invoke-ProjectGit @('branch', '--show-current')
    if ($branch -ne 'main') { throw 'Switch to main before deploying.' }
    # Never force-push an existing remote history.
    Invoke-ProjectGit @('push', '-u', 'origin', 'main')
    Invoke-Checked 'ssh' @($Server, 'command -v docker >/dev/null && docker compose version && command -v tar >/dev/null && command -v bash >/dev/null && command -v ss >/dev/null')

    $commit = Invoke-ProjectGit @('rev-parse', '--short', 'HEAD')
    $releaseId = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + $commit
    $release = "$deployBase/releases/$releaseId"
    $archive = Join-Path ([System.IO.Path]::GetTempPath()) ("rehearsal-room-" + [guid]::NewGuid().ToString('N') + '.tar')
    # Code comes from the committed tree; music is added only to the private transfer.
    # Neither passwords nor the Windows Docker volume are included in this archive.
    Invoke-ProjectGit @('archive', '--format=tar', "--output=$archive", 'HEAD')
    Invoke-Checked 'tar' @('-rf', $archive, '-C', $projectRoot, 'seed/library')
    Invoke-Checked 'ssh' @($Server, "umask 077; mkdir -p '$deployBase/releases'; mkdir '$release'")
    Invoke-Checked 'scp' @($archive, "${Server}:$release/source.tar")
    Invoke-Checked 'scp' @((Join-Path $projectRoot '.env'), "${Server}:$release/.env.upload")
    Invoke-Checked 'ssh' @($Server, "tar -xf '$release/source.tar' -C '$release' && rm -f '$release/source.tar' && bash '$release/scripts/deploy-linux.sh' '$deployBase' '$release' '$Port'")

    $serverName = $Server.Split('@')[-1]
    $selectedPort = & ssh $Server "cat '$deployBase/port'"
    if ($LASTEXITCODE -ne 0 -or $selectedPort -notmatch '^[0-9]{1,5}$' -or [int]$selectedPort -lt 1 -or [int]$selectedPort -gt 65535) {
        throw 'Deployment completed, but its port could not be read. Check /opt/rehearsal-room/port on the server.'
    }
    Write-Host "Deployment checks passed. Open http://${serverName}:${selectedPort}"
    Write-Host 'Logs: ssh root@10.10.10.177 "cd /opt/rehearsal-room/current && docker compose --env-file /opt/rehearsal-room/.env logs --tail=100"'
    Write-Host 'Private music was transferred over SSH; .env and music were not pushed to GitHub.'
} finally {
    if ($archive -and (Test-Path -LiteralPath $archive)) { Remove-Item -LiteralPath $archive }
    Pop-Location
}
