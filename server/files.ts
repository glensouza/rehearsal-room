import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

export function safePath(root: string, requested: string): string | undefined {
  if (requested.includes('\0')) return;
  const result = path.resolve(root, '.' + path.sep + requested.replaceAll('\\', '/'));
  const rel = path.relative(path.resolve(root), result);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return;
  return result;
}
export function parseRange(range: string, size: number): { start: number; end: number } | undefined {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m || (!m[1] && !m[2]) || !size) return;
  let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  let end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start || (!m[1] && Number(m[2]) === 0)) return;
  return { start, end };
}
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webm': 'video/webm', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.pdf': 'application/pdf', '.ico': 'image/x-icon', '.mid': 'audio/midi', '.mscz': 'application/octet-stream', '.musicxml': 'application/vnd.recordare.musicxml+xml' };
export async function serveFile(req: IncomingMessage, res: ServerResponse, file: string) {
  let info;
  try { info = await stat(file); } catch { res.writeHead(404); res.end('File not found'); return; }
  if (!info.isFile()) { res.writeHead(404); res.end(); return; }
  const etag = `"${info.size}-${Math.trunc(info.mtimeMs)}"`;
  res.setHeader('Accept-Ranges', 'bytes'); res.setHeader('ETag', etag);
  res.setHeader('Content-Type', types[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', path.extname(file) === '.html' ? 'no-cache' : 'private, max-age=3600');
  if (req.headers['if-none-match'] === etag && !req.headers.range) { res.writeHead(304); res.end(); return; }
  let start = 0, end = info.size - 1;
  if (req.headers.range) {
    const range = parseRange(req.headers.range, info.size);
    if (!range) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }); res.end(); return; }
    ({ start, end } = range); res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
  }
  res.setHeader('Content-Length', Math.max(0, end - start + 1));
  if (req.method === 'HEAD' || !info.size) { res.end(); return; }
  const stream = createReadStream(file, { start, end });
  stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res);
}
