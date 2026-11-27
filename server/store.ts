import { atomicRename } from './atomic.ts';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

import path from 'node:path';

import { randomUUID } from 'node:crypto';

import type { Song } from '../shared/model.ts';

import { validateTimings } from '../shared/model.ts';



export class ConflictError extends Error {}

export class Store {

  private song!: Song;

  private queue: Promise<unknown> = Promise.resolve();

  private directory: string;

  private seedFile: string | Song;

  constructor(directory: string, seedFile: string | Song) { this.directory = directory; this.seedFile = seedFile; }

  async init() {

    await mkdir(this.directory, { recursive: true });

    try { this.song = JSON.parse(await readFile(path.join(this.directory, 'song.json'), 'utf8')); }

    catch (error) {

      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;

      this.song = typeof this.seedFile === 'string' ? JSON.parse(await readFile(this.seedFile, 'utf8')) : structuredClone(this.seedFile);

      await this.persist(this.song);

    }

    validateTimings(this.song.timings, this.song.measures, this.song.duration);

    return this;

  }

  get(): Song { return structuredClone(this.song); }

  async update(body: unknown): Promise<Song> {

    const job = this.queue.then(async () => {

      const p = body as Partial<Song>;

      if (!p || typeof p !== 'object') throw new Error('A JSON object is required.');

      if (p.revision !== this.song.revision) throw new ConflictError('The score changed in another session. Reload before saving.');

      const next = this.get();

      if (p.timings !== undefined) { validateTimings(p.timings, next.measures, next.duration); next.timings = p.timings; }

      if (p.sections !== undefined) {

        if (!Array.isArray(p.sections) || p.sections.length > 100) throw new Error('Maximum 100 practice sections.');

        for (const s of p.sections) {

          if (!s || typeof s.id !== 'string' || typeof s.title !== 'string' || !s.title.trim() || s.title.length > 120 || !Number.isInteger(s.start) || !Number.isInteger(s.end) || s.start < 1 || s.end < s.start || s.end > next.measures || !Number.isFinite(s.speed) || s.speed < .5 || s.speed > 1.25 || !next.parts.some(p => p.id === s.part)) throw new Error('Invalid practice section.');

        }

        next.sections = p.sections;

      }

      if (p.notes !== undefined) {

        if (!Array.isArray(p.notes) || p.notes.length > 500) throw new Error('Maximum 500 rehearsal notes.');

        for (const n of p.notes) {

          if (!n || typeof n.id !== 'string' || !Number.isInteger(n.bar) || n.bar < 1 || n.bar > next.measures || typeof n.text !== 'string' || !n.text.trim() || n.text.length > 2000 || !next.parts.some(p => p.id === n.part) && n.part !== 'all') throw new Error('Invalid rehearsal note.');

        }

        next.notes = p.notes;

      }

      next.revision++;

      await this.persist(next); this.song = next;

      return this.get();

    });

    this.queue = job.catch(() => {});

    return job;

  }

  private async persist(song: Song) {

    const file = path.join(this.directory, 'song.json'); const temp = `${file}.${randomUUID()}.tmp`;

    await writeFile(temp, JSON.stringify(song, null, 2), { flag: 'wx' }); await atomicRename(temp, file);

  }

}
