import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createApp } from '../server/index.ts';
import { PerformanceSession } from '../server/performance.ts';

test('live cues: authorized control, concurrent next, idempotence, SSE rejoin, persistence and arrangement isolation', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rehearsal-live-'));
  const app = await createApp({ root: path.resolve(import.meta.dirname, 'fixtures','legacy'), dataDir: directory, password: 'live-test-password' });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  const address = app.server.address(); assert.ok(address && typeof address === 'object'); const base = `http://127.0.0.1:${address.port}`;
  const abort = new AbortController();
  const post = (payload: unknown, cookie = '') => fetch(base + '/api/performance', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({...(payload as object),songId:app.store.get().id}) });
  try {
    assert.equal((await post({ requestId: 'unauthorized', command: 'next' })).status, 401);
    const login = await fetch(base + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'live-test-password' }) });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const stream = await fetch(base + '/api/performance/events', { signal: abort.signal }); assert.equal(stream.status, 200); assert.match(stream.headers.get('content-type')!, /event-stream/);
    const reader = stream.body!.getReader(); let buffer = ''; const decoder = new TextDecoder();
    async function cueAt(bar: number) {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        let separator;
        while ((separator = buffer.indexOf('\n\n')) >= 0) {
          const event = buffer.slice(0, separator); buffer = buffer.slice(separator + 2);
          if (event.startsWith('event: cue\n')) { const value = JSON.parse(event.split('\ndata: ')[1]); if (value.bar === bar) return value; }
        }
        const result = await Promise.race([reader.read(), new Promise<never>((_, reject) => { const timer = setTimeout(() => reject(new Error('SSE cue timeout')), 3000); timer.unref(); })]);
        assert.equal(result.done, false); buffer += decoder.decode(result.value, { stream: true });
      }
      throw new Error('Missing cue');
    }
    assert.equal((await cueAt(1)).connectedScreens, 1);
    assert.equal((await post({ requestId: 'jump', command: 'jump', bar: 50 }, cookie)).status, 200); assert.equal((await cueAt(50)).bar, 50);
    await Promise.all(Array.from({ length: 4 }, (_, i) => post({ requestId: `rapid-${i}`, command: 'next' }, cookie)));
    assert.equal((await cueAt(54)).bar, 54);
    const repeated = await post({ requestId: 'rapid-3', command: 'next' }, cookie); assert.equal(repeated.status, 200);
    assert.equal((await fetch(base + '/api/performance').then(r => r.json())).bar, 54, 'Retried command must not advance twice');
    assert.equal((await post({ requestId: 'bad', command: 'jump', bar: 92 }, cookie)).status, 400);
    const started = await post({ requestId: 'start', command: 'start' }, cookie); assert.equal(started.status, 200, await started.text()); assert.equal((await fetch(base + '/api/performance').then(r => r.json())).active, true);
    await post({ requestId: 'end', command: 'jump', bar: 91 }, cookie); await post({ requestId: 'end-next', command: 'next' }, cookie);
    assert.equal((await fetch(base + '/api/performance').then(r => r.json())).bar, 91);
    abort.abort();
    const reconnectAbort = new AbortController();
    const reconnect = await fetch(base + '/api/performance/events', { signal: reconnectAbort.signal });
    const reconnectReader = reconnect.body!.getReader(); let reconnectText = ''; while (!reconnectText.includes('event: cue')) { const chunk = await reconnectReader.read(); assert.equal(chunk.done, false); reconnectText += new TextDecoder().decode(chunk.value); } assert.match(reconnectText, /"bar":91/); reconnectAbort.abort();
    const restarted = await new PerformanceSession(directory, app.store.get().id, 91).init();
    assert.equal(restarted.snapshot().bar, 91); assert.equal(restarted.snapshot().active, false); assert.notEqual(restarted.snapshot().sessionId, app.performance.snapshot().sessionId); restarted.close();
    const different = await new PerformanceSession(directory, 'new-arrangement-v2', 20).init(); assert.equal(different.snapshot().bar, 1); different.close();
  } finally {
    abort.abort(); app.performance.close(); app.server.closeAllConnections(); await new Promise<void>(resolve => app.server.close(() => resolve()));
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep + 'rehearsal-live-')); await rm(directory, { recursive: true, force: true });
  }
});
