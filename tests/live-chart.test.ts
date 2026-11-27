import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { liveChartBlocks, liveBlockIndex } from '../client/src/live-chart.ts';
import type { Song } from '../shared/model.ts';

const root=path.resolve(import.meta.dirname,'..');
async function latest() {
  const catalog=JSON.parse(await readFile(path.join(root,'seed','catalog.json'),'utf8'));
  return JSON.parse(await readFile(path.join(root,'seed','library',catalog.defaultId,'song.json'),'utf8')) as Song;
}

test('a four-measure rest is one printed block while another instrument advances through the same score bars',async()=>{
  const song=await latest();const trombone=liveChartBlocks(song.parts.find(p=>p.id==='trombone-1')!,91),trumpet=liveChartBlocks(song.parts.find(p=>p.id==='trumpet-1')!,91);
  const restIndex=liveBlockIndex(trombone,5);
  assert.deepEqual([5,6,7,8].map(bar=>liveBlockIndex(trombone,bar)),[restIndex,restIndex,restIndex,restIndex]);
  assert.deepEqual([5,6,7,8].map(bar=>trumpet[liveBlockIndex(trumpet,bar)].start),[5,6,7,8]);
  assert.equal(trombone[restIndex-1].start,4);assert.equal(trombone[restIndex+1].start,9);
  assert.equal(liveBlockIndex(trombone,9),restIndex+1);assert.equal(liveBlockIndex(trombone,7),restIndex,'Backward/jump/reconnect cues map by the actual bar');
  const trumpetRest=liveBlockIndex(trumpet,9);assert.equal(liveBlockIndex(trumpet,12),trumpetRest);assert.equal(trumpet[trumpetRest].end,12);
  assert.equal(trumpet[liveBlockIndex(trumpet,13)].start,13,'Adjacent rest groups are separate notation blocks');
});

test('all parts resolve every shared bar into their own notation and retain beginning/end lookahead slots',async()=>{
  const song=await latest();
  for(const part of song.parts) {
    const blocks=liveChartBlocks(part,song.measures);
    assert.equal(blocks[0].start,0);assert.equal(blocks.at(-2)!.start,92);assert.equal(blocks.at(-1)!.start,93);
    const covered=blocks.filter(b=>b.system).flatMap(b=>Array.from({length:b.end-b.start+1},(_,i)=>b.start+i));assert.deepEqual(covered,Array.from({length:91},(_,i)=>i+1));
    for(let bar=1;bar<=91;bar++) {
      const block=blocks[liveBlockIndex(blocks,bar)];assert.ok(block.start<=bar&&block.end>=bar);assert.ok(block.system);assert.ok(block.box);
      if(block.end>block.start)assert.deepEqual(block.box!.restSpan,{start:block.start,end:block.end});
    }
  }
});
