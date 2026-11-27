import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureTimingDraft, readTimingDraft, timingDraftChanged, draftStorageKey } from '../client/src/timing-draft.ts';
import type { Song } from '../shared/model.ts';
const song={id:'draft-test',revision:2,measures:2,timings:[{bar:1,seconds:2,verified:true},{bar:2,seconds:5,verified:false}]} as Song;
test('tab recovery captures independent copies, verification flags and even a partially typed timestamp',()=>{
 const timings=song.timings.map(t=>({...t}));const times={1:'0:02.000',2:'0:05.'};const draft=captureTimingDraft(song,timings,times);
 times[2]='other';timings[1].verified=true;assert.equal(draft.times[2],'0:05.');assert.equal(draft.timings[1].verified,false);assert.equal(draft.baseRevision,2);
 const recovered=readTimingDraft({getItem:()=>JSON.stringify(draft)},song);assert.deepEqual(recovered,draft);assert.equal(timingDraftChanged(song,draft.timings,draft.times),true);
});
test('recovery ignores malformed or wrong-song drafts and recognizes a map already saved',()=>{
 const times={1:'0:02.000',2:'0:05.000'};assert.equal(timingDraftChanged(song,song.timings,times),false);
 const draft=captureTimingDraft(song,song.timings,times);
 for(const value of ['bad json',JSON.stringify({...draft,songId:'other'}),JSON.stringify({...draft,timings:[]}),JSON.stringify({...draft,times:{1:5,2:'bad'}})])assert.equal(readTimingDraft({getItem:()=>value},song),undefined);
 assert.notEqual(draftStorageKey('one'),draftStorageKey('two'));
});
