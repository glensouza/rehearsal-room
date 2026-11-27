import type { Song, Timing } from '../../shared/model.ts';
import { formatTime } from '../../shared/model.ts';
export type TimingDraft = { version: 1; songId: string; baseRevision: number; updatedAt: string; timings: Timing[]; times: Record<number, string> };
export function timingDraftChanged(song: Song | undefined, timings: Timing[], times: Record<number, string>): boolean {
  return !!song && timings.length === song.timings.length && timings.some((t, i) => t.verified !== song.timings[i].verified || times[t.bar] !== formatTime(song.timings[i].seconds, true));
}
export function draftStorageKey(songId: string) { return `rehearsal.timing-draft.${songId}`; }
export function captureTimingDraft(song: Song, timings: Timing[], times: Record<number, string>): TimingDraft {
  return { version: 1, songId: song.id, baseRevision: song.revision, updatedAt: new Date().toISOString(), timings: timings.map(t => ({ ...t })), times: { ...times } };
}
export function readTimingDraft(storage: Pick<Storage, 'getItem'>, song: Song): TimingDraft | undefined {
  try {
    const raw = storage.getItem(draftStorageKey(song.id)); if (!raw || raw.length > 200000) return;
    const value = JSON.parse(raw) as TimingDraft;
    if (value.version !== 1 || value.songId !== song.id || !Number.isInteger(value.baseRevision) || typeof value.updatedAt !== 'string' || !Array.isArray(value.timings) || value.timings.length !== song.measures || !value.times || typeof value.times !== 'object') return;
    if (!value.timings.every((t, i) => t && t.bar === i + 1 && Number.isFinite(t.seconds) && typeof t.verified === 'boolean' && typeof value.times[t.bar] === 'string' && value.times[t.bar].length <= 100)) return;
    return value;
  } catch { return; }
}
