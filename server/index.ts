import http from 'node:http';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ConflictError } from './store.ts';
import { Library } from './library.ts';
import { readFile } from 'node:fs/promises';
import { PerformanceSession } from './performance.ts';
import { formatTime } from '../shared/model.ts';
import { safePath, serveFile } from './files.ts';

export async function createApp(options: { root: string; dataDir: string; password?: string; autoConvert?: boolean; ffmpeg?: string }) {
  const library = await new Library(options.root, options.dataDir, options.ffmpeg).init();
  const {store,media} = library.get();
  let song = store.get();
  try { const saved = JSON.parse(await readFile(path.join(options.dataDir,'performance.json'),'utf8')); if (library.entries.has(saved.songId)) song = library.get(saved.songId).store.get(); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const performance = await new PerformanceSession(options.dataDir, song.id, song.measures).init();
  const sessions = new Map<string, number>(); const attempts = new Map<string, { count: number; until: number }>();
  const hash = (s: string) => createHash('sha256').update(s).digest();
  const authorized = (req: http.IncomingMessage) => {
    const token = /(?:^|; )rehearsal_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
    return !!token && (sessions.get(token) ?? 0) > Date.now();
  };
  const json = (res: http.ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  const body = async (req: http.IncomingMessage) => {
    let size = 0; const chunks: Buffer[] = [];
    for await (const b of req) { size += b.length; if (size > 1024 * 1024) throw new Error('Request is too large.'); chunks.push(Buffer.from(b)); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('Invalid JSON.'); }
  };
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    try {
      let url: URL; let pathname: string;
      try { url = new URL(req.url || '/', 'http://localhost'); pathname = decodeURIComponent(url.pathname); } catch { json(res, 400, { error: 'Invalid URL.' }); return; }
      if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(req.method || '')) { res.writeHead(405); res.end(); return; }
      if (!['GET', 'HEAD'].includes(req.method || '')) {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) { json(res, 403, { error: 'Cross-origin writes are not allowed.' }); return; }
        if (!req.headers['content-type']?.startsWith('application/json') && !(pathname.startsWith('/api/library/') && pathname.endsWith('/asset') && req.method === 'PUT' && req.headers['content-type'] === 'application/octet-stream')) { json(res, 415, { error: 'Send application/json.' }); return; }
      }
      if (pathname === '/api/health') { json(res, 200, { ok: true }); return; }
      if (pathname === '/api/session' && req.method === 'GET') { json(res, 200, { director: authorized(req), configured: !!options.password }); return; }
      if (pathname === '/api/session' && req.method === 'POST') {
        if (!options.password) { json(res, 503, { error: 'Set DIRECTOR_PASSWORD on the server to enable editing.' }); return; }
        const ip = req.socket.remoteAddress || 'unknown'; const prior = attempts.get(ip);
        if (prior && prior.until > Date.now() && prior.count >= 10) { json(res, 429, { error: 'Too many attempts. Try again in five minutes.' }); return; }
        const data = await body(req);
        if (typeof data.password !== 'string' || !timingSafeEqual(hash(data.password), hash(options.password))) {
          attempts.set(ip, { count: prior && prior.until > Date.now() ? prior.count + 1 : 1, until: Date.now() + 300000 });
          json(res, 401, { error: 'Incorrect director password.' }); return;
        }
        attempts.delete(ip); const token = randomBytes(32).toString('hex');
        for (const [key, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key);
        sessions.set(token, Date.now() + 8 * 3600000);
        res.setHeader('Set-Cookie', `rehearsal_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`);
        json(res, 200, { director: true }); return;
      }
      if (pathname === '/api/session' && req.method === 'DELETE') {
        const token = /(?:^|; )rehearsal_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1]; if (token) sessions.delete(token);
        res.setHeader('Set-Cookie', 'rehearsal_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); json(res, 200, { director: false }); return;
      }
      if (pathname === '/api/library' && req.method === 'GET') { json(res, 200, { defaultId: library.defaultId, songs: library.list() }); return; }
      if (pathname === '/api/library' && req.method === 'POST') {
        if (!authorized(req)) { json(res,401,{error:'Unlock director editing first.'}); return; }
        json(res,201,await library.begin(await body(req))); return;
      }
      const importRoute = /^\/api\/library\/([a-z0-9-]+)\/(asset|finish)$/.exec(pathname);
      if (importRoute && ['PUT','POST'].includes(req.method || '')) {
        if (!authorized(req)) { json(res,401,{error:'Unlock director editing first.'}); return; }
        if (importRoute[2] === 'asset' && req.method === 'PUT') json(res,200,await library.upload(importRoute[1],url.searchParams.get('file') || '',req));
        else if (importRoute[2] === 'finish' && req.method === 'POST') json(res,201,await library.finish(importRoute[1]));
        else json(res,405,{error:'Method not allowed.'}); return;
      }
      if (pathname === '/api/performance/song' && req.method === 'POST') {
        if (!authorized(req)) { json(res,401,{error:'Unlock director editing first.'}); return; }
        const selection=await body(req), next=library.get(selection.id).store.get();
        json(res,200,await performance.selectSong(next.id,next.measures)); return;
      }
      if (pathname === '/api/performance' && req.method === 'GET') { json(res, 200, performance.snapshot()); return; }
      if (pathname === '/api/performance/events' && req.method === 'GET') { performance.subscribe(res); return; }
      if (pathname === '/api/performance' && req.method === 'POST') {
        if (!authorized(req)) { json(res, 401, { error: 'Unlock director editing first.' }); return; }
        const instruction=await body(req); if(library.entries.size>1 && !instruction.songId) throw new ConflictError('Refresh this device to load multi-song live controls before cueing.');
        json(res, 200, await performance.command(instruction)); return;
      }
      const selected = library.get(url.searchParams.get('song'));
      if (pathname === '/api/song' && req.method === 'GET') { json(res, 200, selected.store.get()); return; }
      if (pathname === '/api/song' && req.method === 'PUT') {
        if (!authorized(req)) { json(res, 401, { error: 'Unlock director editing first.' }); return; }
        json(res, 200, await selected.store.update(await body(req))); return;
      }
      if (pathname === '/api/media' && req.method === 'GET') { json(res, 200, await selected.media.state()); return; }
      if (pathname === '/api/media/mix' && req.method === 'POST') {
        const request=await body(req); json(res,200,await selected.media.mix(request.parts,request.retry===true)); return;
      }
      if (pathname === '/api/media/convert' && req.method === 'POST') {
        if (!authorized(req)) { json(res, 401, { error: 'Unlock director editing first.' }); return; }
        void selected.media.convert(); json(res, 202, { ok: true }); return;
      }
      if (pathname === '/api/timings.csv' && req.method === 'GET') {
        const song = selected.store.get(); const rows = ['Measure,Start,Seconds,Status', ...song.timings.map(t => `${t.bar},${formatTime(t.seconds, true)},${t.seconds},${t.verified ? 'Verified' : 'Estimated'}`)];
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="bar-timestamps.csv"', 'Cache-Control': 'no-store' }); res.end(rows.join('\r\n') + '\r\n'); return;
      }
      if (pathname === '/api/export' && req.method === 'GET') {
        res.setHeader('Content-Disposition', 'attachment; filename="rehearsal-map.json"'); json(res, 200, selected.store.get()); return;
      }
      if (pathname.startsWith('/api/')) { json(res, 404, { error: 'Route not found.' }); return; }
      if (!['GET', 'HEAD'].includes(req.method || '')) { res.writeHead(405); res.end(); return; }
      const libraryFile = /^\/(library-assets|library-media)\/([a-z0-9-]+)\/(.+)$/.exec(pathname);
      if (libraryFile) {
        const entry=library.get(libraryFile[2]); const base=libraryFile[1]==='library-assets'?entry.assets:path.join(options.dataDir,'library',libraryFile[2],'media');
        const requested=libraryFile[3], file=safePath(base,requested);
        if (!file || /(?:^|\/)\./.test(requested)) { json(res,403,{error:'Invalid file path.'}); return; }
        await serveFile(req,res,file); return;
      }
      const root = pathname.startsWith('/assets/') ? path.join(options.root, 'seed', 'assets') : pathname.startsWith('/media/') ? path.join(options.dataDir, 'media') : path.join(options.root, 'dist');
      const requested = pathname.startsWith('/assets/') ? pathname.slice(8) : pathname.startsWith('/media/') ? pathname.slice(7) : pathname === '/' ? '/index.html' : pathname;
      const file = safePath(root, requested);
      if (!file || /(?:^|\/)\./.test(requested)) { json(res, 403, { error: 'Invalid file path.' }); return; }
      await serveFile(req, res, file);
    } catch (error) { if (!res.headersSent) json(res, error instanceof ConflictError ? 409 : 400, { error: (error as Error).message }); else res.destroy(); }
  });
  server.once('close', () => performance.close());
  if (options.autoConvert) void media.convert();
  return { server, store, media, performance, library };
}
const current = fileURLToPath(import.meta.url);
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const root = path.resolve(path.dirname(current), '..');
  const app = await createApp({ root, dataDir: path.resolve(process.env.DATA_DIR || path.join(root, 'data')), password: process.env.DIRECTOR_PASSWORD, autoConvert: process.env.AUTO_CONVERT === 'true' });
  const port = Number(process.env.PORT || 3000);
  app.server.listen(port, '0.0.0.0', () => console.log(`Rehearsal Room: http://localhost:${port}${process.env.DIRECTOR_PASSWORD ? '' : ' (director editing disabled: set DIRECTOR_PASSWORD)'}`));
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { app.performance.close(); app.server.close(() => process.exit(0)); });
}
