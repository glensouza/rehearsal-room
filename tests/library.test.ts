import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createApp } from '../server/index.ts';
import type { Song } from '../shared/model.ts';

test('song library imports complete arrangements, isolates saved maps/media, and switches the live band safely', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rehearsal-library-'));
  await mkdir(path.join(root, 'seed'), { recursive: true }); await mkdir(path.join(root, 'dist'));
  const song: Song = { id: 'first-song', title: 'First song', arranger: 'Test', measures: 3, duration: 8, revision: 2, timingNotice: 'Test', timings: Array.from({ length: 3 }, (_, i) => ({ bar: i + 1, seconds: i * 2, verified: true })), parts: [], sections: [], notes: [] };
  await writeFile(path.join(root, 'seed', 'song.json'), JSON.stringify(song));
  const data = path.join(root, 'data'), app = await createApp({ root, dataDir: data, password: 'library-test' });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); const address = app.server.address(); assert.ok(address && typeof address === 'object'); const base = `http://127.0.0.1:${address.port}`;
  try {
    const second: Song = { ...structuredClone(song), id: 'second-song', title: 'Second song', measures: 120, duration: 242, revision: 0, timings: Array.from({ length: 120 }, (_, i) => ({ bar: i + 1, seconds: i * 2, verified: false })), parts: [{ id: 'violin', name: 'Violin', family: 'Strings', pdf: 'assets/violin.pdf', systems: [{ id: 'line-1', start: 1, end: 120, width: 1200, height: 200, image: 'assets/violin.jpg', measures: Array.from({ length: 120 }, (_, i) => ({ bar: i + 1, left: i / 120, width: 1 / 120 })) }] }] };
    const post = (route: string, body: unknown, cookie = '') => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
    assert.equal((await post('/api/library', second)).status, 401);
    const login = await post('/api/session', { password: 'library-test' }); const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const malformed=structuredClone(second);malformed.notes=[{id:'bad',bar:121,part:'violin',text:'Outside score'}];assert.equal((await post('/api/library',malformed,cookie)).status,400);
    assert.equal((await post('/api/library', second, cookie)).status, 201);
    assert.equal((await fetch(base + '/api/library').then(r => r.json())).songs.length, 1, 'Unfinished imports are hidden');
    assert.equal((await post('/api/library/second-song/finish', {}, cookie)).status, 400, 'All required chart assets must exist');
    const upload = (file: string, body = 'test asset', auth = cookie) => fetch(base + '/api/library/second-song/asset?file=' + encodeURIComponent(file), { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', Cookie: auth }, body });
    assert.equal((await upload('../escape.jpg')).status, 400); assert.equal((await upload('bad.js')).status, 400); assert.equal((await upload('violin.pdf', 'x', '')).status, 401);
    for (const file of ['violin.pdf', 'violin.jpg', 'original.mp3']) assert.equal((await upload(file)).status, 200);
    const finalized=await post('/api/library/second-song/finish',{},cookie);assert.equal(finalized.status,201,await finalized.text());
    assert.equal((await fetch(base + '/api/library').then(r => r.json())).songs.length, 2);
    assert.equal((await post('/api/library', second, cookie)).status, 409, 'Published arrangements cannot be overwritten by imports');
    assert.equal((await upload('violin.jpg')).status, 400);
    const loaded = await fetch(base + '/api/song?song=second-song').then(r => r.json()); assert.equal(loaded.measures, 120); assert.equal(loaded.parts[0].pdf, '/library-assets/second-song/violin.pdf');
    assert.equal((await fetch(base + loaded.parts[0].pdf)).status, 200);
    const media = await fetch(base + '/api/media?song=second-song').then(r => r.json()); assert.equal(media.sources[0].url, '/library-assets/second-song/original.mp3');
    const updated = await fetch(base + '/api/song?song=second-song', { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ revision: 0, notes: [{ id: 'n', bar: 120, part: 'violin', text: 'Final release' }] }) }); assert.equal(updated.status, 200);
    assert.equal(app.store.get().revision, 2); assert.equal(app.store.get().timings.every(t => t.verified), true); assert.deepEqual(app.store.get().notes, []);
    assert.equal((await fetch(base + '/api/export?song=second-song').then(r => r.json())).notes[0].bar, 120);
    assert.match(await fetch(base + '/api/timings.csv?song=second-song').then(r => r.text()), /120,3:58.000,238,Estimated/);
    assert.equal((await post('/api/performance/song', { id: 'second-song' })).status, 401);
    const chosen = await post('/api/performance/song', { id: 'second-song' }, cookie).then(r => r.json()); assert.equal(chosen.songId, 'second-song'); assert.equal(chosen.bar, 1); assert.equal(chosen.active, false);
    assert.equal((await post('/api/performance', {requestId:'old-client',command:'next'},cookie)).status,409,'Old single-song clients must refresh before controlling a multi-song band');
    assert.equal((await post('/api/performance', { requestId: 'stale', command: 'next', songId: 'first-song' }, cookie)).status, 409);
    assert.equal((await post('/api/performance', { requestId: 'jump-120', command: 'jump', bar: 120, songId: 'second-song' }, cookie)).status, 200);
    const reloaded = await createApp({ root, dataDir: data, password: 'library-test' });
    assert.equal(reloaded.performance.snapshot().songId, 'second-song'); assert.equal(reloaded.performance.snapshot().bar, 120); assert.equal(reloaded.performance.snapshot().active, false); assert.equal(reloaded.library.get('second-song').store.get().notes[0].text, 'Final release'); reloaded.performance.close();
    assert.equal(JSON.parse(await readFile(path.join(data, 'song.json'), 'utf8')).revision, 2, 'Legacy map remains untouched');
  } finally {
    app.performance.close(); app.server.closeAllConnections(); await new Promise<void>(resolve => app.server.close(() => resolve())); assert.ok(path.resolve(root).startsWith(path.resolve(tmpdir()) + path.sep + 'rehearsal-library-')); await rm(root, { recursive: true, force: true });
  }
});
