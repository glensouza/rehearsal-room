import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createApp } from '../server/index.ts';
import type { Song } from '../shared/model.ts';

test('HTTP rehearsal workflow: media seeking, director authorization, persistence and conflict handling',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'rehearsal-test-'));const data=path.join(root,'data');
 await mkdir(path.join(root,'seed','assets'),{recursive:true});await mkdir(path.join(root,'dist'),{recursive:true});
 const seed:Song={id:'test',title:'Test',arranger:'Test',measures:3,duration:10,revision:0,timingNotice:'estimated',timings:[{bar:1,seconds:0,verified:false},{bar:2,seconds:3,verified:false},{bar:3,seconds:6,verified:false}],parts:[{id:'score',name:'Score',family:'Director',pdf:'/assets/test.pdf',systems:[]}],sections:[],notes:[]};
 await writeFile(path.join(root,'seed','song.json'),JSON.stringify(seed));await writeFile(path.join(root,'seed','assets','original.webm'),'0123456789');await writeFile(path.join(root,'dist','index.html'),'<html>rehearsal</html>');
 const app=await createApp({root,dataDir:data,password:'test-director-password'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');const address=app.server.address();assert.ok(address && typeof address==='object');const base=`http://127.0.0.1:${address.port}`;
 try{
  assert.equal((await fetch(base+'/api/health')).status,200);
  assert.match(await(await fetch(base+'/api/timings.csv')).text(),/1,0:00.000,0,Estimated/);
  assert.match(await (await fetch(base+'/')).text(),/rehearsal/);
  const bytes=await fetch(base+'/assets/original.webm',{headers:{Range:'bytes=2-5'}});assert.equal(bytes.status,206);assert.equal(bytes.headers.get('content-range'),'bytes 2-5/10');assert.equal(await bytes.text(),'2345');
  assert.equal((await fetch(base+'/assets/original.webm',{headers:{Range:'bytes=30-'}})).status,416);
  const patch={revision:0,timings:seed.timings.map(t=>({...t,verified:true}))};
  assert.equal((await fetch(base+'/api/song',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)})).status,401);
  assert.equal((await fetch(base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://elsewhere.invalid'},body:'{}'})).status,403);
  const login=await fetch(base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'test-director-password'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie')!.split(';')[0];
  const put=(body:unknown)=>fetch(base+'/api/song',{method:'PUT',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
  assert.equal((await put(patch)).status,200);assert.equal((await put(patch)).status,409);
  const malformed={revision:1,timings:seed.timings.map(t=>({...t,seconds:2}))};assert.equal((await put(malformed)).status,400);
  const next={revision:1,notes:[{id:'n',bar:2,part:'all',text:'Listen for the release.'}],sections:[{id:'s',title:'Entrance',start:2,end:3,speed:.75,part:'score'}]};assert.equal((await put(next)).status,200);
  const saved=JSON.parse(await readFile(path.join(data,'song.json'),'utf8'));assert.equal(saved.revision,2);assert.equal(saved.notes[0].bar,2);assert.equal(saved.timings[0].verified,true);
  const reloaded=await createApp({root,dataDir:data,password:'test-director-password'});assert.equal(reloaded.store.get().revision,2);
  const media=await(await fetch(base+'/api/media')).json();assert.equal(media.sources[0].type,'video/webm');assert.deepEqual(media.tracks,[]);
  assert.equal((await fetch(base+'/.env')).status,403);
  const traversal=await fetch(base+'/assets/%2e%2e%2fpackage.json');assert.equal(traversal.status,403);
  const logout=await fetch(base+'/api/session',{method:'DELETE',headers:{'Content-Type':'application/json',Cookie:cookie},body:'{}'});assert.equal(logout.status,200);
  assert.equal((await fetch(base+'/api/session',{headers:{Cookie:cookie}}).then(r=>r.json())).director,false);
 }finally{app.server.closeAllConnections();await new Promise<void>(r=>app.server.close(()=>r()));assert.ok(path.resolve(root).startsWith(path.resolve(tmpdir())+path.sep+'rehearsal-test-'));await rm(root,{recursive:true,force:true});}
});
