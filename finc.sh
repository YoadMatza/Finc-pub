#!/usr/bin/env bash
# finc CLI launcher for Linux and macOS (the Raspberry Pi included); finc.ps1 / finc.cmd are the Windows ones.
#
# While the Docker worker is running, every command that touches the database runs INSIDE the container
# (docker compose exec), never against the bind-mounted SQLite file from the host: two writers on one SQLite file can
# corrupt it. Only `spike` (needs a browser window on this screen) runs on the host; it opens no database.
# Set FINC_HOST=1 to force a host run when the worker is stopped. `backup restore` always runs on the host and refuses
# while the worker container runs. A host run needs the build (pnpm -r build) and Node on the PATH.
set -u

root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cli="$root/apps/worker/dist/cli.js"

restore=0
if [ "$#" -ge 2 ] && [ "$1" = "backup" ] && [ "$2" = "restore" ]; then restore=1; fi

in_container=0
if [ "$restore" = 1 ] || { [ -z "${FINC_HOST:-}" ] && [ "$#" -gt 0 ] && [ "$1" != "spike" ]; }; then
  running="$(docker ps --filter 'name=^finc-worker$' --filter 'status=running' --format '{{.Names}}' 2>/dev/null || true)"
  if [ "$running" = "finc-worker" ]; then
    if [ "$restore" = 1 ]; then
      echo 'stop the worker first: docker compose stop worker' >&2
      exit 1
    fi
    in_container=1
  fi
fi

# `sync ... --show-browser` needs a window on this screen, which the container cannot open, and the worker owns the
# database and browser profiles while it runs. So: stop the worker, run the sync here, start the worker again and
# unlock its vault (a restart locks it). Used when a bank's bot check needs a person (Max, Isracard).
show_browser=0
for a in "$@"; do [ "$a" = "--show-browser" ] && show_browser=1; done
if [ "$in_container" = 1 ] && [ "$1" = "sync" ] && [ "$show_browser" = 1 ]; then
  if [ ! -f "$cli" ]; then
    echo 'finc is not built yet. Run: pnpm -r build' >&2
    exit 1
  fi
  compose="$root/docker-compose.yml"
  echo 'A visible browser cannot open inside the container: stopping the worker for this run.' >&2
  docker compose -f "$compose" stop worker
  trap 'true' INT  # Ctrl+C stops the sync, not this script: the worker must start again
  FINC_HOST=1 FINC_DATA_DIR="${FINC_DATA_DIR:-$root/data}" node "$cli" "$@"
  code=$?
  trap - INT
  echo 'Starting the worker again.' >&2
  since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  docker compose -f "$compose" start worker
  for _ in $(seq 1 30); do
    docker logs --since "$since" finc-worker 2>&1 | grep -q 'finc worker started' && break
    sleep 2
  done
  echo 'The restart locked the vault: unlock it.' >&2
  docker compose -f "$compose" exec -it worker node apps/worker/dist/cli.js unlock
  exit "$code"
fi

if [ "$in_container" = 1 ]; then
  # -it only with a terminal (prompts for passwords need one); -T when piped or run from a script
  if [ -t 0 ] && [ -t 1 ]; then tty=(-it); else tty=(-T); fi
  # FINC_HOST_DATA_DIR: where the container's /data is on this machine, for commands that print a path to a file
  exec docker compose -f "$root/docker-compose.yml" exec "${tty[@]}" -e "FINC_HOST_DATA_DIR=$root/data" \
    worker node apps/worker/dist/cli.js "$@"
fi

if [ ! -f "$cli" ]; then
  echo 'finc is not built yet. Run: pnpm -r build' >&2
  exit 1
fi
# a note only for real commands (not --help/--version): no Docker worker, so finc runs here, talking to a worker
# started on this machine when there is one (FINC_HOST=1 hides the note)
case "${1:-}" in -h|--help|-V|--version|help) quiet=1 ;; *) quiet=0 ;; esac
if [ -z "${FINC_HOST:-}" ] && [ "$#" -gt 0 ] && [ "$1" != "spike" ] && [ "$quiet" = 0 ]; then
  echo 'note: no Docker worker is running; finc runs on this machine.' >&2
fi
# A host run always works on this project's data folder, whatever the current directory.
export FINC_DATA_DIR="${FINC_DATA_DIR:-$root/data}"
exec node "$cli" "$@"
