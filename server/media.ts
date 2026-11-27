import { atomicRename } from './atomic.ts';
import { spawn } from 'node:child_process';

import { access, mkdir, readFile, rm } from 'node:fs/promises';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { safePath } from './files.ts';

import type { MediaState, Song, PracticeMix } from '../shared/model.ts';



async function exists(file: string) { try { await access(file); return true; } catch { return false; } }

export class Media {

  status: MediaState['status'] = 'unavailable'; message = 'Original recording available. MP4 and MP3 have not been prepared.';

  running: Promise<void> | undefined;

  readonly seedDir: string;

  readonly dataDir: string;

  private ffmpeg: string;
  private assetPrefix: string;
  private mediaPrefix: string;
  private options: { song?: () => Song; run?: (args: string[]) => Promise<void> };
  private mixes = new Map<string, PracticeMix>();
  private mixQueue: Promise<unknown> = Promise.resolve();

  constructor(seedDir: string, dataDir: string, ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg', assetPrefix = '/assets', mediaPrefix = '/media', options: { song?: () => Song; run?: (args: string[]) => Promise<void> } = {}) { this.seedDir = seedDir; this.dataDir = dataDir; this.ffmpeg = ffmpeg; this.assetPrefix = assetPrefix; this.mediaPrefix = mediaPrefix; this.options = options; }

  async state(): Promise<MediaState> {

    const sources: MediaState['sources'] = [];

    for (const [file, label, type] of [['rehearsal.mp4', 'Video (MP4)', 'video/mp4'], ['rehearsal.mp3', 'Audio (MP3)', 'audio/mpeg']]) {

      if (await exists(path.join(this.dataDir, 'media', file))) sources.push({ label, url: `${this.mediaPrefix}/${file}`, type });

    }

    for (const [file, label, type] of [['original.webm','Original video (WebM)','video/webm'],['original.mp4','Original video (MP4)','video/mp4'],['original.mp3','Original audio (MP3)','audio/mpeg'],['original.wav','Original audio (WAV)','audio/wav'],['original.m4a','Original audio (M4A)','audio/mp4']]) { if (await exists(path.join(this.seedDir,'assets',file))) sources.push({label,url:`${this.assetPrefix}/${file}`,type}); }

    let tracks: MediaState['tracks'] = [];

    try {

      const records: unknown = JSON.parse(await readFile(path.join(this.dataDir, 'tracks.json'), 'utf8'));

      if (Array.isArray(records)) tracks = records.filter(t => t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.file === 'string' && /^[\w.-]+\.(mp3|mp4|wav|m4a|webm)$/i.test(t.file) && Number.isFinite(t.offset)).map(t => ({ id: t.id, name: t.name, url: `${this.mediaPrefix}/${t.file}`, offset: t.offset }));

    } catch {}

    const song = this.options.song?.();
    let practice: MediaState['practice']; let preferredSource: string | undefined;
    if (song?.practiceAudio) {
      const defaultParts = this.defaultParts(song), band = await this.mix(defaultParts);
      practice = { defaultParts, excludedParts: song.practiceAudio.excludedParts, band };
      tracks = song.practiceAudio.tracks.map(t => { const part=song.parts.find(p=>p.id===t.partId)!; return { id:t.partId,name:`${part.name}${part.reviewStatus==='unreviewed'?' (unreviewed)':''}`,url:t.url,offset:0 }; });
      for (const source of sources) source.label = song.practiceAudio.excludedParts.length?'Full MuseScore export (includes unreviewed parts)':'Full MuseScore export';
      if (band.status === 'ready') { preferredSource = band.url; sources.unshift({label:'Performance band (enabled instruments)',url:band.url,type:'audio/mpeg'}); }
    }
    const noRecording=!sources.length; const audioOnly=sources.length>0 && sources.every(s=>s.type.startsWith('audio'));
    return { status: practice?.band.status==='preparing'?'converting':noRecording?'unavailable':audioOnly?'ready':this.status, message: practice ? (practice.band.status==='ready'?'Performance mix is ready. Instrument tracks use the same MuseScore timeline.':practice.band.message) : noRecording?'No recording added for this song. Charts and live cues are available.':audioOnly?'Original audio is available.':this.message, sources, tracks, preferredSource, practice };

  }

  private defaultParts(song: Song) {
    return song.practiceAudio!.tracks.filter(t => !song.practiceAudio!.excludedParts.includes(t.partId) && song.parts.find(p=>p.id===t.partId)?.performanceEnabled !== false).map(t=>t.partId).sort();
  }

  async mix(value: unknown, retry = false): Promise<PracticeMix> {
    const song=this.options.song?.(), audio=song?.practiceAudio;
    if (!song || !audio) throw new Error('This song has no exported instrument practice tracks.');
    if (!Array.isArray(value) || !value.length || value.length>64 || value.some(id=>typeof id!=='string')) throw new Error('Choose one or more practice instruments.');
    const parts=[...new Set(value as string[])].sort();
    if (parts.some(id=>!audio.tracks.some(t=>t.partId===id))) throw new Error('Unknown practice instrument.');
    const enabled=this.defaultParts(song), keyOf=(ids:string[])=>[...ids].sort().join('|');
    const allowed=new Set([keyOf(enabled),...enabled.map(id=>keyOf(enabled.filter(p=>p!==id))),...song.parts.map(p=>keyOf(enabled.filter(id=>song.parts.find(q=>q.id===id)?.family===p.family)))]);
    if (parts.length!==1 && !allowed.has(keyOf(parts))) throw new Error('Choose the performance band, a section, or the band without one instrument.');
    if (parts.length===1) return {status:'ready',url:audio.tracks.find(t=>t.partId===parts[0])!.url,message:'Instrument track is ready.',parts};
    const hash=createHash('sha256').update(JSON.stringify(['limited-mix-v1',song.id,song.edition?.sourceHash,parts,audio.tracks])).digest('hex').slice(0,24);
    const dir=path.join(this.dataDir,'media'), file=path.join(dir,`practice-${hash}.mp3`), url=`${this.mediaPrefix}/practice-${hash}.mp3`;
    if (await exists(file)) return {status:'ready',url,message:'Practice mix is ready.',parts};
    const previous=this.mixes.get(hash);
    if (previous && !(retry && previous.status==='failed')) return {...previous};
    const state:PracticeMix={status:'preparing',url,message:'Preparing this practice mix. Solo tracks are available immediately.',parts}; this.mixes.set(hash,state);
    const job=this.mixQueue.then(async()=>{
      const temp=path.join(dir,`practice-${hash}.preparing.mp3`);
      try {
        await mkdir(dir,{recursive:true});const args=['-nostdin','-y'];
        for(const id of parts) {
          const track=audio.tracks.find(t=>t.partId===id)!;
          if(!track.url.startsWith(this.assetPrefix+'/')) throw new Error('Practice tracks must belong to this arrangement.');
          const input=safePath(path.join(this.seedDir,'assets'),track.url.slice(this.assetPrefix.length+1));
          if(!input || !await exists(input)) throw new Error(`Missing practice audio: ${id}`);
          args.push('-i',input);
        }
        // Keep the exported instrument balance; limit peaks with delay compensation. No leading trim.
        const inputs=parts.map((_,i)=>`[${i}:a]`).join('');
        args.push('-filter_complex',`${inputs}amix=inputs=${parts.length}:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0:latency=1[mix]`,'-map','[mix]','-c:a','libmp3lame','-b:a','192k',temp);
        if(this.options.run) await this.options.run(args); else await this.run(args);
        await atomicRename(temp,file);state.status='ready';state.message='Practice mix is ready.';
      } catch(error) { state.status='failed';state.message=(error as NodeJS.ErrnoException).code==='ENOENT'?'FFmpeg is needed for band/section mixes. Docker includes it; solo exports can still play.':'Could not prepare the mix. Check the server media files and retry.'; await rm(temp,{force:true}).catch(()=>{}); }
    });
    this.mixQueue=job.catch(()=>{}); return {...state};
  }

  convert(): Promise<void> {

    if (this.running) return this.running;

    this.running = this.prepare().finally(() => { this.running = undefined; }); return this.running;

  }

  private async prepare() {

    const dir = path.join(this.dataDir, 'media'); await mkdir(dir, { recursive: true });

    let input = path.join(this.seedDir, 'assets', 'original.webm');
    if (!await exists(input)) input = path.join(this.seedDir, 'assets', 'original.mp4');

    if (!await exists(input)) { this.status = 'unavailable'; this.message = 'No source video was supplied.'; return; }

    if (await exists(path.join(dir, 'rehearsal.mp4')) && await exists(path.join(dir, 'rehearsal.mp3'))) { this.status = 'ready'; this.message = 'MP4 and MP3 are ready.'; return; }

    this.status = 'converting'; this.message = 'Preparing MP4 and MP3 in the background. You can use the original video meanwhile.';

    try {

      if (!await exists(path.join(dir, 'rehearsal.mp4'))) {

        const temp = path.join(dir, 'preparing.mp4');

        await this.run(['-nostdin', '-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', temp]);

        await atomicRename(temp, path.join(dir, 'rehearsal.mp4'));

      }

      if (!await exists(path.join(dir, 'rehearsal.mp3'))) {

        const temp = path.join(dir, 'preparing.mp3');

        await this.run(['-nostdin', '-y', '-i', path.join(dir, 'rehearsal.mp4'), '-map', '0:a:0', '-c:a', 'libmp3lame', '-q:a', '2', temp]);

        await atomicRename(temp, path.join(dir, 'rehearsal.mp3'));

      }

      this.status = 'ready'; this.message = 'MP4 and MP3 are ready.';

    } catch (error) {

      this.status = 'failed'; this.message = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'FFmpeg was not found. Set FFMPEG_PATH locally, or run the Docker image which includes it.' : 'Conversion failed. Check the container logs and source audio/video.';

      console.error('Media preparation:', (error as Error).message);

      await Promise.all(['preparing.mp4', 'preparing.mp3'].map(f => rm(path.join(dir, f), { force: true }).catch(() => {})));

    }

  }

  private run(args: string[]): Promise<void> {

    return new Promise((resolve, reject) => {

      const child = spawn(this.ffmpeg, ['-hide_banner', '-loglevel', 'error', ...args], { windowsHide: true }); let message = '';

      child.stderr.on('data', b => { message = (message + String(b)).slice(-3000); });

      child.once('error', reject); child.once('exit', code => code === 0 ? resolve() : reject(new Error(message || `FFmpeg exited ${code}`)));

    });

  }

}
