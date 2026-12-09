# finc CLI launcher for PowerShell.
#
# While the Docker worker is running, every command that touches the database runs INSIDE the
# container (docker compose exec), never against the bind-mounted SQLite file from the host:
# two writers across the Docker Desktop file-sharing boundary corrupted the database once
# (2026-11-09). Only `spike` (needs a browser window on this screen) runs on the host; it opens
# no database. Pass FINC_HOST=1 to force a host run when the worker is stopped.
# Since P1-13 the code enforces this too: the worker keeps a heartbeat in data/finc.db.owner, and any process on
# another machine (this PC, while the worker runs in Docker) that opens the database is refused.
# `backup restore` always runs on the host and refuses while the worker container runs.
$cli = Join-Path $PSScriptRoot 'apps\worker\dist\cli.js'
$hostOnly = @('spike')
$isRestore = $args.Count -ge 2 -and $args[0] -eq 'backup' -and $args[1] -eq 'restore'
$inContainer = $false
if ($isRestore -or (-not $env:FINC_HOST -and $args.Count -gt 0 -and $hostOnly -notcontains $args[0])) {
  $running = (& docker ps --filter 'name=^finc-worker$' --filter 'status=running' --format '{{.Names}}' 2>$null)
  if ($running -eq 'finc-worker') {
    if ($isRestore) {
      Write-Host 'stop the worker first: docker compose stop worker' -ForegroundColor Red
      exit 1
    }
    $inContainer = $true
  }
}
# `sync ... --show-browser` needs a window on this screen, which the container cannot open, and the worker owns the
# database and browser profiles while it runs. So: stop the worker, run the sync here, start the worker again and
# unlock its vault (a restart locks it). Used when a bank's bot check needs a person (Max, Isracard).
if ($inContainer -and $args[0] -eq 'sync' -and $args -contains '--show-browser') {
  if (-not (Test-Path $cli)) {
    Write-Error 'finc is not built yet. Run: pnpm -r build'
    exit 1
  }
  $compose = Join-Path $PSScriptRoot 'docker-compose.yml'
  Write-Host 'A visible browser cannot open inside the container: stopping the worker for this run.' -ForegroundColor Yellow
  & docker compose -f $compose stop worker
  $code = 1
  try {
    $env:FINC_HOST = '1'
    if (-not $env:FINC_DATA_DIR) { $env:FINC_DATA_DIR = Join-Path $PSScriptRoot 'data' }
    & node $cli @args
    $code = $LASTEXITCODE
  } finally {
    Remove-Item Env:FINC_HOST -ErrorAction SilentlyContinue
    Write-Host 'Starting the worker again.' -ForegroundColor Yellow
    $since = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    & docker compose -f $compose start worker
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
      if ((& docker logs --since $since finc-worker 2>&1 | Out-String) -match 'finc worker started') { break }
      Start-Sleep -Seconds 2
    }
  }
  Write-Host 'The restart locked the vault: unlock it.' -ForegroundColor Yellow
  & docker compose -f $compose exec -it worker node apps/worker/dist/cli.js unlock
  exit $code
}
if ($inContainer) {
  # FINC_HOST_DATA_DIR: where the container's /data is on this PC, for commands that print a path to a file they wrote
  # `mcp` (not `mcp token`) is an AI app's MCP server: JSON-RPC on stdin/stdout, so no TTY (-T)
  $tty = if ($args.Count -ge 1 -and $args[0] -eq 'mcp' -and -not ($args.Count -ge 2 -and $args[1] -eq 'token')) { '-T' } else { '-it' }
  & docker compose -f (Join-Path $PSScriptRoot 'docker-compose.yml') exec $tty -e "FINC_HOST_DATA_DIR=$(Join-Path $PSScriptRoot 'data')" worker node apps/worker/dist/cli.js @args
  exit $LASTEXITCODE
}
if (-not (Test-Path $cli)) {
  Write-Error 'finc is not built yet. Run: pnpm -r build'
  exit 1
}
if (-not $env:FINC_HOST -and $args.Count -gt 0 -and $hostOnly -notcontains $args[0] -and @('-h', '--help', '-V', '--version', 'help') -notcontains $args[0]) {
  Write-Host 'note: no Docker worker is running; finc runs on this machine.' -ForegroundColor DarkGray
}
# A host run always works on this project's data folder, whatever the current directory (a restore started
# from another folder must not land in <cwd>\data).
if (-not $env:FINC_DATA_DIR) { $env:FINC_DATA_DIR = Join-Path $PSScriptRoot 'data' }
& node $cli @args
exit $LASTEXITCODE
