import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { guideSections, guideVideos, playerUrl } from '../client/src/instructions-content.ts';
import { instructionsShots } from '../client/src/instructions-shots.ts';
import { createApp } from '../server/index.ts';

const root=path.resolve(import.meta.dirname,'..');
test('instruction screenshots cover every numbered control and video links identify written chapters',async()=>{
  assert.equal(playerUrl,'https://rehearsal-room.coronasda.church/');
  assert.equal(new Set(guideSections.map(section=>section.id)).size,guideSections.length);
  assert.equal(Object.keys(instructionsShots).length,11);
  let callouts=0;
  for(const section of guideSections){
    if(!section.shot)continue;
    const shot=instructionsShots[section.shot];assert.ok(shot,section.id);
    const image=await readFile(path.join(root,'client','public',shot.image));
    assert.equal(image.toString('ascii',0,4),'RIFF');assert.equal(image.toString('ascii',8,12),'WEBP');
    for(const item of section.items){
      if(!item.target)continue;
      const box=shot.targets[item.target];assert.ok(box,section.id+': '+item.target);
      assert.ok(box.x>=0&&box.y>=0&&box.width>0&&box.height>0);
      assert.ok(box.x+box.width<=shot.width+3&&box.y+box.height<=shot.height+3,section.id+': bounds');callouts++;
    }
  }
  assert.equal(callouts,58);
  assert.equal(guideVideos.length,8);
  for(const video of guideVideos)assert.ok(guideSections.some(section=>section.id===video.section));
});

test('help screenshots serve as WebP and placeholder videos support byte-range playback',async()=>{
  const temporary=await mkdtemp(path.join(tmpdir(),'rehearsal-instructions-'));
  const assets=path.join(temporary,'dist','instructions');await mkdir(assets,{recursive:true});
  await cp(path.join(root,'tests','fixtures','legacy','seed'),path.join(temporary,'seed'),{recursive:true});
  for(const file of ['overview.webp','section-bumper.mp4'])await cp(path.join(root,'client','public','instructions',file),path.join(assets,file));
  const app=await createApp({root:temporary,dataDir:path.join(temporary,'data'),password:'test-only'});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const address=app.server.address();assert.ok(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}`;
  try{
    const image=await fetch(base+'/instructions/overview.webp');assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/webp');
    const video=await fetch(base+'/instructions/section-bumper.mp4',{headers:{Range:'bytes=0-1023'}});assert.equal(video.status,206);assert.equal(video.headers.get('content-type'),'video/mp4');assert.equal((await video.arrayBuffer()).byteLength,1024);
  }finally{
    app.performance.close();app.server.closeAllConnections();await new Promise<void>(resolve=>app.server.close(()=>resolve()));
    assert.ok(path.resolve(temporary).startsWith(path.resolve(tmpdir())+path.sep+'rehearsal-instructions-'));await rm(temporary,{recursive:true,force:true});
  }
});
