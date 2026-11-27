import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
const hasBash = spawnSync(bash, ['--version']).status === 0;
const unixPath = value => process.platform === 'win32'
  ? value.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase()) : value;

test('deployment selects a free host port, preserves its own binding, and rejects occupied or invalid requests', { skip: !hasBash }, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rehearsal-port-'));
  try {
    await writeFile(path.join(directory, 'ss'), '#!/usr/bin/env bash\nprintf "%s\\n" "${MOCK_LISTENERS:-}"\n', { mode: 0o755 });
    await writeFile(path.join(directory, 'docker'), `#!/usr/bin/env bash
set -e
[[ "\${MOCK_DOCKER_FAIL:-0}" == 0 ]] || exit 1
case "$1" in
  ps)
    [[ -z "\${MOCK_OTHER_PORTS:-}" ]] || echo other
    [[ -z "\${MOCK_OWN_PORTS:-}" ]] || echo own
    ;;
  inspect)
    if [[ "\${@: -1}" == own ]]; then
      printf 'rehearsal-room|rehearsal-room|%s\\n' "$MOCK_OWN_PORTS"
    else
      printf 'mylar|mylar|%s\\n' "$MOCK_OTHER_PORTS"
    fi
    ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
    const script = unixPath(path.resolve(import.meta.dirname, '../scripts/select-port.sh'));
    const run = (port, extra = {}) => spawnSync(bash, ['--noprofile', '--norc', '-c',
      'PATH="$1:$PATH" "$BASH" "$2" "$3"', '--', unixPath(directory), script, String(port)], {
      encoding: 'utf8', env: { ...process.env, MOCK_LISTENERS: '', MOCK_OTHER_PORTS: '', MOCK_OWN_PORTS: '', MOCK_DOCKER_FAIL: '0', ...extra }
    });
    const listeners = [8080, 8090, 8200].map(port => `LISTEN 0 4096 0.0.0.0:${port} 0.0.0.0:*`).join('\n');
    let result = run(0, { MOCK_LISTENERS: listeners, MOCK_OTHER_PORTS: '8090 8201' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '8202', 'Check host sockets and Docker ports without sockets');
    result = run(0, { MOCK_LISTENERS: listeners, MOCK_OWN_PORTS: '8200', MOCK_OTHER_PORTS: '8090' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '8200', 'Reuse only this app\'s published binding');
    result = run(8090, { MOCK_OTHER_PORTS: '8090' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /occupied by another service/);
    assert.equal(result.stdout, '');
    result = run(8200, { MOCK_OWN_PORTS: '8200', MOCK_OTHER_PORTS: '8200' });
    assert.notEqual(result.status, 0, 'Do not ignore another container bound to the same port on a different IP');
    result = run(8500);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '8500');
    for (const port of ['65536', '-1', 'invalid']) assert.notEqual(run(port).status, 0);
    result = run(0, { MOCK_OTHER_PORTS: Array.from({length:100}, (_,i) => 8200+i).join(' ') });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /No free host port/);
    assert.notEqual(run(0, { MOCK_DOCKER_FAIL: '1' }).status, 0, 'Never assume ports are free after inventory failure');
  } finally {
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep + 'rehearsal-port-'));
    await rm(directory, { recursive: true, force: true });
  }
});
