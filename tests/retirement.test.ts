import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,readdir,rm,stat } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { Library } from '../server/library.ts';
import { createApp } from '../server/index.ts';
import type { Song } from '../shared/model.ts';

test('replacement edition retires old saved maps/media, archives recoverably, survives restart and preserves unrelated songs',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'rehearsal-retirement-')),root=path.join(directory,'app'),data=path.join(directory,'data');
 const make=(id:string):Song=>({id,title:id,arranger:'Test',measures:2,duration:8,revision:0,timingNotice:'Draft',timings:[{bar:1,seconds:0,verified:false},{bar:2,seconds:4,verified:false}],parts:[{id:'flute',name:'Flute',family:'Woodwinds',pdf:'assets/flute.pdf',systems:[{id:'first',start:1,end:2,image:'assets/flute.jpg',width:100,height:20,measures:[{bar:1,left:0,width:.5},{bar:2,left:.5,width:.5}]}]}],notes:[],sections:[]});
 const latest=make('latest'),other=make('unrelated'),old=make('old');old.revision=7;old.timings.forEach(t=>t.verified=true);
 try {
  await mkdir(path.join(root,'seed','library','latest','assets'),{recursive:true});await writeFile(path.join(root,'seed','library','latest','song.json'),JSON.stringify(latest));
  await writeFile(path.join(root,'seed','catalog.json'),JSON.stringify({defaultId:'latest',retiredIds:['old','older-practice']}));
  await mkdir(path.join(data,'library','older-practice'),{recursive:true});await writeFile(path.join(data,'library','older-practice','song.json'),JSON.stringify(make('older-practice')));
  await mkdir(path.join(data,'library','unrelated'),{recursive:true});await writeFile(path.join(data,'library','unrelated','song.json'),JSON.stringify(other));
  await writeFile(path.join(data,'song.json'),JSON.stringify(old));await mkdir(path.join(data,'media'));await writeFile(path.join(data,'media','rehearsal.mp3'),'old audio');await writeFile(path.join(data,'performance.json'),JSON.stringify({songId:'old',bar:2,active:true}));
  const lib=await new Library(root,data).init();assert.equal(lib.defaultId,'latest');assert.deepEqual(lib.list().map(s=>s.id).sort(),['latest','unrelated']);assert.equal(lib.get().store.get().revision,0);assert.equal(lib.get().assets,path.join(root,'seed','library','latest','assets'));
  const archives=await readdir(path.join(data,'archive'));assert.equal(archives.length,1);const backup=path.join(data,'archive',archives[0]);assert.equal(JSON.parse(await readFile(path.join(backup,'song.json'),'utf8')).revision,7);assert.equal(await readFile(path.join(backup,'media','rehearsal.mp3'),'utf8'),'old audio');assert.ok((await stat(path.join(backup,'library','older-practice','song.json'))).isFile());
  await assert.rejects(()=>stat(path.join(data,'song.json')),{code:'ENOENT'});assert.throws(()=>lib.get('old'),/not found/);await assert.rejects(()=>lib.begin(old),/retired/);
  await lib.get().store.update({revision:0,notes:[{id:'n',bar:2,part:'flute',text:'New edition note'}]});
  const app=await createApp({root,dataDir:data});assert.equal(app.store.get().id,'latest');assert.equal(app.store.get().revision,1);assert.equal(app.performance.snapshot().bar,1);assert.equal(app.performance.snapshot().active,false);assert.equal(app.performance.snapshot().songId,'latest');app.performance.close();
  assert.equal((await readdir(path.join(data,'archive'))).length,1,'An ordinary restart does not archive again or reset the latest map');assert.equal(app.library.get('unrelated').store.get().title,'unrelated');
 } finally {assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir())+path.sep+'rehearsal-retirement-'));await rm(directory,{recursive:true,force:true});}
});
