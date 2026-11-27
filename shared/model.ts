export type Timing = { bar: number; seconds: number; verified: boolean };
export type SongSummary = { id: string; title: string; arranger: string; measures: number; parts: number };

export type MeasureBox = { bar: number; left: number; width: number; restSpan?: { start: number; end: number } };

export type ChartSystem = { id: string; start: number; end: number; image: string; width: number; height: number; measures: MeasureBox[] };

export type Part = { id: string; name: string; family: string; pdf: string; systems: ChartSystem[]; reviewStatus?: 'corrected' | 'unreviewed'; performanceEnabled?: boolean };
export type PracticeAudio = { tracks: { partId: string; url: string }[]; excludedParts: string[] };
export type PracticeMix = { status: 'preparing' | 'ready' | 'failed'; url: string; message: string; parts: string[] };

export type PracticeSection = { id: string; title: string; start: number; end: number; speed: number; part: string };

export type RehearsalNote = { id: string; bar: number; part: string; text: string };

export type Song = {

  id: string; title: string; arranger: string; measures: number; duration: number;

  revision: number; musicEnd?: number; timingNotice: string; timings: Timing[]; parts: Part[];

  sections: PracticeSection[]; notes: RehearsalNote[];
  edition?: { kind: 'musescore'; sourceHash: string; label: string; musicxml: string; midi: string };
  practiceAudio?: PracticeAudio;

};

export type MediaState = {

  status: 'ready' | 'converting' | 'unavailable' | 'failed'; message: string;

  sources: { label: string; url: string; type: string }[];

  tracks: { id: string; name: string; url: string; offset: number }[];
  preferredSource?: string;
  practice?: { defaultParts: string[]; excludedParts: string[]; band: PracticeMix };

};



export function currentBar(timings: Timing[], time: number): number {

  let lo = 0, hi = timings.length - 1;

  while (lo <= hi) { const mid = (lo + hi) >>> 1; if (timings[mid].seconds <= time) lo = mid + 1; else hi = mid - 1; }

  return timings[Math.max(0, hi)]?.bar ?? 1;

}

export function barTime(song: Pick<Song, 'timings' | 'duration' | 'musicEnd'>, bar: number): number {

  return song.timings.find(t => t.bar === bar)?.seconds ?? song.musicEnd ?? song.duration;

}

export function formatTime(seconds: number, precise = false): string {

  const s = Math.round(Math.max(0, seconds) * (precise ? 1000 : 1)) / (precise ? 1000 : 1); const min = Math.floor(s / 60);

  return `${min}:${(s % 60).toFixed(precise ? 3 : 0).padStart(precise ? 6 : 2, '0')}`;

}

export function parseTime(value: string): number {

  if (!/^(?:\d+(?:\.\d+)?|\d+:[0-5]\d(?:\.\d+)?)$/.test(value.trim())) throw new Error('Use seconds or m:ss.sss.');

  const [a, b] = value.trim().split(':'); const n = b === undefined ? Number(a) : Number(a) * 60 + Number(b);

  if (!Number.isFinite(n)) throw new Error('Invalid timestamp.'); return n;

}

export function validateTimings(timings: unknown, count: number, duration: number): asserts timings is Timing[] {

  if (!Array.isArray(timings) || timings.length !== count) throw new Error(`Exactly ${count} bar timestamps are required.`);

  let last = -1;

  timings.forEach((t, i) => {

    if (!t || t.bar !== i + 1 || !Number.isFinite(t.seconds) || t.seconds < 0 || t.seconds >= duration || t.seconds <= last || typeof t.verified !== 'boolean')

      throw new Error(`Bar ${i + 1}: timestamps must increase, stay inside the recording, and have a verified status.`);

    last = t.seconds;

  });

}

export function interpolateTimings(timings: Timing[]): Timing[] {

  const result = timings.map(t => ({ ...t })); const anchors = result.map((t, i) => t.verified ? i : -1).filter(i => i >= 0);

  for (let j = 0; j < anchors.length - 1; j++) {

    const a = anchors[j], b = anchors[j + 1];

    for (let i = a + 1; i < b; i++) result[i].seconds = result[a].seconds + (result[b].seconds - result[a].seconds) * (i - a) / (b - a);

  }

  return result;

}

export type PerformanceState = { songId: string; sessionId: string; bar: number; active: boolean; revision: number; updatedAt: string; connectedScreens: number };
export type PerformanceCommand = { requestId: string; command: 'next' | 'previous' | 'jump' | 'start' | 'hold'; bar?: number; songId?: string };
