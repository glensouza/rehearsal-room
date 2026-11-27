import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Song, Part, PerformanceState, PerformanceCommand } from '../../shared/model.ts';
import { liveChartBlocks, liveBlockIndex } from './live-chart.ts';
import type { LiveChartBlock } from './live-chart.ts';

const selectionKey = (id: string) => `rehearsal.stand.parts.${id}`;
function initialParts(song: Song): string[] {
  const valid = song.parts.filter(p => p.id !== 'score' && p.performanceEnabled !== false);
  let saved: unknown, preferred: unknown;
  try { saved = JSON.parse(localStorage.getItem(selectionKey(song.id)) || 'null'); preferred = JSON.parse(localStorage.getItem('rehearsal.stand.preferred') || 'null'); } catch {}
  const linked = new URLSearchParams(location.search).get('parts');
  const candidates = linked ? linked.split(',') : Array.isArray(saved) ? saved : Array.isArray(preferred) ? preferred : valid.slice(0, 1).map(p => p.id);
  const ids = [...new Set(candidates.filter((id): id is string => typeof id === 'string' && valid.some(p => p.id === id)))].slice(0, 2);
  return ids.length ? ids : valid.slice(0, 1).map(p => p.id);
}

function Measure({ part, block, current, total, visible, label }: { part: Part; block: LiveChartBlock; current: number; total: number; visible: boolean; label: string }) {
  const clipId=useId();
  const {system,box,start,end}=block;
  const active=start<=current && current<=end;
  const range=start===end?String(start):`${start}-${end}`;
  return <figure className={`live-measure ${active ? 'is-current' : ''}`} data-start={start} data-end={end} aria-hidden={!visible} aria-label={`${part.name}, ${label.toLowerCase()} measure ${range}`} aria-current={active ? 'true' : undefined}>
    <figcaption>{start >= 1 && start <= total ? <><span>{label}</span><strong>{range}</strong></> : <span>{start < 1 ? 'BEGINNING' : 'END'}</span>}</figcaption>
    <small className="live-rest-count">{end>start ? active ? `Rest ${current-start+1} of ${end-start+1} - m. ${current}` : `${end-start+1}-measure rest` : ''}</small>
    {system && box ? <svg role="img" aria-label={`${part.name} notation, measure ${range}`} viewBox={`${box.left * system.width} 0 ${Math.min(box.width, 1 - box.left) * system.width} ${system.height}`} preserveAspectRatio="xMidYMid meet">
      {/* viewBox scales the whole source; a clip also masks the spare space around it. */}
      <defs><clipPath id={clipId} clipPathUnits="userSpaceOnUse"><rect x={box.left*system.width} y={0} width={Math.min(box.width,1-box.left)*system.width} height={system.height}/></clipPath></defs>
      <image href={system.image} width={system.width} height={system.height} clipPath={`url(#${clipId})`}/>
    </svg> : start >= 1 && start <= total ? <p>Chart unavailable</p> : <div className="live-boundary"/>}
  </figure>;
}

