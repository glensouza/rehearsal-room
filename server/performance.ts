import { atomicRename } from './atomic.ts';
﻿import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { ConflictError } from './store.ts';
import type { PerformanceState, PerformanceCommand } from '../shared/model.ts';

export class PerformanceSession {
  private state: PerformanceState;
  private clients = new Set<ServerResponse>();
  private queue: Promise<unknown> = Promise.resolve();
  private completed = new Map<string, PerformanceState>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private directory: string;
  private measures: number;
  constructor(directory: string, songId: string, measures: number) {
    this.directory = directory; this.measures = measures;
    this.state = { songId, sessionId: randomUUID(), bar: 1, active: false, revision: 0, updatedAt: new Date().toISOString(), connectedScreens: 0 };
  }
  async init() {
    await mkdir(this.directory, { recursive: true });
    try {
      const old = JSON.parse(await readFile(path.join(this.directory, 'performance.json'), 'utf8'));
      if (old.songId === this.state.songId && Number.isInteger(old.bar) && old.bar >= 1 && old.bar <= this.measures) this.state.bar = old.bar;
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    // Restart in Hold at the last cue; a director explicitly starts the session.
    await this.persist();
    this.timer = setInterval(() => this.broadcast('heartbeat', { serverTime: Date.now() }), 15000); this.timer.unref();
    return this;
  }
  snapshot(): PerformanceState { return { ...this.state, connectedScreens: this.clients.size }; }
  subscribe(res: ServerResponse) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders(); res.write('retry: 1500\n\n'); this.clients.add(res);
    this.send(res, 'cue', this.snapshot()); this.broadcast('presence', { connectedScreens: this.clients.size });
    res.once('close', () => { this.clients.delete(res); this.broadcast('presence', { connectedScreens: this.clients.size }); });
  }
  async command(value: unknown): Promise<PerformanceState> {
    const v = value as PerformanceCommand;
    if (!v || typeof v.requestId !== 'string' || !/^[\w-]{1,100}$/.test(v.requestId) || !['next', 'previous', 'jump', 'start', 'hold'].includes(v.command)) throw new Error('Invalid performance command.');
    if (v.command === 'jump' && (!Number.isInteger(v.bar) || v.bar! < 1 || v.bar! > this.measures)) throw new Error(`Measure must be between 1 and ${this.measures}.`);
    const job = this.queue.then(async () => {
      if (v.songId && v.songId !== this.state.songId) throw new ConflictError('The live song changed. Rejoin the band before cueing again.');
      if (this.completed.has(v.requestId)) return this.completed.get(v.requestId)!;
      const before = { ...this.state };
      if (v.command === 'next') this.state.bar = Math.min(this.measures, this.state.bar + 1);
      if (v.command === 'previous') this.state.bar = Math.max(1, this.state.bar - 1);
      if (v.command === 'jump') this.state.bar = v.bar!;
      if (v.command === 'start') this.state.active = true;
      if (v.command === 'hold') this.state.active = false;
      this.state.revision++; this.state.updatedAt = new Date().toISOString();
      try { await this.persist(); } catch (e) { this.state = before; throw e; }
      const result = this.snapshot(); this.completed.set(v.requestId, result);
      if (this.completed.size > 256) this.completed.delete(this.completed.keys().next().value!);
      this.broadcast('cue', result); return result;
    });
    this.queue = job.catch(() => {}); return job;
  }
  async selectSong(songId: string, measures: number): Promise<PerformanceState> {
    const job = this.queue.then(async () => {
      if (this.state.songId === songId) return this.snapshot();
      const before = this.state, oldMeasures = this.measures;
      this.state = { songId, sessionId: randomUUID(), bar: 1, active: false, revision: 0, updatedAt: new Date().toISOString(), connectedScreens: 0 }; this.measures = measures;
      try { await this.persist(); } catch (e) { this.state = before; this.measures = oldMeasures; throw e; }
      this.completed.clear(); const result = this.snapshot(); this.broadcast('cue', result); return result;
    });
    this.queue = job.catch(() => {}); return job;
  }
  close() { clearInterval(this.timer); for (const res of this.clients) res.end(); this.clients.clear(); }
  private send(res: ServerResponse, event: string, data: unknown) {
    if (res.destroyed || res.writableLength > 65536) { res.end(); this.clients.delete(res); return; }
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  private broadcast(event: string, data: unknown) { for (const client of this.clients) this.send(client, event, data); }
  private async persist() {
    const file = path.join(this.directory, 'performance.json'), temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify({ ...this.state, connectedScreens: 0 }, null, 2), { flag: 'wx' }); await atomicRename(temp, file);
  }
}
