#!/usr/bin/env bash
# Print a usable rehearsal-room port; do not stop or change other services.
set -euo pipefail
requested=${1:-0}
if [[ ! "$requested" =~ ^[0-9]{1,5}$ ]] || (( 10#$requested > 65535 )); then
  echo 'Port must be 0 (automatic) or between 1 and 65535.' >&2
  exit 1
fi
requested=$((10#$requested))
command -v ss >/dev/null || { echo 'Install iproute2 (ss) to check listening ports.' >&2; exit 1; }
declare -A occupied=() owned=() foreign=()
listeners=$(ss -H -ltn | awk '{ count = split($4, address, ":"); print address[count] }')
for port in $listeners; do
  [[ "$port" =~ ^[0-9]+$ ]] && occupied[$port]=1
done

# Docker can publish ports without a host listener when userland-proxy is off.
containers=$(docker ps -q)
for container in $containers; do
  info=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}|{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}} {{end}}{{end}}' "$container")
  IFS='|' read -r project service ports <<< "$info"
  for port in $ports; do
    [[ "$port" =~ ^[0-9]+$ ]] || continue
    occupied[$port]=1
    if [[ "$project" == rehearsal-room && "$service" == rehearsal-room ]]; then
      owned[$port]=1
    else
      foreign[$port]=1
    fi
  done
done

if (( requested > 0 )); then
  if [[ -n "${foreign[$requested]:-}" || ( -n "${occupied[$requested]:-}" && -z "${owned[$requested]:-}" ) ]]; then
    echo "Port $requested is occupied by another service. Omit -Port to select a free port." >&2
    exit 1
  fi
  printf '%s\n' "$requested"
  exit 0
fi
# Keep the existing app's published port on updates.
for port in "${!owned[@]}"; do
  [[ -z "${foreign[$port]:-}" ]] || continue
  printf '%s\n' "$port"
  exit 0
done
for (( port = 8200; port <= 8299; port++ )); do
  if [[ -z "${occupied[$port]:-}" ]]; then
    printf '%s\n' "$port"
    exit 0
  fi
done
echo 'No free host port in 8200-8299. Choose an available port with -Port.' >&2
exit 1