function MeasureStrip({ part, bar, total }: { part: Part; bar: number; total: number }) {
  const viewport = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const previous = useRef<{ bar: number; part: string; index: number } | undefined>(undefined);
  const [columns, setColumns] = useState(3);
  const blocks=useMemo(()=>liveChartBlocks(part,total),[part,total]);
  const index=liveBlockIndex(blocks,bar);
  useLayoutEffect(() => {
    const view = viewport.current, track = rail.current;
    if (!view || !track) return;
    let width = view.clientWidth;
    const position = (smooth: boolean, hold = false) => {
      width = view.clientWidth; if (!width) return;
      const count = width >= 1050 ? 4 : 3;
      setColumns(count); track.style.setProperty('--live-columns', String(count));
      const gap = parseFloat(window.getComputedStyle(track).columnGap) || 8;
      const left = (index - 1) * (width + gap) / count;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      // Stable measure nodes let the browser slide the existing notation left.
      // A new cue retargets the scroll immediately, without an animation queue.
      if (hold) return;
      if (view.scrollTo) view.scrollTo({ left, behavior: smooth && !reduced ? 'smooth' : 'auto' });
      else view.scrollLeft = left;
    };
    const prior = previous.current;
    position(prior?.part === part.id && Math.abs(prior.bar - bar) === 1 && Math.abs(prior.index-index)===1, prior?.part===part.id && prior.index===index);
    previous.current = { bar, part: part.id, index };
    const resize = () => { if (view.clientWidth !== width) position(false); };
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resize);
    observer?.observe(view); window.addEventListener('resize', resize);
    return () => { observer?.disconnect(); window.removeEventListener('resize', resize); };
  }, [bar, part.id, index]);
  return <div className="live-measures"><div className="live-measure-window" ref={viewport} aria-label={`${part.name} moving chart`}><div className="live-measure-rail" ref={rail}>
    {blocks.map((block,i) => <Measure key={block.start} part={part} block={block} current={bar} total={total} visible={i >= index - 1 && i <= index + columns - 2} label={i===index?'CURRENT':i<index?'PREVIOUS':i===index+1?'NEXT':'THEN'}/>)}
  </div></div></div>;
}

