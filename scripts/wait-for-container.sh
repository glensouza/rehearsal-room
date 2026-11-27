#!/usr/bin/env bash
# Docker health polling works with older Compose versions as well.
set -euo pipefail
container=${1:?Container ID required}
timeout=${2:-180}
interval=${3:-2}
[[ "$timeout" =~ ^[1-9][0-9]*$ && "$interval" =~ ^[0-9]+$ ]] || { echo 'Invalid health wait interval or timeout.' >&2; exit 1; }
deadline=$((SECONDS + timeout))
echo 'Waiting for rehearsal-room container health...'
while true; do
  status=$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container")
  case "$status" in
    'running healthy') echo 'Rehearsal-room container is healthy.'; exit 0 ;;
    *unhealthy|exited*|dead*|removing*) echo "Container failed: $status" >&2; exit 1 ;;
    'running ') echo 'Container has no Docker health check; expected the rehearsal-room image.' >&2; exit 1 ;;
  esac
  if (( SECONDS >= deadline )); then
    echo "Container did not become healthy within $timeout seconds (last status: $status)." >&2
    exit 1
  fi
  sleep "$interval"
done
