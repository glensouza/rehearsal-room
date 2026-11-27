import React, { useEffect, useRef, useState } from 'react';

import { createRoot } from 'react-dom/client';

import type { Song, SongSummary, MediaState, PracticeMix, Timing, Part, PracticeSection, ChartSystem } from '../../shared/model';

import { currentBar, barTime, formatTime, parseTime, interpolateTimings, validateTimings } from '../../shared/model';

import { followChartRow } from './chart-follow.ts';
import { timingDraftChanged, draftStorageKey, captureTimingDraft, readTimingDraft } from './timing-draft.ts';
import type { TimingDraft } from './timing-draft.ts';
import { PerformanceRoom } from './PerformanceRoom.tsx';
import { InstructionsPage } from './InstructionsPage.tsx';
import './style.css';



const query = new URLSearchParams(location.search);

const readLocal = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };

const newId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const bounded = (n: number, low: number, high: number) => Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : low;

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
async function api<T>(url: string, method = 'GET', payload?: unknown): Promise<T> {

  const res = await fetch(url, { method, headers: payload === undefined ? undefined : { 'Content-Type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload) });

  const data = await res.json(); if (!res.ok) throw new ApiError(data.error || 'Request failed.', res.status); return data;

}

function Icon({ name, size = 20 }: { name: string; size?: number }) {

  const shapes: Record<string, React.ReactNode> = {

    play: <path d="m8 4 12 8-12 8z"/>, pause: <><path d="M8 5v14M16 5v14"/></>,

    prev: <><path d="M5 5v14m14-14L8 12l11 7z"/></>, next: <><path d="M19 5v14M5 5l11 7-11 7z"/></>,

    loop: <><path d="m16 3 4 4-4 4M4 11V9a2 2 0 0 1 2-2h14M8 21l-4-4 4-4m12 0v2a2 2 0 0 1-2 2H4"/></>,

    share: <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-4m-6 8 6 4"/></>,

    score: <><path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h8"/></>,

    check: <path d="m5 12 4 4L19 6"/>, music: <><path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/></>,

  };

  return <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name] || shapes.score}</svg>;

}

function Rehearsal({ songId, defaultSongId, songs, onSongChange, refreshLibrary }: { songId: string; defaultSongId: string; songs: SongSummary[]; onSongChange: (id: string, live: boolean) => void; refreshLibrary: () => Promise<void> }) {
  const songApi = (route: string) => `${route}?song=${encodeURIComponent(songId)}`;
  const [pendingSong, setPendingSong] = useState<string>();
  const [importStatus, setImportStatus] = useState('');

  const [song, setSong] = useState<Song>(); const [media, setMedia] = useState<MediaState>(); const [fatal, setFatal] = useState('');

  const [instructionsOpen, setInstructionsOpen] = useState(query.get('help') === '1');
  const [pendingMixChoice, setPendingMixChoice] = useState('');
  const [role, setRole] = useState<'player' | 'director'>(readLocal('rehearsal.role', 'player'));

  const [partId, setPartId] = useState(query.get('part') || readLocal(`rehearsal.part.${songId}`, readLocal('rehearsal.part', 'alto-saxophone-1')));

  const [tab, setTab] = useState<'chart' | 'timing' | 'notes' | 'performance'>(query.get('mode') === 'performance' ? 'performance' : 'chart');

  const [clock, setClock] = useState(0); const [bar, setBar] = useState(1); const [playing, setPlaying] = useState(false);

  const [speed, setSpeed] = useState(bounded(Number(query.get('speed') || 1), .5, 1.25));

  const [start, setStart] = useState(bounded(Number(query.get('bar') || 1), 1, Number.MAX_SAFE_INTEGER));

  const [end, setEnd] = useState(Math.max(bounded(Number(query.get('bar') || 1),1,Number.MAX_SAFE_INTEGER),bounded(Number(query.get('end') || 8),1,Number.MAX_SAFE_INTEGER)));

  const [loop, setLoop] = useState(query.get('loop') === '1'); const [follow, setFollow] = useState(true);

  const [focus, setFocus] = useState(window.innerWidth < 640); const [zoom, setZoom] = useState(100);

  const [countIn, setCountIn] = useState(0); const [counting, setCounting] = useState(0); const [volume, setVolume] = useState(.8);

  const sourceRef = useRef('');
  const [mixRequest, setMixRequest] = useState<{parts:string[];label:string;choice:string}>();
  const [mixStatus, setMixStatus] = useState('');
  const [selectedMix, setSelectedMix] = useState<{url:string;label:string;choice:string}>();
  const mixGeneration = useRef(0);
  const [source, setSource] = useState(''); const [offset, setOffset] = useState(0);

  const [reauthRequired, setReauthRequired] = useState(false);
  const [pendingSave, setPendingSave] = useState<Partial<Song>>();
  const [recoverableDraft, setRecoverableDraft] = useState<TimingDraft>();
  const [draftBackupAvailable, setDraftBackupAvailable] = useState(true);
  const [unlocked, setUnlocked] = useState(false); const [password, setPassword] = useState(''); const [configured, setConfigured] = useState(true);

  const [toast, setToast] = useState(''); const [busy, setBusy] = useState(false); const [share, setShare] = useState('');

  const [calibrationFollow, setCalibrationFollow] = useState(false);
  const [timingFocus, setTimingFocus] = useState(window.innerWidth < 640);
  const timingPreview = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Timing[]>([]); const [times, setTimes] = useState<Record<number, string>>({}); const [target, setTarget] = useState(1); const [advance, setAdvance] = useState(true);

  const [personal, setPersonal] = useState<PracticeSection[]>(readLocal<PracticeSection[]>(`rehearsal.bookmarks.${songId}`, songId === defaultSongId && songId === 'go-tell-roy-phillippe' ? readLocal('rehearsal.bookmarks', []) : []));

  const [passageName, setPassageName] = useState(''); const [noteText, setNoteText] = useState(''); const [noteScope, setNoteScope] = useState('all');

  const video = useRef<HTMLVideoElement>(null); const songRef = useRef<Song | undefined>(undefined); const pendingSeek = useRef(Number.NaN);

  const playback = useRef({ loop, start, end, offset }); const audioContext = useRef<AudioContext | undefined>(undefined); const timers = useRef<number[]>([]);

  const followRequest = useRef<(() => void) | undefined>(undefined);
  const previousFollow = useRef({ enabled: false, playing: false, tab: '' });
  const viewport = useRef<HTMLDivElement>(null); const rows = useRef(new Map<string, HTMLDivElement>()); const barRef = useRef(1);

  sourceRef.current = source;
  const part = song?.parts.find(p => p.id === partId) || song?.parts[0];

  const system = part?.systems.find(s => s.start <= bar && s.end >= bar); const currentTiming = song?.timings[bar - 1];

  const calibrationBar = calibrationFollow ? bar : target;
  const calibrationSystem = part?.systems.find(s => s.start <= calibrationBar && s.end >= calibrationBar);
  const excludedNames = song?.practiceAudio?.excludedParts.map(id=>song.parts.find(p=>p.id===id)?.name || id).join(' and ') || '';
  const practiceEdition = song && !song.practiceAudio ? songs.find(s=>s.title===song.title+' - Corrected practice' && s.arranger===song.arranger) : undefined;
  const activeMixChoice = selectedMix?.url === source ? selectedMix.choice : media?.practice?.band.status === 'ready' && media.practice.band.url === source ? 'band' : song?.practiceAudio?.tracks.find(track => track.url === source) ? `solo:${song.practiceAudio.tracks.find(track => track.url === source)!.partId}` : '';
  const mixButtonProps = (choice: string) => ({ 'aria-pressed': activeMixChoice === choice, 'aria-busy': pendingMixChoice === choice, className: [activeMixChoice === choice ? 'selected' : '', pendingMixChoice === choice ? 'preparing' : ''].filter(Boolean).join(' ') });
  const estimated = song?.timings.filter(t => !t.verified).length || 0;
  const timingDirty = timingDraftChanged(song, draft, times);

  const notify = (text: string) => setToast(text);
  const measureNumber = (n: number) => Math.round(bounded(n, 1, song?.measures || Number.MAX_SAFE_INTEGER));
  useEffect(() => { try { localStorage.setItem('rehearsal.role', JSON.stringify(role)); } catch {} }, [role]);

  useEffect(() => { const url = new URL(location.href); if (instructionsOpen) url.searchParams.set('help', '1'); else url.searchParams.delete('help'); window.history.replaceState(null, '', url.href); }, [instructionsOpen]);

  function resetDraft(s: Song) { setDraft(s.timings.map(t => ({ ...t }))); setTimes(Object.fromEntries(s.timings.map(t => [t.bar, formatTime(t.seconds, true)]))); }

  useEffect(() => {

    Promise.all([api<Song>(songApi('/api/song')), api<MediaState>(songApi('/api/media')), api<{ director: boolean; configured: boolean }>('/api/session')]).then(([s, m, a]) => {

      setSong(s); songRef.current = s; setMedia(m); setSource(m.practice ? m.preferredSource || '' : m.sources[0]?.url || ''); setUnlocked(a.director); setConfigured(a.configured); resetDraft(s);
      try { const saved = readTimingDraft(window.sessionStorage, s); if (saved && timingDraftChanged(s, saved.timings, saved.times)) setRecoverableDraft(saved); else window.sessionStorage.removeItem(draftStorageKey(s.id)); } catch { setDraftBackupAvailable(false); }

      setPartId(id => s.parts.some(p => p.id === id) ? id : s.parts.find(p => p.id !== 'score')?.id || s.parts[0].id);

      const initial = bounded(Number(query.get('bar') || 1), 1, s.measures); setStart(initial); setEnd(Math.max(initial, bounded(Number(query.get('end') || 8), 1, s.measures))); pendingSeek.current = barTime(s, initial); setBar(initial); setClock(pendingSeek.current);

    }).catch(e => setFatal(e.message));

    const poll = window.setInterval(() => api<MediaState>(songApi('/api/media')).then(m=>{setMedia(m);if(!sourceRef.current && m.preferredSource)setSource(m.preferredSource);}).catch(() => {}), 3000);

    return () => { clearInterval(poll); timers.current.forEach(clearTimeout); void audioContext.current?.close(); };

  }, []);

  useEffect(() => { songRef.current = song; }, [song]);

  useEffect(() => { playback.current = { loop, start, end, offset }; }, [loop, start, end, offset]);

  useEffect(() => { if (video.current) { video.current.playbackRate = speed; video.current.preservesPitch = true; } }, [speed]);

  useEffect(() => { if (video.current) video.current.volume = volume; }, [volume]);

  useEffect(() => { try { localStorage.setItem(`rehearsal.part.${songId}`, JSON.stringify(partId)); } catch {} }, [partId]);

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 6500); return () => clearTimeout(t); } }, [toast]);

  useEffect(() => {

    let id = 0; let last = 0;

    const tick = (stamp: number) => {

      const v = video.current, s = songRef.current, state = playback.current;

      if (v && s && v.readyState > 0) {

        let time = Math.max(0, v.currentTime - state.offset);

        if (!v.paused && state.loop && time >= barTime(s, state.end + 1)) { v.currentTime = barTime(s, state.start) + state.offset; time = barTime(s, state.start); }

        const b = currentBar(s.timings, time); if (barRef.current !== b) { barRef.current = b; setBar(b); }

        if (stamp - last > 80) { setClock(time); last = stamp; }

      }

      id = requestAnimationFrame(tick);

    };

    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id);

  }, []);

  useEffect(() => {
    const previous = previousFollow.current;
    previousFollow.current = { enabled: follow, playing, tab };
    if (!follow || tab !== 'chart' || !system || !viewport.current) { followRequest.current = undefined; return; }
    const parent = viewport.current; const row = rows.current.get(system.id);
    if (!row) return;
    let pending = 0;
    const revealPage = !previous.enabled || previous.tab !== 'chart' || (playing && !previous.playing);
    const reposition = () => {
      pending = 0;
      if (focus) parent.scrollTop = 0;
      else {
        const horizontal = row.querySelector<HTMLDivElement>('.system-scroll');
        const marker = row.querySelector<HTMLButtonElement>('.measure-hit[aria-current="true"]');
        if (horizontal && marker) followChartRow(parent, row, horizontal, marker);
      }
      // Bring the reader back into view when Follow is enabled or playback starts.
      // Its own viewport handles measure-by-measure scrolling from then on.
      if (revealPage) {
        const panel = parent.closest<HTMLElement>('.score-panel');
        const rect = panel?.getBoundingClientRect();
        const footer = document.querySelector<HTMLElement>('.transport')?.getBoundingClientRect();
        const bottom = footer?.height ? footer.top : window.innerHeight;
        if (rect && (rect.top < 0 || rect.top >= bottom || rect.top + 120 > bottom)) panel?.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: 'auto' });
      }
    };
    const schedule = () => { if (!pending) pending = requestAnimationFrame(reposition); };
    followRequest.current = schedule;
    const observer = typeof window.ResizeObserver === 'function' ? new window.ResizeObserver(schedule) : undefined;
    observer?.observe(parent); observer?.observe(row);
    const notation = row.querySelector<HTMLElement>('.notation, .focused-clip'); if (notation) observer?.observe(notation);
    window.addEventListener('resize', schedule); schedule();
    return () => { cancelAnimationFrame(pending); observer?.disconnect(); window.removeEventListener('resize', schedule); if (followRequest.current === schedule) followRequest.current = undefined; };
  }, [bar, system?.id, follow, focus, partId, zoom, tab, playing]);

  useEffect(() => {
    if (tab !== 'timing' || timingFocus || !calibrationSystem) return;
    const inner = timingPreview.current?.querySelector<HTMLDivElement>('.system-scroll');
    const box = calibrationSystem.measures.find(m => m.bar === calibrationBar);
    if (inner && box) inner.scrollTo({ left: Math.max(0, (box.left + box.width / 2) * inner.scrollWidth - inner.clientWidth / 2), behavior: 'smooth' });
  }, [tab, calibrationBar, calibrationSystem?.id, partId, timingFocus, zoom]);

  function selectCalibrationMeasure(n: number) {
    setCalibrationFollow(false);
    setTarget(Math.round(bounded(n, 1, song?.measures || 91)));
  }
  function openTimingEditor() {
    setTarget(bar); setCalibrationFollow(false); setLoop(false); setTab('timing');
  }

  useEffect(() => {
    if (!song || draft.length !== song.measures) return;
    try {
      if (timingDirty) window.sessionStorage.setItem(draftStorageKey(song.id), JSON.stringify(captureTimingDraft(song, draft, times)));
      else if (!recoverableDraft) window.sessionStorage.removeItem(draftStorageKey(song.id));
      setDraftBackupAvailable(true);
    } catch { setDraftBackupAvailable(false); }
  }, [song, draft, times, timingDirty, recoverableDraft]);
  useEffect(() => {
    if (!timingDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [timingDirty]);

  function stopCount() { timers.current.forEach(clearTimeout); timers.current = []; setCounting(0); void audioContext.current?.close().catch(() => {}); audioContext.current = undefined; }

  async function playNow() {

    const v = video.current; if (!v) return;

    try { await v.play(); } catch { notify('Playback could not start. Choose another recording format or tap Play again.'); }

  }

  async function togglePlay() {

    const v = video.current; if (!v) return;

    if (counting) { stopCount(); return; }

    if (!v.paused) { v.pause(); return; }

    if (loop && song && (clock < barTime(song, start) || clock >= barTime(song, end + 1))) seekBar(start);

    if (!countIn || !song) { await playNow(); return; }

    stopCount();

    try {

      const ctx = new AudioContext(); audioContext.current = ctx; await ctx.resume();

      const seconds = Math.max(.3, Math.min(1.5, (barTime(song, bar + 1) - barTime(song, bar)) / 4)); const at = ctx.currentTime + .06;

      for (let n = 0; n < countIn; n++) {

        const osc = ctx.createOscillator(), gain = ctx.createGain(); osc.frequency.value = n % 4 === 0 ? 1000 : 700;

        gain.gain.setValueAtTime(.12, at + n * seconds); gain.gain.exponentialRampToValueAtTime(.001, at + n * seconds + .06);

        osc.connect(gain); gain.connect(ctx.destination); osc.start(at + n * seconds); osc.stop(at + n * seconds + .07);

        timers.current.push(window.setTimeout(() => setCounting(n % 4 + 1), 60 + n * seconds * 1000));

      }

      setCounting(1); timers.current.push(window.setTimeout(() => { setCounting(0); void playNow(); }, 60 + countIn * seconds * 1000));

    } catch { setCounting(0); notify('Count-in is unavailable in this browser.'); }

  }

  function seekTime(time: number) {

    const v = video.current; setClock(time); if (song) { const b = currentBar(song.timings, time); setBar(b); barRef.current = b; }

    pendingSeek.current = time;

    if (v && v.readyState > 0) { v.currentTime = Math.max(0, time + offset); pendingSeek.current = Number.NaN; }

  }

  function seekBar(n: number) {

    if (!song) return; n = Math.round(bounded(n, 1, song.measures)); stopCount();

    if (loop && (n < start || n > end)) setLoop(false);

    seekTime(barTime(song, n));

  }

  async function preparePracticeMix(parts: string[], label: string, choice: string) {
    const generation=++mixGeneration.current;setPendingMixChoice(choice);setMixRequest(undefined);setMixStatus(`Preparing ${label.toLowerCase()}...`);
    try {
      const result=await api<PracticeMix>(songApi('/api/media/mix'),'POST',{parts,retry:true});
      if(generation!==mixGeneration.current)return;
      if(result.status==='ready') {setSelectedMix({url:result.url,label,choice});chooseSource(result.url,true);setPendingMixChoice('');setMixStatus(label+' ready. Press Play.');}
      else if(result.status==='failed'){setMixStatus(result.message);setPendingMixChoice('');}
      else setMixRequest({parts,label,choice});
    } catch(e) {if(generation===mixGeneration.current){setMixStatus((e as Error).message);setPendingMixChoice('');}}
  }
  useEffect(()=>{
    if(!mixRequest)return;let disposed=false;let running=false;const generation=mixGeneration.current;
    const timer=window.setInterval(async()=>{
      if(running)return;running=true;
      try {
        const result=await api<PracticeMix>(songApi('/api/media/mix'),'POST',{parts:mixRequest.parts});
        if(disposed || generation!==mixGeneration.current)return;
        if(result.status==='ready') {setSelectedMix({url:result.url,label:mixRequest.label,choice:mixRequest.choice});chooseSource(result.url,true);setPendingMixChoice('');setMixStatus(mixRequest.label+' ready. Press Play.');setMixRequest(undefined);}
        if(result.status==='failed') {setMixStatus(result.message);setMixRequest(undefined);setPendingMixChoice('');}
      } catch(e) {if(!disposed && generation===mixGeneration.current){setMixStatus((e as Error).message);setMixRequest(undefined);setPendingMixChoice('');}}
      finally {running=false;}
    },1000);
    return ()=>{disposed=true;clearInterval(timer);};
  },[mixRequest]);

  function chooseSource(value: string, fromMix = false) {
    if (!fromMix) { mixGeneration.current++; setMixRequest(undefined); setPendingMixChoice(''); }
    video.current?.pause();

    const track = media?.tracks.find(t => t.url === value); pendingSeek.current = clock; setOffset(track?.offset || 0); setSource(value); setPlaying(false); stopCount();

  }

  async function save(payload: Partial<Song>) {
    if (!song) return;
    setBusy(true);
    try {
      const result = await api<Song>(songApi('/api/song'), 'PUT', { revision: song.revision, ...payload });
      setSong(result); if (payload.timings) resetDraft(result); setPendingSave(undefined); setReauthRequired(false); notify('Saved for the band.');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setPendingSave(payload); setUnlocked(false); setReauthRequired(true);
        notify('Your session expired. Your draft is kept. Unlock again to finish saving.');
      } else if (e instanceof ApiError && e.status === 409) notify('The saved map changed in another session. Your draft is kept; download a draft backup before reconciling the changes.');
      else notify((e as Error).message);
    } finally { setBusy(false); }
  }
  async function login(event: React.FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      await api('/api/session', 'POST', { password }); setUnlocked(true); setPassword(''); setReauthRequired(false);
      const retry = pendingSave; setPendingSave(undefined);
      if (retry) await save(retry); else notify('Director editing unlocked.');
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  }
  function downloadDraft(value?: TimingDraft) {
    if (!song) return;
    const contents = value || captureTimingDraft(song, draft, times);
    const url = URL.createObjectURL(new Blob([JSON.stringify(contents, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'timing-draft-recovery.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function restoreDraft() {
    if (!song || !recoverableDraft || recoverableDraft.baseRevision !== song.revision) return;
    setDraft(recoverableDraft.timings.map(t => ({ ...t }))); setTimes({ ...recoverableDraft.times });
    setTarget(recoverableDraft.timings.find(t => !t.verified)?.bar || song.measures); setRecoverableDraft(undefined); setRole('director'); setTab('timing'); setLoop(false);
    notify('Restored unsaved timing changes. Unlock if needed, then save the timing map.');
  }

  function markTime() {
    const markedBar = calibrationBar;
    const now = Math.max(0, video.current && video.current.readyState > 0 ? video.current.currentTime - offset : clock);
    setTimes(t => ({ ...t, [markedBar]: formatTime(now, true) }));
    setDraft(t => t.map(x => x.bar === markedBar ? { ...x, seconds: now, verified: true } : x));
    setCalibrationFollow(false);
    setTarget(advance ? Math.min(song?.measures || 91, markedBar + 1) : markedBar);
  }

  function getDraft() { const result = draft.map(t => ({ ...t, seconds: parseTime(times[t.bar]) })); if (song) validateTimings(result, song.measures, song.duration); return result; }

  function saveTimingMap() {
    try { void save({ timings: getDraft() }); } catch (e) { notify((e as Error).message); }
  }
  function applySection(s: PracticeSection) { setStart(s.start); setEnd(s.end); setSpeed(s.speed); setLoop(true); if (s.part !== 'score' || role === 'director') setPartId(s.part); seekBar(s.start); }

  function bookmark(publish = false) {

    if (!passageName.trim()) { notify('Give this passage a name first.'); return; }

    const p = { id: newId(), title: passageName.trim(), start, end, speed, part: partId };

    if (publish && song) void save({ sections: [...song.sections, p] });

    else { const list = [...personal, p]; setPersonal(list); try { localStorage.setItem(`rehearsal.bookmarks.${songId}`, JSON.stringify(list)); } catch { notify('Browser storage is full.'); } }

    setPassageName('');

  }

  function requestSong(id: string) {
    if (id === songId) return;
    if (timingDirty || recoverableDraft) { setPendingSong(id); return; }
    video.current?.pause(); stopCount(); onSongChange(id, tab === 'performance');
  }
  async function importFolder(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const all = Array.from(files), manifest = all.find(f => f.name === 'song.json');
      if (!manifest) throw new Error('Choose a prepared arrangement folder containing song.json and assets/.');
      const base = manifest.webkitRelativePath.slice(0, -'song.json'.length);
      const {id} = await api<{id:string}>('/api/library','POST',JSON.parse(await manifest.text()));
      const assets = all.map(file => ({file,relative:file.webkitRelativePath.slice(base.length)})).filter(item => item.relative.startsWith('assets/'));
      if (!assets.length || assets.length > 1200) throw new Error('The folder must contain 1?1200 chart, PDF or media files inside assets/.');
      for(let i=0;i<assets.length;i+=4) {
        setImportStatus(`Importing ${Math.min(i+4,assets.length)} of ${assets.length} files?`);
        await Promise.all(assets.slice(i,i+4).map(async ({file,relative}) => {
          const response=await fetch(`/api/library/${id}/asset?file=${encodeURIComponent(relative.slice(7))}`,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:file});
          const result=await response.json(); if (!response.ok) { if(response.status===401) setUnlocked(false); throw new Error(result.error || 'Asset upload failed.'); }
        }));
      }
      await api(`/api/library/${id}/finish`,'POST',{}); await refreshLibrary(); setImportStatus('Song added. Choose it from the song library.');
    } catch(e) { if(e instanceof ApiError && e.status===401) setUnlocked(false); setImportStatus((e as Error).message); }
    finally { setBusy(false); }
  }

  function openPerformance() { video.current?.pause(); stopCount(); setPlaying(false); setTab('performance'); }

  async function shareLink() {

    const url = new URL(location.href); url.search = new URLSearchParams({ song: songId, part: partId, bar: String(start), end: String(end), speed: String(speed), loop: loop ? '1' : '0' }).toString(); setShare(url.href);

    try { await navigator.clipboard.writeText(url.href); notify('Practice link copied.'); } catch { notify('Select and copy the practice link below.'); }

  }

  useEffect(() => {

    const handler = (e: KeyboardEvent) => {

      const element = e.target as HTMLElement;
      if (instructionsOpen || reauthRequired || recoverableDraft || pendingSong || tab === 'performance') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || element.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(element.tagName)) return;
      if (e.code === 'KeyM' && tab === 'timing' && unlocked && source && !busy) {
        e.preventDefault(); if (!e.repeat) markTime(); return;
      }
      if (element.tagName === 'BUTTON') return;

      if (e.code === 'Space') { e.preventDefault(); void togglePlay(); }

      if (e.code === 'ArrowRight') { e.preventDefault(); seekBar(bar + 1); }

      if (e.code === 'ArrowLeft') { e.preventDefault(); seekBar(bar - 1); }

      if (e.key.toLowerCase() === 'l') setLoop(l => !l);

    };

    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);

  });

  function unlockPanel() {

    return <form className="unlock" onSubmit={login}><strong>Director editing</strong><p>{configured ? 'Unlock to publish notes and correct the recording map.' : 'Set DIRECTOR_PASSWORD on the server to enable editing.'}</p><div className="input-row"><input type="password" autoComplete="current-password" aria-label="Director password" autoFocus={reauthRequired} placeholder="Director password" value={password} onChange={e => setPassword(e.target.value)}/><button className="primary" disabled={busy || !configured}>Unlock</button></div></form>;

  }

  function chartRow(s: ChartSystem, focused = false, shownBar = bar, selectMeasure: (n: number) => void = seekBar) {

    const active = s.measures.find(m => m.bar === shownBar); const chosen = focused ? active : undefined;

    return <div key={s.id} className={`chart-system ${active ? 'active-system' : ''}`} ref={node => { if (node) rows.current.set(s.id, node); else rows.current.delete(s.id); }}>

      <div className="system-label"><span>{focused ? `Measure ${shownBar}` : `Measures ${s.start}-${s.end}`}{active?.restSpan ? ` - Rest ${shownBar-active.restSpan.start+1} of ${active.restSpan.end-active.restSpan.start+1}` : ''}</span>{active && <span className="live-label">{tab === 'timing' ? (calibrationFollow ? 'FOLLOWING' : 'MARKING') : playing ? 'PLAYING' : 'SELECTED'}</span>}</div>

      <div className="system-scroll">

        {chosen ? <div className="focused-clip" style={{ aspectRatio: `${chosen.width * s.width}/${s.height}` }}><img src={s.image} alt={`${part?.name}, measure ${shownBar}`} onLoad={() => followRequest.current?.()} style={{ width: `${100 / chosen.width}%`, left: `${-chosen.left / chosen.width * 100}%` }}/><div className="focus-border"/></div> :

        <div className={`notation ${partId === 'score' ? 'conductor' : ''}`} style={{ width: `${zoom}%` }}>

          <img src={s.image} width={s.width} height={s.height} loading="lazy" onLoad={() => followRequest.current?.()} alt={`${part?.name}, measures ${s.start} to ${s.end}`}/>

          {s.measures.filter(m=>!m.restSpan || m.bar===m.restSpan.start).map(original => { const selected=original.restSpan && shownBar>=original.restSpan.start && shownBar<=original.restSpan.end; const m=selected?{...original,bar:shownBar}:original; return <button key={original.bar} aria-label={tab === 'timing' ? `Show measure ${m.bar} for timing` : `Go to measure ${m.bar}`} aria-current={m.bar === shownBar ? 'true' : undefined} className={`measure-hit ${m.bar === shownBar ? 'highlight' : ''}`} style={{ left: `${m.left * 100}%`, width: `${Math.min(m.width, 1 - m.left) * 100}%` }} onClick={() => selectMeasure(m.bar)}><span>{m.bar}</span></button>;})}

        </div>}

      </div>

    </div>;

  }

  if (fatal) return <main className="error-screen"><h1>Rehearsal Room</h1><p>Could not load the rehearsal: {fatal}</p><button onClick={() => location.reload()}>Try again</button></main>;

  if (!song || !part) return <main className="error-screen"><div className="brand-mark"><Icon name="music"/></div><h1>Opening the rehearsal room…</h1></main>;

  return <>

    <header className="topbar"><a className="brand" href="/"><span className="brand-mark"><Icon name="music"/></span><span>Rehearsal<span className="brand-light"> Room</span></span></a>
      <div className="role-switch" aria-label="Rehearsal view">
        <button aria-pressed={!instructionsOpen && role==='player'} className={!instructionsOpen && role==='player'?'selected':''} onClick={()=>{setInstructionsOpen(false);setRole('player');if(tab!=='performance')setTab('chart');if(partId==='score')setPartId(song.parts.find(p=>p.id!=='score')?.id||song.parts[0].id);}}>Player</button>
        <button aria-pressed={!instructionsOpen && role==='director'} className={!instructionsOpen && role==='director'?'selected':''} onClick={()=>{setInstructionsOpen(false);setRole('director');if(tab!=='performance')setTab('chart');setPartId(song.parts.find(p=>p.id==='score')?.id||song.parts[0].id);}}>Director</button>
        <button aria-pressed={instructionsOpen} className={instructionsOpen?'selected':''} onClick={()=>{video.current?.pause();stopCount();setInstructionsOpen(true);window.scrollTo?.({top:0});}}>Instructions</button>
      </div>
      <button className="share-top" hidden={instructionsOpen} onClick={()=>void shareLink()}><Icon name="share" size={17}/><span>Share practice</span></button>
    </header>
    {instructionsOpen && <InstructionsPage onClose={()=>setInstructionsOpen(false)}/>}

    <main hidden={instructionsOpen} className={tab === 'timing' && unlocked ? 'workspace calibrating-workspace' : 'workspace'}>

      <section className="song-library" aria-label="Song library"><label htmlFor="song-library">Song library<select id="song-library" value={songId} disabled={busy} onChange={e => requestSong(e.target.value)}>{songs.map(s => <option key={s.id} value={s.id}>{s.title} ? {s.arranger}</option>)}</select></label><button onClick={() => void refreshLibrary().catch(e => notify(e.message))}>Refresh library</button>{role === 'director' && <details><summary>Add an arrangement</summary><p>Import a prepared folder containing song.json, chart images, PDFs and an optional recording. MusicXML/PDF conversion into mapped charts is still a preparation step.</p>{unlocked ? <label className="folder-import">Arrangement folder<input type="file" multiple disabled={busy} ref={node => node?.setAttribute('webkitdirectory','')} onChange={e => void importFolder(e.target.files)}/></label> : unlockPanel()}{importStatus && <p role="status">{importStatus}</p>}</details>}</section>

      <section className="song-heading"><div><p className="eyebrow">YOUR NEXT GREAT REHEARSAL</p><h1>{song.title}</h1><p className="song-meta">Traditional <span>·</span> Arr. {song.arranger} <span>·</span> {song.measures} measures</p></div><div className="part-picker" hidden={tab === 'performance'}><label htmlFor="part">Your chart</label><select id="part" value={partId} onChange={e => { setPartId(e.target.value); setFollow(true); }}>{[...new Set(song.parts.map(p => p.family))].map(f => <optgroup label={f} key={f}>{song.parts.filter(p => p.family === f).map(p => <option key={p.id} value={p.id}>{p.name}{p.reviewStatus==='unreviewed'?' (unreviewed)':''}</option>)}</optgroup>)}</select></div></section>

      {song.edition && <div className="edition-banner"><strong>{song.edition.label}</strong><span>{excludedNames ? `${excludedNames} are unreviewed and excluded from the performance mix.` : 'All imported instruments are enabled for performance.'} MIDI-derived timings belong to this MuseScore audio.</span><div><a href={song.edition.musicxml} download>MusicXML</a><a href={song.edition.midi} download>MIDI</a></div></div>}

      {!!estimated && tab !== 'performance' && <div className="timing-banner"><span className="banner-symbol">!</span><div><strong>Saved timing map needs verification</strong><span>{estimated} saved bar starts are estimated. Unsaved editor changes do not affect playback yet.</span></div>{role === 'director' && <button onClick={openTimingEditor}>Review timing</button>}</div>}

      <div className={tab === 'performance' ? 'layout performance-layout' : 'layout'}>

        <section className="score-panel">

          <div className="panel-tabs"><div role="tablist" aria-label="Rehearsal workspace">{(['chart','performance','notes',...(role === 'director' ? ['timing'] : [])] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => t === 'timing' ? openTimingEditor() : t === 'performance' ? openPerformance() : setTab(t as typeof tab)}>{t === 'chart' ? 'Chart' : t === 'performance' ? 'Live performance' : t === 'notes' ? 'Rehearsal notes' : 'Timing editor'}</button>)}</div><a href={part.pdf} target="_blank" rel="noreferrer" className="download-link"><Icon name="score" size={16}/>PDF</a></div>

          {tab === 'performance' && <PerformanceRoom hidden={instructionsOpen} song={song} director={role === 'director'} unlocked={unlocked} unlock={unlockPanel()} expired={() => setUnlocked(false)} blocked={reauthRequired || !!recoverableDraft || !!pendingSong} onSongCue={requestSong}/>}

          {tab === 'chart' && <>

            <div className="chart-toolbar"><div className="chart-title"><strong>{part.name}</strong><small>{part.reviewStatus==='unreviewed'?'Unreviewed ? excluded from performance mix':song.edition?'Corrected MuseScore notation':'Original written pitches'}</small></div><div className="chart-tools"><button className={focus ? 'toggle on' : 'toggle'} onClick={() => setFocus(f => !f)}>{focus ? 'Measure view' : 'Full chart'}</button><button className={follow ? 'toggle on' : 'toggle'} aria-label="Follow playback" aria-pressed={follow} onClick={() => setFollow(f => !f)}>{follow ? 'Following' : 'Follow playback'}</button><label className="zoom"><span>Zoom</span><select value={zoom} onChange={e => setZoom(Number(e.target.value))} aria-label="Chart zoom">{[75,100,125,150,200].map(n => <option key={n} value={n}>{n}%</option>)}</select></label></div></div>

          {song.practiceAudio && <section className="card practice-mixer practice-toolbar" aria-label="Instrument practice mixes"><h2>Practice your part</h2><p>{partId==='score'?'Choose an instrument under Your chart to enable Solo and Band without my instrument.':'Choose how to rehearse with your instrument tracks.'}</p><div className="mix-buttons"><button {...mixButtonProps('band')} onClick={()=>void preparePracticeMix(media?.practice?.defaultParts || song.practiceAudio!.tracks.filter(t=>!song.practiceAudio!.excludedParts.includes(t.partId)).map(t=>t.partId),'Performance band','band')}>Performance band</button><button {...mixButtonProps(`solo:${partId}`)} disabled={partId==='score'} onClick={()=>void preparePracticeMix([partId],`${part.name} solo`,`solo:${partId}`)}>Solo my instrument</button><button {...mixButtonProps(`minus:${partId}`)} disabled={partId==='score' || !media?.practice?.defaultParts.includes(partId) || (media?.practice?.defaultParts.length || 0)<2} onClick={()=>void preparePracticeMix(media!.practice!.defaultParts.filter(id=>id!==partId),`Band without ${part.name}`,`minus:${partId}`)}>Band without my instrument</button></div><div className="section-mixes">{[...new Set(song.parts.filter(p=>p.id!=='score'&&p.performanceEnabled!==false).map(p=>p.family))].map(family=><button key={family} {...mixButtonProps(`section:${family}`)} onClick={()=>void preparePracticeMix(song.practiceAudio!.tracks.filter(t=>!song.practiceAudio!.excludedParts.includes(t.partId)&&song.parts.find(p=>p.id===t.partId)?.family===family).map(t=>t.partId),family,`section:${family}`)}>{family}</button>)}</div><p className="mix-status" role="status">{mixStatus || media?.practice?.band.message}</p>{selectedMix && selectedMix.url===source && <a href={selectedMix.url} download>Download this mix</a>}<p className="muted">{excludedNames ? `${excludedNames} stay out of the default band and section mixes.` : 'The performance band includes all enabled instruments.'}{excludedNames && ' Their unreviewed solo exports remain available in Recording format.'}</p></section>}

            {practiceEdition && <div className="practice-upgrade"><span>Instrument practice tracks are available in the corrected edition.</span><button onClick={()=>requestSong(practiceEdition.id)}>Open corrected practice</button></div>}

            <div className={`chart-viewport ${focus ? 'focus-view' : ''}`} ref={viewport} tabIndex={0} aria-label="Scrollable instrument chart">{focus && system ? chartRow(system, true) : part.systems.map(s => chartRow(s))}</div>

            <div className="chart-caption"><span className="highlight-swatch"/> Follow keeps the playing measure in view. Turn it off to browse; tap any measure to seek.<span className="continued-tip"> Continued lines inherit the preceding clef and key.</span></div>

          </>}

          {tab === 'notes' && <div className="notes-area"><h2>Notes for the next run</h2><p className="muted">Instructions from the director, attached to a measure.</p>{song.notes.filter(n => n.part === 'all' || n.part === partId || role === 'director').map(n => <article className="note" key={n.id}><button onClick={() => { seekBar(n.bar); setTab('chart'); }}>m. {n.bar}</button><div><small>{n.part === 'all' ? 'Everyone' : song.parts.find(p => p.id === n.part)?.name}</small><p>{n.text}</p></div>{unlocked && role === 'director' && <button className="text-button" onClick={() => void save({ notes: song.notes.filter(x => x.id !== n.id) })}>Remove</button>}</article>)}{!song.notes.length && <div className="empty-state"><Icon name="score" size={35}/><h3>A clear note makes a better rehearsal.</h3><p>No director notes yet. Your director can add instructions here.</p></div>}{role === 'director' && (unlocked ? <form className="note-form" onSubmit={e => { e.preventDefault(); if (noteText.trim()) { void save({ notes: [...song.notes, { id: newId(), bar, part: noteScope, text: noteText.trim() }] }); setNoteText(''); } }}><label>Note at measure {bar}<textarea value={noteText} maxLength={2000} required placeholder="What should the players listen for?" onChange={e => setNoteText(e.target.value)}/></label><div className="input-row"><select aria-label="Note audience" value={noteScope} onChange={e => setNoteScope(e.target.value)}><option value="all">Everyone</option>{song.parts.slice(1).map(p => <option key={p.id} value={p.id}>{p.name}{p.reviewStatus==='unreviewed'?' (unreviewed)':''}</option>)}</select><button className="primary" disabled={busy}>Publish note</button></div></form> : unlockPanel())}</div>}

          {tab === 'timing' && <div className="timing-area"><h2>Make every downbeat count.</h2><p className="muted">{song.timingNotice}</p>
            <section className="timing-chart" aria-label="Chart while editing timing">
              <div className="timing-chart-toolbar">
                <div><strong>{part.name}</strong><small>Measure <b data-testid="timing-chart-measure">{calibrationBar}</b> ? {calibrationFollow ? 'From saved timing map' : 'Measure being marked'}</small></div>
                <div className="timing-chart-options">
                  <button className={calibrationFollow ? 'toggle on' : 'toggle'} aria-label="Follow recording in timing chart" aria-pressed={calibrationFollow} onClick={() => { if (calibrationFollow) setTarget(bar); setCalibrationFollow(f => !f); }}>{calibrationFollow ? 'Following recording' : 'Follow recording'}</button>
                  <button className={timingFocus ? 'toggle on' : 'toggle'} aria-label="Toggle timing chart measure view" aria-pressed={timingFocus} onClick={() => setTimingFocus(f => !f)}>{timingFocus ? 'Measure view' : 'Full system'}</button>
                </div>
              </div>
              <div className="timing-chart-preview" ref={timingPreview} tabIndex={0} aria-label="Scrollable timing chart">{calibrationSystem && chartRow(calibrationSystem, timingFocus, calibrationBar, selectCalibrationMeasure)}</div>
              <div className="timing-chart-navigation">
                <button aria-label="Previous measure to mark" disabled={calibrationBar <= 1} onClick={() => selectCalibrationMeasure(calibrationBar - 1)}><Icon name="prev" size={17}/><span>Previous</span></button>
                <p>{calibrationFollow ? 'Following the saved map. Select a measure to pin it for correction.' : `Pinned to measure ${calibrationBar}. Selecting a measure here does not seek the recording.`}</p>
                <button aria-label="Next measure to mark" disabled={calibrationBar >= song.measures} onClick={() => selectCalibrationMeasure(calibrationBar + 1)}><span>Next</span><Icon name="next" size={17}/></button>
              </div>
            </section>
            {!unlocked ? (reauthRequired ? null : unlockPanel()) : <>

            <p className={timingDirty ? 'timing-draft-status unsaved' : 'timing-draft-status'} role="status">{timingDirty ? (draftBackupAvailable ? 'Unsaved timing changes. A recovery copy is kept in this browser tab; save to update the band.' : 'Unsaved timing changes. Save before refreshing; browser draft storage is unavailable.') : 'Timing map matches the saved version.'}</p>
            <p className="calibration-location-hint">Use the fixed <strong>Mark</strong> button at the bottom, or press <kbd>M</kbd> on each downbeat. The controls stay in place as the chart advances.</p>

            <div className="timing-actions"><button onClick={() => { try { const r = interpolateTimings(getDraft()); setDraft(r); setTimes(Object.fromEntries(r.map(t => [t.bar,formatTime(t.seconds,true)]))); notify('Interpolated between verified anchors. Intermediate bars remain estimated.'); } catch(e) { notify((e as Error).message); } }}>Interpolate between verified bars</button><button onClick={() => downloadDraft()}>Download draft backup</button></div>

            <p className="small muted">Mark audible downbeats, not video page changes. Interpolation assumes even timing between anchors; add more anchors around rubato and held notes.</p>

            <div className="timing-table"><table><thead><tr><th>Measure</th><th>Start m:ss.sss</th><th>Verified</th><th>Listen</th></tr></thead><tbody>{draft.map(t => <tr key={t.bar} className={t.bar === calibrationBar ? 'current-row' : ''}><th><button className="timing-measure-select" aria-label={`Show measure ${t.bar} in timing chart`} onClick={() => selectCalibrationMeasure(t.bar)}>{t.bar}</button></th><td><input aria-label={`Measure ${t.bar} start`} value={times[t.bar] || ''} onChange={e => { setTimes(v => ({...v,[t.bar]:e.target.value})); setDraft(v => v.map(x => x.bar === t.bar ? {...x,verified:false} : x)); }}/></td><td><input type="checkbox" aria-label={`Measure ${t.bar} verified`} checked={t.verified} onChange={e => setDraft(v => v.map(x => x.bar === t.bar ? {...x,verified:e.target.checked} : x))}/></td><td><button onClick={() => { try { selectCalibrationMeasure(t.bar); seekTime(parseTime(times[t.bar])); } catch(e) { notify((e as Error).message); } }} aria-label={`Listen to measure ${t.bar}`}><Icon name="play" size={14}/></button></td></tr>)}</tbody></table></div>

          </>}</div>}

        </section>

        <aside className="sidebar" hidden={tab === 'performance'}>

          <section className="card recording"><div className="card-heading"><p className="eyebrow">{media?.practice?'MUSESCORE PRACTICE':'REFERENCE RECORDING'}</p><span className="source-badge">{media?.tracks.some(t => t.url === source) ? "Instrument render" : media?.practice ? "Practice audio" : "Original ensemble"}</span></div><div className={`media-frame ${(/\.(mp3|wav|m4a)$/.test(source)) ? 'audio-only' : ''}`}><video ref={video} src={source || undefined} preload="metadata" playsInline poster={song.parts.find(p=>p.id==='score')?.systems[0]?.image} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => notify('This browser could not play the selected file. Try MP4 or MP3 after conversion.')} onLoadedMetadata={() => { const v = video.current; if (v) { v.playbackRate = speed; v.volume = volume; v.preservesPitch = true; if (Number.isFinite(pendingSeek.current)) { v.currentTime = Math.max(0,pendingSeek.current+offset); pendingSeek.current=Number.NaN; } } }}/>{(/\.(mp3|wav|m4a)$/.test(source)) && <div className="audio-cover"><Icon name="music" size={38}/><span>Audio practice</span></div>}</div><label className="source-select">Recording format<select value={source} onChange={e => chooseSource(e.target.value)}>{!source && <option value="" disabled>{media?.practice?'Preparing performance mix?':'Choose a recording'}</option>}{selectedMix && !media?.sources.some(s=>s.url===selectedMix.url) && !media?.tracks.some(t=>t.url===selectedMix.url) && <option value={selectedMix.url}>{selectedMix.label}</option>}{media?.sources.map(s => <option key={s.url} value={s.url}>{s.label}</option>)}{!!media?.tracks.length && <optgroup label="Separate tracks">{media.tracks.map(t => <option key={t.id} value={t.url}>{t.name}</option>)}</optgroup>}</select></label><p className="media-status">{media?.message}</p><div className="download-row">{media?.sources.filter(s => !s.url.endsWith('.webm')).map(s => <a key={s.url} href={s.url} download>{`Download ${s.url.split('.').at(-1)?.toUpperCase()}`}</a>)}</div>{role === 'director' && unlocked && media?.status !== 'ready' && media?.sources.some(s=>s.type.startsWith('video')) && <button className="text-button" onClick={() => { void api(songApi('/api/media/convert'),'POST',{}).then(() => notify('Media preparation requested.')).catch(e => notify(e.message)); }}>Prepare MP4 and MP3</button>}</section>



          <section className="card passage"><div className="card-heading"><h2>Work on a passage</h2><Icon name="loop" size={18}/></div><div className="range-inputs"><label>From measure<input type="number" min={1} max={end} value={start} onChange={e => { const n=measureNumber(Number(e.target.value));setStart(n);if(n>end)setEnd(n); }}/></label><span>to</span><label>Through measure<input type="number" min={start} max={song.measures} value={end} onChange={e => setEnd(Math.round(bounded(Number(e.target.value),start,song.measures)))}/></label></div><div className="passage-buttons"><button className="primary" onClick={() => seekBar(start)}>Go to measure {start}</button><button className={loop ? 'loop-button on' : 'loop-button'} aria-pressed={loop} onClick={() => { if(!loop && (bar<start||bar>end))seekBar(start);setLoop(l=>!l); }}><Icon name="loop" size={17}/>{loop ? 'Loop on' : 'Loop off'}</button></div><div className="practice-settings"><label>Practice speed <strong>{Math.round(speed*100)}%</strong><input type="range" min="0.5" max="1.25" step="0.05" value={speed} onChange={e => setSpeed(Number(e.target.value))}/></label><div className="speed-presets">{[.5,.75,1].map(n => <button className={speed===n?'chosen':''} key={n} onClick={()=>setSpeed(n)}>{n===1?'Original':`${n*100}%`}</button>)}</div><label className="countin-select">Count-in<select value={countIn} onChange={e=>setCountIn(Number(e.target.value))}><option value={0}>Off</option><option value={4}>One bar</option><option value={8}>Two bars</option></select></label>{countIn>0 && <small className="muted">Count-in uses the mapped local tempo.</small>}</div><div className="save-passage"><label htmlFor="passage-name">Keep this passage</label><input id="passage-name" maxLength={120} value={passageName} placeholder="e.g. Clean up the entrance" onChange={e=>setPassageName(e.target.value)}/><div className="input-row"><button onClick={()=>bookmark()}>Save on this device</button>{role==='director'&&unlocked&&<button onClick={()=>bookmark(true)}>Publish to band</button>}</div></div></section>

          <section className="card sections-card"><p className="eyebrow">PRACTICE SECTIONS</p>{[...song.sections,...personal].map(s=><div className="section-item" key={s.id}><button onClick={()=>applySection(s)}><span>{s.title}</span><small>m. {s.start}–{s.end}{personal.some(p=>p.id===s.id)?' · personal':''}</small></button>{personal.some(p=>p.id===s.id)&&<button className="remove-bookmark" aria-label={`Remove ${s.title}`} onClick={()=>{const next=personal.filter(p=>p.id!==s.id);setPersonal(next);try{localStorage.setItem('rehearsal.bookmarks',JSON.stringify(next));}catch{}}}>×</button>}</div>)}</section>

          <section className="card utility-card"><a href={songApi('/api/timings.csv')} download>Download bar timestamps (CSV)</a><a href={songApi('/api/export')} download>Export timing map and notes</a>{role==='director'&&unlocked&&<button className="text-button" onClick={()=>{void api('/api/session','DELETE',{}).then(()=>setUnlocked(false));}}>Lock director editing</button>}<p>{song.practiceAudio?`Practice tracks are exported MuseScore instruments.${excludedNames ? ` ${excludedNames} remain unreviewed.` : ''}`:'Separate instrument stems have not been created. Added tracks will appear under Recording format.'}</p></section>

        </aside>

      </div>

    </main>

    {!instructionsOpen && tab !== 'performance' && <footer className={tab === 'timing' && unlocked ? 'transport has-calibration' : 'transport'}><div className="transport-inner"><div className="transport-measure"><small>CURRENT MEASURE</small><div><strong>{bar}</strong><span className={currentTiming?.verified?'verified':'estimated'}>{currentTiming?.verified?'Verified':'Estimated'}</span></div></div><div className="transport-controls"><button className="icon-button" aria-label="Previous measure" onClick={()=>seekBar(bar-1)}><Icon name="prev"/></button><button className="play-button" aria-label={counting?'Cancel count-in':playing?'Pause':'Play'} disabled={!source} onClick={()=>void togglePlay()}>{counting ? <strong>{counting}</strong> : <Icon name={playing?'pause':'play'} size={26}/>}</button><button className="icon-button" aria-label="Next measure" onClick={()=>seekBar(bar+1)}><Icon name="next"/></button><button className={`icon-button transport-loop ${loop?'on':''}`} aria-label="Toggle loop" aria-pressed={loop} onClick={()=>setLoop(l=>!l)}><Icon name="loop"/></button></div><div className="scrubber"><label htmlFor="playhead">{formatTime(clock)} <span>/ {formatTime(song.duration)}</span></label><input id="playhead" type="range" min="0" max={song.duration} step="0.01" value={Math.min(clock,song.duration)} onChange={e=>seekTime(Number(e.target.value))} aria-label="Recording position"/></div><label className="volume">Volume<input type="range" min="0" max="1" step="0.05" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></label><div className="transport-speed">{Math.round(speed*100)}%<small>pitch preserved</small></div></div>{tab === 'timing' && unlocked && <section className="calibration calibration-dock" aria-label="Fixed timing controls">
      <div className="calibration-measure"><label htmlFor="mark-bar">Mark measure</label><input id="mark-bar" type="number" min={1} max={song.measures} value={calibrationBar} onChange={e => selectCalibrationMeasure(Number(e.target.value))}/></div>
      <div className="calibration-mark-group"><button className="primary mark-now" aria-label="Mark current measure at playhead" disabled={!source || busy} onClick={markTime}><Icon name="check" size={20}/>Mark</button><output className="calibration-playhead" aria-label="Marking playhead">{formatTime(clock,true)}</output></div>
      <button className="calibration-save" disabled={busy} onClick={saveTimingMap}>Save timing map</button>
      <div className="calibration-preferences"><label className="checkbox"><input type="checkbox" checked={advance} onChange={e => setAdvance(e.target.checked)}/>Advance after marking</label><span className="calibration-shortcut"><kbd>M</kbd> to mark</span></div>
    </section>}</footer>}

    {pendingSong && <div className="modal-backdrop"><section className="share-modal" role="dialog" aria-modal="true" aria-labelledby="song-switch-title"><h2 id="song-switch-title">Keep your timing draft</h2><p>This song has unsaved timing edits. Save them before switching, or keep a recovery copy in this browser tab and restore it when you return.</p><div className="input-row"><button onClick={() => setPendingSong(undefined)}>Keep editing</button><button onClick={() => downloadDraft()}>Download draft backup</button><button className="primary" disabled={!draftBackupAvailable} onClick={() => { if(song && timingDirty) { try { window.sessionStorage.setItem(draftStorageKey(song.id),JSON.stringify(captureTimingDraft(song,draft,times))); } catch { notify('Browser draft storage failed. Download a backup and save before switching.'); return; } } video.current?.pause(); stopCount(); onSongChange(pendingSong,tab==='performance'); }}>Switch and keep tab draft</button></div></section></div>}
    {reauthRequired && <div className="modal-backdrop"><section className="share-modal reauth-modal" role="dialog" aria-modal="true" aria-labelledby="reauth-title"><h2 id="reauth-title">Unlock to finish saving</h2><p>Your director session expired or the server restarted. Your unsaved changes are still here. Unlock again and the pending save will retry.</p>{unlockPanel()}<div className="input-row"><button onClick={() => downloadDraft()}>Download draft backup</button><button onClick={() => { setReauthRequired(false); setPendingSave(undefined); }}>Keep draft, unlock later</button></div></section></div>}
    {recoverableDraft && <div className="modal-backdrop"><section className="share-modal recovery-modal" role="dialog" aria-modal="true" aria-labelledby="recovery-title"><h2 id="recovery-title">Unsaved timing draft found</h2><p>A recovery copy from this browser tab is available. It has not been saved for the band.</p>{song.revision !== recoverableDraft.baseRevision && <p>The saved map changed since this draft was made. Download the draft before reconciling it; automatic restore is disabled to protect newer changes.</p>}<div className="recovery-actions"><button className="primary" disabled={song.revision !== recoverableDraft.baseRevision} onClick={restoreDraft}>Restore draft</button><button onClick={() => downloadDraft(recoverableDraft)}>Download draft</button><button onClick={() => { try { window.sessionStorage.removeItem(draftStorageKey(song.id)); } catch {} setRecoverableDraft(undefined); }}>Discard recovered draft</button></div></section></div>}
    {share && <div className="modal-backdrop" onClick={()=>setShare('')}><section className="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={e=>e.stopPropagation()}><h2 id="share-title">Ready for their next practice.</h2><p>This link opens {part.name}, measures {start}–{end}, at {Math.round(speed*100)}% speed.</p><label>Practice link<input readOnly value={share} onFocus={e=>e.target.select()}/></label><p className="small muted">Players need access to your hosted app. Director credentials are never included in the link.</p><button className="primary" onClick={()=>setShare('')}>Done</button></section></div>}

    {toast && <div className="toast" role="status">{toast}<button aria-label="Dismiss notification" onClick={()=>setToast('')}>×</button></div>}

  </>;

}

