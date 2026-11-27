#!/usr/bin/env bash
# Invoked over SSH by publish-and-deploy.ps1; never prints .env contents.
set -euo pipefail
umask 077

base=${1:?Deployment directory required}
release=${2:?Release directory required}
host_port=${3:-8090}
if [[ ! "$host_port" =~ ^[0-9]{1,5}$ ]] || (( 10#$host_port < 1 || 10#$host_port > 65535 )); then
  echo 'Port must be between 1 and 65535.' >&2
  exit 1
fi
if [[ "$base" != /opt/rehearsal-room || "$release" != "$base"/releases/* ]]; then
  echo 'Unexpected deployment path.' >&2
  exit 1
fi
command -v docker >/dev/null
docker compose version
if [[ -e "$base/current" && ! -L "$base/current" ]]; then
  echo "$base/current exists and is not a release symlink; refusing to replace it." >&2
  exit 1
fi
if [[ ! -f "$base/.env" ]]; then
  install -m 600 "$release/.env.upload" "$base/.env"
fi
rm -f -- "$release/.env.upload"
chmod 600 "$base/.env"

# Preserve credentials while persisting the requested host port across restarts.
cp -p "$base/.env" "$release/.env.before-port-change"
port_env=$(mktemp "$base/.env.port.XXXXXX")
awk -v port="$host_port" '
  BEGIN { seen = 0 }
  /^[[:space:]]*(export[[:space:]]+)?PORT[[:space:]]*=/ {
    if (!seen) print "PORT=" port
    seen = 1
    next
  }
  { print }
  END { if (!seen) print "PORT=" port }
' "$base/.env" > "$port_env"
chmod 600 "$port_env"
mv -f -- "$port_env" "$base/.env"
export PORT="$host_port"

compose=(docker compose --project-name rehearsal-room --env-file "$base/.env" -f "$release/compose.yaml")
# A fixed project name preserves the same named data volume across releases.
# Existing containers stay running while the next image builds.
"${compose[@]}" build
"${compose[@]}" up -d --wait --wait-timeout 180

# Check real HTTP, repertoire, assets, and the FFmpeg-generated performance mix.
"${compose[@]}" exec -T rehearsal-room node --input-type=module - <<'NODE'
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:3000';
async function json(url) {
  const response = await fetch(base + url);
  assert.equal(response.status, 200, url);
  return response.json();
}
await json('/api/health');
const song = await json('/api/song');
assert.ok(song.id && song.measures > 0 && song.parts.length > 0);
const part = song.parts.find(p => p.id !== 'score') || song.parts[0];
for (const asset of [part.pdf, part.systems[0].image, '/favicon.ico']) {
  const response = await fetch(base + asset);
  assert.equal(response.status, 200, asset);
  assert.ok((await response.arrayBuffer()).byteLength > 0, asset);
}
if (song.practiceAudio) {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    const media = await json('/api/media');
    const band = media.practice?.band;
    if (band?.status === 'failed') throw new Error('Band mix failed: ' + band.message);
    if (band?.status === 'ready') {
      const audio = await fetch(base + band.url, { headers: { Range: 'bytes=0-1023' } });
      assert.equal(audio.status, 206, 'Band MP3 range response');
      assert.ok((await audio.arrayBuffer()).byteLength > 0);
      ready = true;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  assert.ok(ready, 'Band mix did not become ready within three minutes');
}
await json('/api/performance');
console.log(JSON.stringify({ healthy: true, song: song.title, measures: song.measures,
  instruments: song.parts.filter(p => p.id !== 'score').length, live: true }));
NODE

# Promote only after health and media checks succeed. Keep previous releases.
ln -sfn "$release" "$base/current"
"${compose[@]}" ps
echo "Deployed release: $release"
echo 'Director password: /opt/rehearsal-room/.env (existing password preserved).'
