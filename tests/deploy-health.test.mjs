import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
const hasBash = spawnSync(bash, ['--version']).status === 0;
const unixPath = value => process.platform === 'win32'
  ? value.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase()) : value;

test('deployment health polling supports starting, healthy, unhealthy, stopped and timeout states without Compose wait flags', { skip: !hasBash }, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rehearsal-health-'));
  try {
    const stateFile = path.join(directory, 'state');
    await writeFile(path.join(directory, 'docker'), [
      '#!/usr/bin/env bash',
      '[[ "$MOCK_FAIL" == 0 ]] || exit 1',
      'IFS= read -r status < "$MOCK_STATE"',
      'if [[ "$status" == sequence ]]; then',
      '  printf "running healthy\\n" > "$MOCK_STATE"',
      '  echo "running starting"',
      'else',
      '  printf "%s\\n" "$status"',
      'fi', ''
    ].join('\n'), { mode: 0o755 });
    const script = unixPath(path.resolve(import.meta.dirname, '../scripts/wait-for-container.sh'));
    async function run(status, fail = '0', waitSeconds = 10) {
      await writeFile(stateFile, status + '\n');
      return spawnSync(bash, ['--noprofile', '--norc', '-c',
        'PATH="$1:$PATH" "$BASH" "$2" test-container "$3" 0', '--', unixPath(directory), script, String(waitSeconds)], {
        encoding: 'utf8', timeout: 15000, env: { ...process.env, MOCK_STATE: unixPath(stateFile), MOCK_FAIL: fail }
      });
    }
    let result = await run('sequence');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /container is healthy/);
    for (const status of ['running unhealthy', 'exited unhealthy', 'dead ', 'running ']) {
      result = await run(status);
      assert.notEqual(result.status, 0, status);
    }
    result = await run('running starting', '0', 1);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /did not become healthy/);
    assert.notEqual((await run('running healthy', '1')).status, 0, 'Inspect failures must stop deployment');
    const source = await readFile(path.resolve(import.meta.dirname, '../scripts/deploy-linux.sh'), 'utf8');
    assert.ok(!source.includes('--wait'), 'Do not require unsupported Compose wait flags');
    assert.match(source, /up -d --no-build/);
  } finally {
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep + 'rehearsal-health-'));
    await rm(directory, { recursive: true, force: true });
  }
});
