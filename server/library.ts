import { atomicRename } from './atomic.ts';
import { mkdir, readFile, readdir, stat, writeFile, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform, type Readable } from 'node:stream';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Store, ConflictError } from './store.ts';
import { Media } from './media.ts';
import { validateTimings, type Song, type SongSummary } from '../shared/model.ts';

export type LibraryEntry = { store: Store; media: Media; assets: string };
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);
const extensions = /\.(jpg|jpeg|png|pdf|webm|mp4|mp3|wav|m4a|mid|musicxml|mscz)$/i;
function assetName(value: string): string {
  if (!value || value.length > 240 || /[\\\0:%?#]/.test(value) || value.startsWith('/') || value.split('/').some(s => !s || s.startsWith('.')) || !extensions.test(value)) throw new Error('Invalid asset path or unsupported file type.');
  return value;
}
function prepare(value: unknown): Song {
  const song = structuredClone(value) as Song;
  if (!song || !validId(song.id) || typeof song.title !== 'string' || !song.title.trim() || song.title.length > 180 || typeof song.arranger !== 'string' || !Number.isInteger(song.measures) || song.measures < 1 || song.measures > 3000 || !Number.isFinite(song.duration) || song.duration <= 0) throw new Error('A song needs a unique lowercase ID, title, arranger, measure count and duration.');
  validateTimings(song.timings, song.measures, song.duration);
  if (!Array.isArray(song.parts) || !song.parts.length || song.parts.length > 64) throw new Error('Include between 1 and 64 instrument/score parts.');
  const prefix = `/library-assets/${song.id}/`;
  const url = (value: string) => {
    if (typeof value !== 'string') throw new Error('Each part needs PDF and chart image paths.');
    const relative = value.startsWith(prefix) ? value.slice(prefix.length) : value.replace(/^\/?assets\//, '');
    return prefix + assetName(relative);
  };
  const ids = new Set<string>();
  for (const part of song.parts) {
    if (!validId(part.id) || ids.has(part.id) || typeof part.name !== 'string' || !part.name.trim() || typeof part.family !== 'string' || !Array.isArray(part.systems) || !part.systems.length || part.systems.length > 3000) throw new Error('Invalid or duplicate instrument part.');
    ids.add(part.id); part.pdf = url(part.pdf); const covered = new Set<number>(), systems = new Set<string>();
    if (part.reviewStatus !== undefined && !['corrected','unreviewed'].includes(part.reviewStatus) || part.performanceEnabled !== undefined && typeof part.performanceEnabled !== 'boolean') throw new Error('Invalid part correction status.');
    for (const system of part.systems) {
      if (typeof system.id !== 'string' || systems.has(system.id) || !Number.isFinite(system.width) || system.width <= 0 || !Number.isFinite(system.height) || system.height <= 0 || !Number.isInteger(system.start) || !Number.isInteger(system.end) || system.start < 1 || system.end > song.measures || system.end < system.start || !Array.isArray(system.measures)) throw new Error('Invalid chart system.');
      systems.add(system.id); system.image = url(system.image);
      for (const box of system.measures) {
        if (!Number.isInteger(box.bar) || box.bar < system.start || box.bar > system.end || covered.has(box.bar) || !Number.isFinite(box.left) || !Number.isFinite(box.width) || box.left < 0 || box.left >= 1 || box.width <= 0 || box.left + box.width > 1.001) throw new Error('Invalid or duplicate measure rectangle.');
        covered.add(box.bar);
        if (box.restSpan && (!Number.isInteger(box.restSpan.start) || !Number.isInteger(box.restSpan.end) || box.restSpan.start < system.start || box.restSpan.end > system.end || box.restSpan.start > box.bar || box.restSpan.end < box.bar)) throw new Error('Invalid multi-measure rest span.');
      }
    }
    if (covered.size !== song.measures) throw new Error(`Part ${part.name} must cover every measure.`);
  }
  song.revision = Number.isInteger(song.revision) && song.revision >= 0 ? song.revision : 0;
  song.sections ??= []; song.notes ??= []; song.timingNotice ??= 'Verify the timing map against this song’s recording.';
  if (song.edition) {
    if (song.edition.kind !== 'musescore' || typeof song.edition.sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(song.edition.sourceHash) || typeof song.edition.label !== 'string') throw new Error('Invalid edition metadata.');
    song.edition.musicxml = url(song.edition.musicxml); song.edition.midi = url(song.edition.midi);
  }
  if (song.practiceAudio) {
    const audio = song.practiceAudio;
    if (!Array.isArray(audio.tracks) || !audio.tracks.length || audio.tracks.length > 64 || !Array.isArray(audio.excludedParts) || audio.excludedParts.some(id => !ids.has(id))) throw new Error('Invalid practice audio.');
    const used = new Set<string>();
    for (const track of audio.tracks) {
      if (!track || !ids.has(track.partId) || track.partId === 'score' || used.has(track.partId)) throw new Error('Invalid or duplicate practice instrument.');
      used.add(track.partId); track.url = url(track.url);
      if (!/\.(mp3|wav|m4a)$/i.test(track.url)) throw new Error('Practice tracks must be MP3, WAV or M4A.');
    }
    if (!audio.tracks.some(t => !audio.excludedParts.includes(t.partId) && song.parts.find(p=>p.id===t.partId)?.performanceEnabled !== false)) throw new Error('Include at least one instrument in the practice band.');
  }
  if (!Array.isArray(song.sections) || !Array.isArray(song.notes) || (song.musicEnd !== undefined && (!Number.isFinite(song.musicEnd) || song.musicEnd <= song.timings.at(-1)!.seconds || song.musicEnd > song.duration))) throw new Error('Invalid song metadata.');
  if (song.sections.length > 100 || song.notes.length > 500) throw new Error('Too many sections or notes.');
  for (const section of song.sections) {
    if (!section || typeof section.id !== 'string' || typeof section.title !== 'string' || !section.title.trim() || section.title.length > 120 || !Number.isInteger(section.start) || !Number.isInteger(section.end) || section.start < 1 || section.end < section.start || section.end > song.measures || !Number.isFinite(section.speed) || section.speed < .5 || section.speed > 1.25 || !ids.has(section.part)) throw new Error('Invalid practice section.');
  }
  for (const note of song.notes) {
    if (!note || typeof note.id !== 'string' || !Number.isInteger(note.bar) || note.bar < 1 || note.bar > song.measures || typeof note.text !== 'string' || !note.text.trim() || note.text.length > 2000 || (note.part !== 'all' && !ids.has(note.part))) throw new Error('Invalid rehearsal note.');
  }
  return song;
}

export class Library {
  entries = new Map<string, LibraryEntry>();
  private imports = new Map<string, Song>();
  private root: string;
  private data: string;
  private ffmpeg: string | undefined;
  private retiredIds = new Set<string>();
  defaultId = '';
  constructor(root: string, data: string, ffmpeg?: string) { this.root = root; this.data = data; this.ffmpeg = ffmpeg; }
  async init() {
    let catalog: {defaultId:string;retiredIds:string[]} | undefined;
    try { catalog=JSON.parse(await readFile(path.join(this.root,'seed','catalog.json'),'utf8')); }
    catch(error) { if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error; }
    if(catalog && (!validId(catalog.defaultId) || !Array.isArray(catalog.retiredIds) || catalog.retiredIds.some(id=>!validId(id) || id===catalog!.defaultId))) throw new Error('Invalid library catalog.');
    const retired=new Set(catalog?.retiredIds || []);
    this.retiredIds=retired;
    if(catalog) {
      this.defaultId=catalog.defaultId;
      await this.archiveRetired(retired);
    } else {
      const store = await new Store(this.data, path.join(this.root, 'seed', 'song.json')).init();
      this.defaultId = store.get().id;
      this.entries.set(this.defaultId, { store, assets: path.join(this.root, 'seed', 'assets'), media: new Media(path.join(this.root, 'seed'), this.data, this.ffmpeg) });
    }
    for (const base of [path.join(this.root, 'seed', 'library'), path.join(this.data, 'library')]) {
      let directories; try { directories = await readdir(base, { withFileTypes: true }); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue; throw e; }
      for (const dir of directories) {
        if (!dir.isDirectory() || !validId(dir.name) || retired.has(dir.name)) continue;
        const folder = path.join(base, dir.name), song = prepare(JSON.parse(await readFile(path.join(folder, 'song.json'), 'utf8')));
        if (song.id !== dir.name) throw new Error('Library folder and song ID must match.');
        await this.add(song, folder);
      }
    }
    if(!this.entries.has(this.defaultId))throw new Error('The default arrangement is missing from the library.');
    return this;
  }
  private async archiveRetired(retired:Set<string>) {
    const archive=path.join(this.data,'archive','retired-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8));
    const move=async(relative:string)=>{
      const source=path.resolve(this.data,relative),destination=path.resolve(archive,relative),dataRoot=path.resolve(this.data)+path.sep;
      if(!source.startsWith(dataRoot) || !destination.startsWith(path.resolve(archive)+path.sep))throw new Error('Invalid archive path.');
      try {await stat(source);}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error;}
      await mkdir(path.dirname(destination),{recursive:true});await atomicRename(source,destination);
    };
    let legacy:Song|undefined;
    try {legacy=JSON.parse(await readFile(path.join(this.data,'song.json'),'utf8'));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
    if(legacy && retired.has(legacy.id)) for(const file of ['song.json','media','tracks.json'])await move(file);
    for(const id of retired) {await move(path.join('library',id));await move(path.join('imports',id));}
    // The director starts the replacement edition in Hold at measure 1.
    try {const performance=JSON.parse(await readFile(path.join(this.data,'performance.json'),'utf8'));if(retired.has(performance.songId))await move('performance.json');}
    catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  }
  get(id?: string | null): LibraryEntry { const entry = this.entries.get(id || this.defaultId); if (!entry) throw new Error('Song not found in the library.'); return entry; }
  list(): SongSummary[] { return [...this.entries.values()].map(({ store }) => { const s = store.get(); return { id: s.id, title: s.title, arranger: s.arranger, measures: s.measures, parts: s.parts.length }; }).sort((a, b) => a.title.localeCompare(b.title)); }
  async begin(value: unknown) {
    const song = prepare(value);
    if(this.retiredIds.has(song.id))throw new ConflictError('This arrangement has been retired. Use a new arrangement ID.');
    if (this.entries.has(song.id)) throw new ConflictError('That song ID already exists. Give revised arrangements a new ID.');
    const dir = path.join(this.data, 'imports', song.id); await mkdir(dir, { recursive: true });
    let existing: Song | undefined;
    try { existing = JSON.parse(await readFile(path.join(dir, 'song.json'), 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    if (existing && JSON.stringify(existing) !== JSON.stringify(song)) throw new ConflictError('A different unfinished import uses this ID. Choose a new ID.');
    await writeFile(path.join(dir, 'song.json'), JSON.stringify(song, null, 2)); this.imports.set(song.id, song);
    return { id: song.id };
  }
  async upload(id: string, name: string, input: Readable) {
    if (!validId(id) || !this.imports.has(id)) throw new Error('Begin this arrangement import first.');
    const file = assetName(name), root = path.join(this.data, 'imports', id, 'assets'), target = path.join(root, file), temp = `${target}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(target), { recursive: true }); let size = 0;
    const limit = new Transform({ transform(chunk, _encoding, next) { size += chunk.length; next(size > 512 * 1024 * 1024 ? new Error('Maximum asset size is 512 MiB.') : null, chunk); } });
    try { await pipeline(input, limit, createWriteStream(temp, { flags: 'wx' })); await atomicRename(temp, target); } finally { await rm(temp, { force: true }).catch(() => {}); }
    return { bytes: size };
  }
  async finish(id: string) {
    const song = this.imports.get(id); if (!song) throw new Error('Begin this arrangement import first.');
    const dir = path.join(this.data, 'imports', id), prefix = `/library-assets/${id}/`;
    const files = new Set([...song.parts.flatMap(part => [part.pdf, ...part.systems.map(system => system.image)]), ...(song.practiceAudio?.tracks.map(t=>t.url) || []), ...(song.edition ? [song.edition.musicxml,song.edition.midi] : [])]);
    for (const url of files) { try { const info = await stat(path.join(dir, 'assets', assetName(url.slice(prefix.length)))); if (!info.isFile() || !info.size) throw new Error(); } catch { throw new Error(`Missing or empty chart asset: ${url.slice(prefix.length)}`); } }
    const destination = path.join(this.data, 'library', id); await mkdir(path.dirname(destination), { recursive: true });
    await atomicRename(dir, destination); await this.add(song, destination); this.imports.delete(id); return this.get(id).store.get();
  }
  private async add(song: Song, folder: string) {
    const data = path.join(this.data, 'library', song.id), prefix = `/library-assets/${song.id}`;
    const store = await new Store(data, song).init();
    // A published runtime folder includes its uploaded assets. Seed-library assets stay in the image.
    let assets = path.join(data, 'assets'); try { await stat(assets); } catch { assets = this.entries.get(song.id)?.assets || path.join(folder, 'assets'); }
    const mediaRoot = path.dirname(assets);
    const media = new Media(mediaRoot, data, this.ffmpeg, prefix, `/library-media/${song.id}`, { song: () => store.get() });
    this.entries.set(song.id, { store, assets, media });
  }
}