function App() {
  const [library, setLibrary] = useState<{defaultId:string;songs:SongSummary[]}>();
  const [songId, setSongId] = useState(''); const [error, setError] = useState('');
  async function refreshLibrary() { const result=await api<{defaultId:string;songs:SongSummary[]}>('/api/library');setLibrary(result); }
  useEffect(() => {
    Promise.all([api<{defaultId:string;songs:SongSummary[]}>('/api/library'),query.get('mode')==='performance'?api<{songId:string}>('/api/performance'):Promise.resolve(undefined)]).then(([result,live])=>{
      setLibrary(result); const preferred=query.get('song') || live?.songId || readLocal('rehearsal.song',result.defaultId); const available=result.songs.some(s=>s.id===preferred); if(!available){for(const key of ['bar','end','loop','part','parts','speed'])query.delete(key);query.set('song',result.defaultId);const url=new URL(location.href);url.search=query.toString();window.history.replaceState(null,'',url.href);}setSongId(available?preferred:result.defaultId);
    }).catch(e=>setError(e.message));
  },[]);
  function chooseSong(id:string,live:boolean) {
    if (!library?.songs.some(s=>s.id===id)) { void refreshLibrary().then(()=>setSongId(id)).catch(e=>setError(e.message)); } else setSongId(id);
    try {localStorage.setItem('rehearsal.song',JSON.stringify(id));} catch {}
    for(const key of ['bar','end','loop','part','parts','speed']) query.delete(key);
    query.set('song',id); if(live) query.set('mode','performance'); else query.delete('mode');
    const url=new URL(location.href);url.search=query.toString();window.history.replaceState(null,'',url.href);
  }
  if(error)return <main className="error-screen"><h1>Could not open the song library</h1><p>{error}</p><button onClick={()=>location.reload()}>Try again</button></main>;
  if(!library||!songId)return <main className="error-screen">Opening the song library?</main>;
  return <Rehearsal key={songId} songId={songId} defaultSongId={library.defaultId} songs={library.songs} onSongChange={chooseSong} refreshLibrary={refreshLibrary}/>;
}

createRoot(document.getElementById('root')!).render(<App/>);
