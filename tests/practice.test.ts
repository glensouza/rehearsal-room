import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Media } from '../server/media.ts';
import type { Song } from '../shared/model.ts';

const delay = () => new Promise(resolve=>setTimeout(resolve,20));
test('practice mixes exclude unreviewed parts by default, retain solo exports, cache requests and recover failed encoding', async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'rehearsal-practice-'));
  const seed=path.join(directory,'seed'), data=path.join(directory,'data');await mkdir(path.join(seed,'assets','audio'),{recursive:true});
  const ids=['alto-1','alto-2','trumpet','guitar','drums'];
  const song:Song={id:'practice',title:'Practice',arranger:'Test',measures:2,duration:8,revision:0,timingNotice:'computed',timings:[{bar:1,seconds:0,verified:false},{bar:2,seconds:4,verified:false}],parts:ids.map((id,i)=>({id,name:id,family:i<2?'Saxophones':i===2?'Trumpets':'Rhythm section',pdf:'/assets/test.pdf',systems:[],reviewStatus:i<3?'corrected':'unreviewed',performanceEnabled:i<3})),sections:[],notes:[],practiceAudio:{tracks:ids.map(id=>({partId:id,url:`/assets/audio/${id}.mp3`})),excludedParts:['guitar','drums']}};
  for(const id of ids)await writeFile(path.join(seed,'assets','audio',id+'.mp3'),'ID3-fixture');await writeFile(path.join(seed,'assets','original.mp3'),'ID3-full-fixture');
  const calls:string[][]=[];let fail=false;
  const run=async(args:string[])=>{calls.push(args);await delay();if(fail)throw new Error('fixture encoder failure');await writeFile(args.at(-1)!,'ID3-generated-fixture');};
  const media=new Media(seed,data,'unused','/assets','/media',{song:()=>song,run});
  async function ready(parts:string[]){for(let i=0;i<100;i++){const state=await media.mix(parts);if(state.status!=='preparing')return state;await delay();}throw new Error('Mix did not finish');}
  try {
    const state=await media.state();assert.deepEqual(state.practice!.defaultParts,['alto-1','alto-2','trumpet']);assert.equal(state.preferredSource,undefined);
    assert.match(state.tracks.find(t=>t.id==='guitar')!.name,/unreviewed/);assert.equal(state.practice!.band.status,'preparing');
    const solo=await media.mix(['alto-1']);assert.equal(solo.status,'ready');assert.equal(solo.url,'/assets/audio/alto-1.mp3');
    const band=await ready(['trumpet','alto-2','alto-1']);assert.equal(band.status,'ready');assert.equal(calls.length,1,'Reordered requests share one encoder job');
    const inputs=calls[0].flatMap((arg,i)=>arg==='-i'?[calls[0][i+1]]:[]);assert.equal(inputs.length,3);assert.ok(inputs.every(p=>!p.includes('guitar')&&!p.includes('drums')));
    assert.match(calls[0][calls[0].indexOf('-filter_complex')+1],/amix=inputs=3:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0:latency=1/);assert.ok(!calls[0].some(a=>a.includes('atrim')||a==='-ss'));
    assert.equal((await media.state()).preferredSource,band.url);await media.mix(['alto-1','alto-2','trumpet']);assert.equal(calls.length,1);
    const without=await ready(['alto-2','trumpet']);assert.equal(without.status,'ready');assert.equal(calls.length,2);
    assert.equal((await media.mix(['guitar'])).url,'/assets/audio/guitar.mp3','Unreviewed solo requires an explicit selection but remains accessible');
    await assert.rejects(()=>media.mix(['alto-1','guitar']),/performance band/);await assert.rejects(()=>media.mix(['../outside']),/Unknown/);
    fail=true;assert.equal((await ready(['alto-1','alto-2'])).status,'failed');const failedCalls=calls.length;await media.mix(['alto-1','alto-2']);assert.equal(calls.length,failedCalls,'Polling never endlessly restarts a failed job');
    fail=false;await media.mix(['alto-2','alto-1'],true);assert.equal((await ready(['alto-1','alto-2'])).status,'ready');
    assert.equal(song.timings.every(t=>!t.verified),true);assert.equal(song.parts.find(p=>p.id==='drums')!.performanceEnabled,false);
  } finally {assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir())+path.sep+'rehearsal-practice-'));await rm(directory,{recursive:true,force:true});}
});

test('bundled corrected edition covers every measure, preserves rest groups and separates its MIDI timing from the original',async()=>{
  const root=path.resolve(import.meta.dirname,'..'), id=JSON.parse(await readFile(path.join(root,'seed','catalog.json'),'utf8')).defaultId,folder=path.join(root,'seed','library',id);
  const song=JSON.parse(await readFile(path.join(folder,'song.json'),'utf8')) as Song;
  assert.equal(song.measures,91);assert.equal(song.parts.length,11);assert.equal(song.practiceAudio!.tracks.length,10);
  assert.deepEqual(song.practiceAudio!.excludedParts,[]);assert.equal(song.parts.filter(p=>p.reviewStatus==='corrected').length,10);assert.deepEqual(song.parts.filter(p=>p.id!=='score').map(p=>p.id).sort(),['alto-saxophone-1','bass','clarinet','flute','piano','tenor-saxophone-1','trombone-1','trombone-2','trumpet-1','trumpet-2'].sort());
  assert.equal(song.title,'Go Tell It on the Mountain');assert.equal(song.timings.every(t=>!t.verified),true);assert.equal(song.timings[12].seconds,43.423216);assert.equal(song.timings[49].seconds,106.851724);
  for(const part of song.parts){const boxes=part.systems.flatMap(s=>s.measures);assert.deepEqual(boxes.map(m=>m.bar),Array.from({length:91},(_,i)=>i+1));for(const system of part.systems){assert.ok((await stat(path.join(folder,system.image))).size>100);assert.ok(system.measures.every(m=>m.left>=0 && m.width>0 && m.left+m.width<=1.001));}assert.ok((await stat(path.join(folder,part.pdf))).size>0);}
  const piano=song.parts.find(p=>p.id==='piano')!;const bar6=piano.systems.flatMap(s=>s.measures).find(m=>m.bar===6)!;assert.deepEqual(bar6.restSpan,{start:5,end:11});
  for(const track of song.practiceAudio!.tracks)assert.ok((await stat(path.join(folder,track.url))).size>1000000);
  await assert.rejects(()=>stat(path.join(folder,'assets','audio','alto-saxophone-2.mp3')),{code:'ENOENT'});
  await assert.rejects(()=>stat(path.join(folder,'assets','original.mp3')),{code:'ENOENT'});
  const selectedMaster=await readFile(path.join(folder,'assets','source','score.musicxml'),'utf8');assert.ok(!selectedMaster.includes('<part-name>Alto Saxophone 2</part-name>'));assert.ok(!selectedMaster.includes('<part-name>Guitar</part-name>'));assert.ok(selectedMaster.includes('<part-name>Clarinet</part-name>'));
});