export function PerformanceRoom({ hidden = false, song, director, unlocked, unlock, expired, blocked, onSongCue }: {
  hidden?: boolean; song: Song; director: boolean; unlocked: boolean; unlock: React.ReactNode; expired: () => void; blocked: boolean; onSongCue?: (id: string) => void;
}) {
  const [cue, setCue] = useState<PerformanceState>();
  const [connection, setConnection] = useState('Connecting');
  const [parts, setParts] = useState(() => initialParts(song));
  const [following, setFollowing] = useState(true);
  const [browse, setBrowse] = useState(1);
  const [jump, setJump] = useState('1');
  const [focus, setFocus] = useState(false);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const latest = useRef<PerformanceState | undefined>(undefined);
  const lastEvent = useRef(Date.now());
  const commandQueue = useRef<Promise<unknown>>(Promise.resolve());
  const generation = useRef(0);
  const mounted = useRef(true);
  const songChange = useRef(onSongCue); songChange.current = onSongCue;
  const shownBar = following ? (cue?.songId === song.id ? cue.bar : 1) : browse;
  const ready = connection === 'Connected' && !!cue && cue.songId === song.id;
  const selected = parts.map(id => song.parts.find(p => p.id === id)!).filter(Boolean);

  function accept(next: PerformanceState) {
    if (next.songId !== song.id) { latest.current = undefined; generation.current++; setCue(next); setConnection('Wrong arrangement'); if (!director) songChange.current?.(next.songId); return; }
    const prior = latest.current;
    if (prior?.sessionId === next.sessionId && prior.revision > next.revision) return;
    latest.current = next; lastEvent.current = Date.now(); setCue(next); setConnection('Connected');
  }
  useEffect(() => {
    mounted.current = true;
    // One event stream per screen. Reconnect receives the latest persisted cue.
    if (!window.EventSource) { setConnection('Live connection unavailable'); return; }
    const stream = new window.EventSource('/api/performance/events');
    stream.addEventListener('cue', event => { try { accept(JSON.parse((event as MessageEvent).data)); } catch { setConnection('Invalid cue'); } });
    stream.addEventListener('presence', event => { try { const data = JSON.parse((event as MessageEvent).data); setCue(prior => prior ? { ...prior, connectedScreens: data.connectedScreens } : prior); } catch {} });
    stream.addEventListener('heartbeat', () => { lastEvent.current = Date.now(); if (latest.current?.songId === song.id) setConnection('Connected'); });
    stream.onerror = () => { generation.current++; setConnection('Reconnecting'); };
    const timer = window.setInterval(() => { if (Date.now() - lastEvent.current > 45000) { generation.current++; setConnection('Reconnecting'); } }, 5000);
    return () => { mounted.current = false; generation.current++; stream.close(); window.clearInterval(timer); };
  }, [song.id, director]);
  useEffect(() => {
    try { localStorage.setItem(selectionKey(song.id), JSON.stringify(parts)); localStorage.setItem('rehearsal.stand.preferred', JSON.stringify(parts)); } catch {}
    const url=new URL(location.href);
    if(url.searchParams.get('mode')==='performance') { url.searchParams.set('parts',parts.join(','));window.history.replaceState(null,'',url.href); }
  }, [parts, song.id]);

  function send(command: PerformanceCommand['command'], bar?: number) {
    if (!director || !unlocked || !ready || blocked) return;
    const requestId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const scheduled = generation.current;
    commandQueue.current = commandQueue.current.then(async () => {
      if (scheduled !== generation.current || !mounted.current) return;
      try {
        const response = await fetch('/api/performance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId, command, bar, songId: song.id }) });
        const result = await response.json();
        if (!response.ok) {
          generation.current++;
          if (response.status === 401) expired();
          throw new Error(response.status === 401 ? 'Session expired. Unlock, check the current measure, then cue again.' : result.error || 'Cue was not accepted.');
        }
        if (mounted.current) { accept(result); setMessage(''); }
      } catch (e) { generation.current++; if (mounted.current) setMessage(`${(e as Error).message} Check the shared measure before retrying.`); }
    });
  }
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (hidden || blocked || !director || !unlocked || event.repeat || event.ctrlKey || event.metaKey || event.altKey || target.isContentEditable || /INPUT|SELECT|TEXTAREA|BUTTON/.test(target.tagName)) return;
      if (['ArrowRight', 'PageDown', 'KeyN'].includes(event.code)) { event.preventDefault(); send('next'); }
      if (['ArrowLeft', 'PageUp'].includes(event.code)) { event.preventDefault(); send('previous'); }
    };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  });
  function selectPart(index: number, id: string) {
    setParts(old => { const next = [...old]; next[index] = id; return next.filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2); });
  }
  function addSecondInstrument() {
    const next=song.parts.find(p=>p.id!=='score' && p.performanceEnabled!==false && !parts.includes(p.id));
    if(next)setParts(old=>old.length<2?[...old,next.id]:old);
  }
  function jumpTo(event: React.FormEvent) {
    event.preventDefault(); const bar = Number(jump);
    if (!Number.isInteger(bar) || bar < 1 || bar > song.measures) { setMessage(`Choose a measure from 1 to ${song.measures}.`); return; }
    if (director) send('jump', bar); else { setBrowse(bar); setFollowing(false); }
  }
  async function shareStand() {
    const url = new URL(location.href); url.search = new URLSearchParams({ song: song.id, mode: 'performance', parts: parts.join(',') }).toString(); setLink(url.href);
    try { await navigator.clipboard.writeText(url.href); setMessage('Stand link copied. Use your server’s network address when sharing to iPads.'); } catch { setMessage('Copy the stand link below.'); }
  }
  async function selectLiveSong() {
    if (!director || !unlocked || blocked) return;
    generation.current++;
    try {
      const response = await fetch('/api/performance/song', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: song.id }) });
      const result = await response.json(); if (!response.ok) { if (response.status === 401) expired(); throw new Error(result.error || 'Could not change the live song.'); }
      accept(result); setFollowing(true); setMessage('Song cued for every following stand. Start the session when ready.');
    } catch (e) { setMessage((e as Error).message); }
  }
  const controls = <footer hidden={hidden} className="live-controls" aria-label="Fixed live performance controls">
    {director ? <><button disabled={!unlocked || !ready || blocked} onClick={() => send('previous')}>Previous</button><button className="primary live-next" disabled={!unlocked || !ready || blocked} onClick={() => send('next')}>Next measure</button><button disabled={!unlocked || !ready || blocked} onClick={() => send(cue?.active ? 'hold' : 'start')}>{cue?.active ? 'Hold session' : 'Start session'}</button></> : <><button onClick={() => { setBrowse(Math.max(1, shownBar - 1)); setFollowing(false); }}>Browse previous</button><button className={following ? 'primary' : ''} aria-pressed={following} onClick={() => setFollowing(true)}>{following ? 'Following band' : `Rejoin measure ${cue?.bar ?? '—'}`}</button><button onClick={() => { setBrowse(Math.min(song.measures, shownBar + 1)); setFollowing(false); }}>Browse next</button></>}
    <form onSubmit={jumpTo}><label htmlFor="live-jump">{director ? 'Cue measure' : 'Browse measure'}</label><input id="live-jump" type="number" min={1} max={song.measures} value={jump} onChange={e => setJump(e.target.value)}/><button disabled={director && (!unlocked || !ready || blocked)}>Go</button></form>
  </footer>;
  return <section className={`performance-room ${focus ? 'performance-focus' : ''}`} aria-label="Live performance">
    <header className="live-header"><div className="live-position"><small>{following ? 'BAND MEASURE' : 'BROWSING'}</small><strong data-testid="live-bar">{shownBar}</strong></div><div className="live-session"><strong>{connection}</strong><span>{cue?.active ? 'Live session' : 'Session on hold'} · {cue?.connectedScreens ?? 0} connected screens</span><small>Director cues advance the chart. No automatic beat counting.</small></div><button aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? 'Exit stand view' : 'Stand view'}</button></header>
    {!ready && <p className="live-warning" role="status">{connection === 'Wrong arrangement' ? (director ? 'The band is on a different arrangement. Cue this song to switch all following stands.' : 'The band selected a different arrangement. Opening its charts…') : 'Waiting for the live connection. The last received chart stays visible; browsing works locally.'}</p>}
    {director && cue?.songId !== song.id && <button className="primary" disabled={!unlocked || blocked || !cue} onClick={() => void selectLiveSong()}>Cue this song for band</button>}
    {director && !unlocked && <div className="live-unlock">{unlock}</div>}
    <div className="stand-settings">{parts.map((id,index) => <label key={index}>{index===0?'Your instrument':'Second instrument'}<select aria-label={`Stand instrument ${index + 1}`} value={id} onChange={e => selectPart(index, e.target.value)}>{song.parts.filter(p => p.id !== 'score' && (p.id === id || !parts.includes(p.id))).map(p => <option key={p.id} value={p.id}>{p.name}{p.performanceEnabled===false?' (not in performance)':''}</option>)}</select></label>)}{parts.length<2?<button disabled={!song.parts.some(p=>p.id!=='score'&&p.performanceEnabled!==false&&!parts.includes(p.id))} onClick={addSecondInstrument}>Add second instrument</button>:<button onClick={()=>setParts(old=>old.slice(0,1))}>Remove second instrument</button>}<button onClick={() => void shareStand()}>Share stand link</button><p className="stand-choice-hint">{parts.length===1?'One instrument on this iPad. Add a second when sharing.':'Shared iPad: two charts follow the same band measure.'} Choices are saved on this device.</p></div>
    {link && <label className="stand-link">Stand link<input aria-label="Stand link" readOnly value={link} onFocus={e => e.target.select()}/></label>}
    {message && <p className="live-warning" role="status">{message}</p>}
    <div className="live-stage" style={{ gridTemplateRows: `repeat(${selected.length}, minmax(0, 1fr))` }}>{selected.map(part => <article className="live-part" key={part.id} aria-label={`${part.name} live chart`}><h2>{part.name}{part.reviewStatus==='unreviewed'&&<span className="review-badge">Unreviewed · not in performance</span>}</h2><MeasureStrip part={part} bar={shownBar} total={song.measures}/></article>)}</div>
    <p className="live-caption">Previous / Current / Next notation. Multi-measure rests stay in place and count each bar; each instrument follows the same band measure. Wider screens show another block ahead.</p>
    {createPortal(controls, document.body)}
  </section>;
}
