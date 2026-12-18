import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { readFile, writeFile, mkdtemp, rm, cp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { Media } from '../server/media.ts';
import { createApp } from '../server/index.ts';

const settle = (ms=150) => new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(check) { for(let i=0;i<60;i++) { if(check()) return; await settle(50); } assert.ok(check(), 'Timed out waiting for the React update'); }
test('React workflow and fixed timing controls through Piano measures 13-15',async()=>{
 const root=path.resolve(import.meta.dirname,'..');const temporary=await mkdtemp(path.join(tmpdir(),'rehearsal-ui-'));
 const apiRoot=path.join(temporary,'app');await cp(path.join(root,'tests','fixtures','legacy'),apiRoot,{recursive:true});const correctedId=JSON.parse(await readFile(path.join(root,'seed','catalog.json'),'utf8')).defaultId;await mkdir(path.join(apiRoot,'seed','library'),{recursive:true});await cp(path.join(root,'seed','library',correctedId),path.join(apiRoot,'seed','library',correctedId),{recursive:true});
 const app=await createApp({root:apiRoot,dataDir:path.join(temporary,'data'),password:'ui-test-password'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');const address=app.server.address();const base=`http://127.0.0.1:${address.port}`;
 const secondSong={id:'ui-second-song',title:'Second rehearsal',arranger:'Test',measures:120,duration:242,revision:0,timingNotice:'Draft',timings:Array.from({length:120},(_,i)=>({bar:i+1,seconds:i*2,verified:false})),parts:[{id:'violin',name:'Violin',family:'Strings',pdf:'assets/violin.pdf',systems:[{id:'line-1',start:1,end:120,width:1200,height:200,image:'assets/violin.jpg',measures:Array.from({length:120},(_,i)=>({bar:i+1,left:i/120,width:1/120}))}]}],sections:[],notes:[]};
 await app.library.begin(secondSong);for(const file of ['violin.pdf','violin.jpg'])await app.library.upload(secondSong.id,file,Readable.from([Buffer.from('test asset')]));await app.library.finish(secondSong.id);
 const corrected=app.library.get(correctedId);assert.equal(corrected.assets,path.join(apiRoot,'seed','library',correctedId,'assets'),'Saved seed metadata must retain its bundled asset root');const mixedInputs=[];
 corrected.media=new Media(corrected.media.seedDir,path.join(temporary,'library',correctedId),'fixture-ffmpeg',`/library-assets/${correctedId}`,`/library-media/${correctedId}`,{song:()=>corrected.store.get(),run:async args=>{mixedInputs.push(args);await writeFile(args.at(-1),'ID3-fixture-mix');}});
 const dom=new JSDOM('<div id="root"></div>',{url:base+'/?part=trumpet-1&bar=50&end=51&speed=0.75&loop=1',pretendToBeVisual:true});
 const original={};const replacements={window:dom.window,document:dom.window.document,navigator:dom.window.navigator,location:dom.window.location,localStorage:dom.window.localStorage,HTMLElement:dom.window.HTMLElement,HTMLMediaElement:dom.window.HTMLMediaElement,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window)};
 for(const [key,value]of Object.entries(replacements)){original[key]=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});}
 const originalFetch=globalThis.fetch;
 const login=await originalFetch(base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'ui-test-password'})});
 assert.equal(login.status,200);let cookie=login.headers.get('set-cookie').split(';')[0];
 globalThis.fetch=async(url,init)=>{const headers=new Headers(init?.headers);if(cookie)headers.set('Cookie',cookie);const response=await originalFetch(new URL(url,base),{...init,headers});const next=response.headers.get('set-cookie');if(next)cookie=next.split(';')[0];return response;};
 Object.defineProperty(dom.window.HTMLMediaElement.prototype,'readyState',{get(){return 4}});
 Object.defineProperty(dom.window.HTMLMediaElement.prototype,'paused',{get(){return !this._playing}});
 dom.window.HTMLMediaElement.prototype.play=function(){this._playing=true;this.dispatchEvent(new dom.window.Event('play'));return Promise.resolve();};
 dom.window.HTMLMediaElement.prototype.pause=function(){this._playing=false;this.dispatchEvent(new dom.window.Event('pause'));};
 dom.window.scrollTo=()=>{};
 dom.window.HTMLElement.prototype.scrollTo=function(options){this._scrollCalls??=[];this._scrollCalls.push(options);if(typeof options.top==='number')this.scrollTop=options.top;if(typeof options.left==='number')this.scrollLeft=options.left;};
 const tempFile=path.join(root,'client','src',`.ui-test-${randomUUID()}.mjs`);const performanceFile=tempFile.replace('.mjs','-performance.mjs');const instructionsFile=tempFile.replace('.mjs','-instructions.mjs');let testRoot;
 try{
  let source=await readFile(path.join(root,'client','src','main.tsx'),'utf8');source=source.replace("import './style.css';",'').replaceAll("'../../shared/model'","'../../shared/model.ts'");
  source=source.replace("createRoot(document.getElementById('root')!).render(<App/>);","export const testRoot=createRoot(document.getElementById('root')!);testRoot.render(<App/>);");
  const performanceSource=await readFile(path.join(root,'client','src','PerformanceRoom.tsx'),'utf8');
  await writeFile(performanceFile,ts.transpileModule(performanceSource,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext}}).outputText);
  source=source.replace("'./PerformanceRoom.tsx'",JSON.stringify('./'+path.basename(performanceFile)));
  const instructionsSource=await readFile(path.join(root,'client','src','InstructionsPage.tsx'),'utf8');await writeFile(instructionsFile,ts.transpileModule(instructionsSource,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext}}).outputText);source=source.replace("'./InstructionsPage.tsx'",JSON.stringify('./'+path.basename(instructionsFile)));
  const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext,verbatimModuleSyntax:true}}).outputText;await writeFile(tempFile,compiled);({testRoot}=await import(pathToFileURL(tempFile).href));
  for(let i=0;i<30&&!dom.window.document.querySelector('video');i++)await settle(50);
  const document=dom.window.document;assert.match(document.body.textContent,/Go Tell It on the Mountain/);assert.match(document.body.textContent,/91 saved bar starts are estimated/);assert.equal(document.querySelector('.practice-upgrade'),null);
  const video=document.querySelector('video');assert.ok(video);video.dispatchEvent(new dom.window.Event('loadedmetadata'));await settle();
  const song=app.store.get();const start=song.timings[49].seconds;assert.equal(video.currentTime,start);assert.equal(video.playbackRate,.75);assert.equal(document.querySelector('.transport-measure strong').textContent,'50');
  document.querySelector('.play-button').click();await settle();assert.equal(video.paused,false);
  video.currentTime=song.timings[50].seconds+.1;await settle();assert.equal(document.querySelector('.transport-measure strong').textContent,'51');assert.equal(document.querySelector('.measure-hit.highlight').getAttribute('aria-label'),'Go to measure 51');
  video.currentTime=song.timings[51].seconds+.1;await settle();assert.equal(video.currentTime,start);assert.equal(document.querySelector('.transport-measure strong').textContent,'50');
  const select=document.querySelector('#part');select.value='alto-saxophone-2';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();assert.equal(document.querySelector('.chart-title strong').textContent,'Alto Saxophone 2');
  document.querySelector('.share-top').click();await settle();const link=document.querySelector('.share-modal input').value;assert.match(link,/part=alto-saxophone-2/);assert.match(link,/bar=50/);assert.match(link,/end=51/);assert.match(link,/speed=0.75/);assert.doesNotMatch(link,/password|session/);
  // Keep the score in view while correcting a different measure from the saved playback map.
  [...document.querySelectorAll('.share-modal button')].find(b=>b.textContent==='Done').click();
  [...document.querySelectorAll('.role-switch button')].find(b=>b.textContent==='Director').click();await settle();
  [...document.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Timing editor').click();await settle();
  const preview=document.querySelector('[aria-label="Chart while editing timing"]');assert.ok(preview);
  assert.equal(document.querySelector('#mark-bar').value,'50');
  assert.equal(preview.querySelector('.measure-hit.highlight').getAttribute('aria-label'),'Show measure 50 for timing');
  assert.equal(document.querySelector('.transport-loop').getAttribute('aria-pressed'),'false');
  const playheadBefore=video.currentTime;
  preview.querySelector('[aria-label="Show measure 49 for timing"]').click();await settle();
  assert.equal(document.querySelector('#mark-bar').value,'49');assert.equal(video.currentTime,playheadBefore);
  assert.equal(preview.querySelector('[data-testid="timing-chart-measure"]').textContent,'49');
  const markedAt=song.timings[48].seconds+.123;video.currentTime=markedAt;
  document.querySelector('[aria-label="Mark current measure at playhead"]').click();await settle();
  assert.equal(document.querySelector('[aria-label="Measure 49 start"]').value,'1:48.123');
  assert.equal(document.querySelector('[aria-label="Measure 49 verified"]').checked,true);
  assert.equal(document.querySelector('#mark-bar').value,'50');assert.equal(video.currentTime,markedAt);
  assert.equal(preview.querySelector('[data-testid="timing-chart-measure"]').textContent,'50');
  assert.equal(app.store.get().timings[48].seconds,song.timings[48].seconds,'Draft timing remains unsaved until Save');
  preview.querySelector('[aria-label="Follow recording in timing chart"]').click();
  video.currentTime=song.timings[50].seconds+.1;await waitFor(()=>document.querySelector('#mark-bar').value==='51');
  assert.equal(document.querySelector('#mark-bar').value,'51');
  assert.equal(preview.querySelector('.measure-hit.highlight').getAttribute('aria-label'),'Show measure 51 for timing');
  document.querySelector('[aria-label="Show measure 52 in timing chart"]').click();await settle();
  assert.equal(document.querySelector('#mark-bar').value,'52');
  assert.equal(preview.querySelector('[aria-label="Follow recording in timing chart"]').getAttribute('aria-pressed'),'false');
  assert.equal(video.currentTime,song.timings[50].seconds+.1);
  const chartSelect=document.querySelector('#part');chartSelect.value='piano';chartSelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();
  assert.equal(preview.querySelector('.timing-chart-toolbar strong').textContent,'Piano');
  assert.equal(preview.querySelector('[data-testid="timing-chart-measure"]').textContent,'52');

  // Regression: Piano 13-15 changes graphic aspect ratio; the marking controls must
  // stay in the fixed transport, retain their DOM identity, and never seek audio.
  const stylesheet=await readFile(path.join(root,'client','src','style.css'),'utf8');
  const style=document.createElement('style');style.textContent=stylesheet;document.head.append(style);
  const dock=document.querySelector('[aria-label="Fixed timing controls"]');
  const markButton=dock.querySelector('[aria-label="Mark current measure at playhead"]');
  assert.equal(dock.closest('footer'),document.querySelector('footer.transport'));
  assert.equal(dock.closest('.timing-area'),null);assert.equal(dock.closest('.score-panel'),null);
  assert.equal(dom.window.getComputedStyle(document.querySelector('footer.transport')).position,'fixed');
  assert.equal(dom.window.getComputedStyle(markButton).width,'176px');
  assert.equal(dom.window.getComputedStyle(markButton).height,'50px');
  assert.equal(markButton.textContent,'Mark');
  const piano=song.parts.find(p=>p.id==='piano');const sys13=piano.systems.find(s=>s.start<=13&&s.end>=13);const sys15=piano.systems.find(s=>s.start<=15&&s.end>=15);
  assert.notEqual(sys13.width/sys13.height,sys15.width/sys15.height,'Piano fixture has the changing graphic height reported by the user');
  document.querySelector('[aria-label="Show measure 13 in timing chart"]').click();await settle();
  for(const [measure,time]of [[13,50.75],[14,52.35],[15,53.95]]){
    assert.equal(document.querySelector('#mark-bar').value,String(measure));
    assert.equal(preview.querySelector('[data-testid="timing-chart-measure"]').textContent,String(measure));
    assert.equal(document.querySelector('[aria-label="Mark current measure at playhead"]'),markButton,'Same button node across changing charts');
    assert.equal(dom.window.getComputedStyle(markButton).width,'176px');assert.equal(dom.window.getComputedStyle(markButton).height,'50px');
    video.currentTime=time;
    if(measure===14){document.body.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'m',code:'KeyM',bubbles:true}));}
    else{markButton.click();}
    await settle();
    assert.equal(document.querySelector('#mark-bar').value,String(measure+1));assert.equal(video.currentTime,time);
    assert.equal(document.querySelector(`[aria-label="Measure ${measure} verified"]`).checked,true);
    if(measure===14){document.body.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'m',code:'KeyM',repeat:true,bubbles:true}));await settle();assert.equal(document.querySelector('#mark-bar').value,'15','Holding M must not mark extra measures');}
  }
  assert.equal(document.querySelector('[aria-label="Measure 13 start"]').value,'0:50.750');
  assert.equal(document.querySelector('[aria-label="Measure 14 start"]').value,'0:52.350');
  assert.equal(document.querySelector('[aria-label="Measure 15 start"]').value,'0:53.950');
  document.querySelector('#mark-bar').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'m',code:'KeyM',bubbles:true}));await settle();assert.equal(document.querySelector('#mark-bar').value,'16','Typing in a field must not trigger the marking shortcut');
  dock.querySelector('.calibration-save').click();await waitFor(()=>app.store.get().timings[12].seconds===50.75);await waitFor(()=>!document.querySelector('.calibration-save').disabled);
  assert.equal(app.store.get().timings[12].seconds,50.75);assert.equal(app.store.get().timings[13].seconds,52.35);assert.equal(app.store.get().timings[14].seconds,53.95);

  // Simulated nested layout: follow must move down and across the Piano 13-15
  // systems, stay enabled through gestures, and recover after image/layout changes.
  [...document.querySelectorAll('.role-switch button')].find(b=>b.textContent==='Player').click();await settle();
  const reader=document.querySelector('[aria-label="Scrollable instrument chart"]');
  Object.defineProperty(reader,'clientHeight',{configurable:true,value:200});
  reader.getBoundingClientRect=()=>({top:100,left:0,width:600,height:200,bottom:300,right:600});
  function layoutSystem(system,contentTop,height){
    const row=document.querySelector(`img[src="${system.image}"]`).closest('.chart-system');const inner=row.querySelector('.system-scroll');
    row.getBoundingClientRect=()=>({top:100+contentTop-reader.scrollTop,left:0,width:900,height,bottom:100+contentTop-reader.scrollTop+height,right:900});
    Object.defineProperty(inner,'clientWidth',{configurable:true,value:240});Object.defineProperty(inner,'scrollWidth',{configurable:true,value:900});
    inner.getBoundingClientRect=()=>({top:100+contentTop-reader.scrollTop,left:50,width:240,height,bottom:0,right:290});
    for(const cell of row.querySelectorAll('.measure-hit'))cell.getBoundingClientRect=()=>({top:100+contentTop-reader.scrollTop,left:50+parseFloat(cell.style.left)/100*900-inner.scrollLeft,width:parseFloat(cell.style.width)/100*900,height,bottom:0,right:0});
    return {row,inner};
  }
  const reader13=layoutSystem(sys13,350,160),reader15=layoutSystem(sys15,550,250);
  video.currentTime=50.75;await settle();assert.equal(reader.scrollTop,334);
  const left13=reader13.inner.scrollLeft;assert.ok(left13>0);
  reader13.inner.dispatchEvent(new dom.window.WheelEvent('wheel',{bubbles:true,deltaY:20}));await settle();
  assert.equal(document.querySelector('[aria-label="Follow playback"]').getAttribute('aria-pressed'),'true','Gestures must not silently disable Follow');
  video.currentTime=52.35;await settle();assert.ok(reader13.inner.scrollLeft>left13,'Follow pans to measure 14 inside the same line');
  video.currentTime=53.95;await settle();assert.equal(reader.scrollTop,534,'Follow advances to the next system at measure 15');
  const follow=document.querySelector('[aria-label="Follow playback"]');follow.click();await settle();reader.scrollTop=0;
  reader15.row.querySelector('img').dispatchEvent(new dom.window.Event('load'));await settle();assert.equal(reader.scrollTop,0,'Explicitly paused Follow does not scroll');
  follow.click();await settle();assert.equal(reader.scrollTop,534,'Enabling Follow immediately finds the active system');
  reader.scrollTop=0;reader15.row.querySelector('img').dispatchEvent(new dom.window.Event('load'));await settle();assert.equal(reader.scrollTop,534,'Image load resynchronizes Follow without needing another bar change');
  reader.scrollTop=0;dom.window.dispatchEvent(new dom.window.Event('resize'));await settle();assert.equal(reader.scrollTop,534,'Viewport resize resynchronizes Follow');
  [...document.querySelectorAll('.chart-tools button')].find(b=>b.textContent==='Full chart').click();await settle();assert.equal(reader.scrollTop,0,'Measure view starts at the top of the active measure');
  assert.equal(reader.querySelector('img').alt,'Piano, measure 15');

  // An expired/restarted server session must prompt for login without losing the
  // pending save, and a browser refresh must offer the tab's unsaved draft back.
  [...document.querySelectorAll('.role-switch button')].find(b=>b.textContent==='Director').click();await settle();
  [...document.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Timing editor').click();await settle();
  document.querySelector('[aria-label="Show measure 16 in timing chart"]').click();await settle();
  video.currentTime=55.41;document.querySelector('[aria-label="Mark current measure at playhead"]').click();await settle();
  const draftKey='rehearsal.timing-draft.'+song.id;
  assert.equal(JSON.parse(dom.window.sessionStorage.getItem(draftKey)).times[16],'0:55.410');
  const unload=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(unload);assert.equal(unload.defaultPrevented,true);
  await originalFetch(base+'/api/session',{method:'DELETE',headers:{'Content-Type':'application/json',Cookie:cookie},body:'{}'});
  document.querySelector('.calibration-save').click();await settle(250);
  const reauth=document.querySelector('.reauth-modal');assert.ok(reauth);assert.match(reauth.textContent,/unsaved changes are still here/);
  assert.equal(JSON.parse(dom.window.sessionStorage.getItem(draftKey)).times[16],'0:55.410');
  const password=reauth.querySelector('[aria-label="Director password"]');
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(password,'ui-test-password');
  password.dispatchEvent(new dom.window.Event('input',{bubbles:true}));password.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle(50);
  reauth.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await waitFor(()=>app.store.get().timings[15].seconds===55.41);await waitFor(()=>!document.querySelector('.reauth-modal'));
  assert.equal(document.querySelector('.reauth-modal'),null,'Successful reauthentication retries the save');
  assert.equal(app.store.get().timings[15].seconds,55.41);assert.equal(app.store.get().timings[15].verified,true);
  assert.equal(document.querySelector('[aria-label="Measure 16 start"]').value,'0:55.410');
  await waitFor(()=>dom.window.sessionStorage.getItem(draftKey)===null);assert.equal(dom.window.sessionStorage.getItem(draftKey),null,'Successful save clears only the saved draft');
  document.querySelector('[aria-label="Show measure 17 in timing chart"]').click();await settle();
  document.querySelector('video').currentTime=57.1;document.querySelector('[aria-label="Mark current measure at playhead"]').click();await settle();
  assert.ok(dom.window.sessionStorage.getItem(draftKey));
  testRoot.unmount();await settle(30);
  ({testRoot}=await import(pathToFileURL(tempFile).href+'?restored-tab=1'));
  for(let i=0;i<30&&!document.querySelector('.recovery-modal');i++)await settle(50);
  const recovery=document.querySelector('.recovery-modal');assert.ok(recovery);
  [...recovery.querySelectorAll('button')].find(b=>b.textContent==='Restore draft').click();await settle();
  assert.equal(document.querySelector('[aria-label="Measure 17 start"]').value,'0:57.100');
  assert.equal(document.querySelector('[aria-label="Measure 17 verified"]').checked,true);
  document.querySelector('.calibration-save').click();await settle(250);
  await waitFor(()=>dom.window.sessionStorage.getItem(draftKey)===null);assert.equal(app.store.get().timings[16].seconds,57.1);assert.equal(dom.window.sessionStorage.getItem(draftKey),null);
  // The library re-mounts each song's media/editor state and keeps tab drafts isolated.
  const chooseSong = async id => { const picker=document.querySelector('#song-library');picker.value=id;picker.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle(180); };
  await chooseSong(secondSong.id);await waitFor(()=>document.querySelector('.song-heading h1')?.textContent==='Second rehearsal');
  assert.equal(document.querySelector('#part').value,'violin');assert.match(document.querySelector('#part').textContent,/Strings|Violin/);
  assert.equal(document.querySelector('.range-inputs input[max="120"]').max,'120');
  assert.equal(document.querySelector('.transport-measure strong').textContent,'1');assert.equal(document.querySelector('video').getAttribute('src'),null);
  [...document.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Timing editor').click();await settle();
  const secondStart=document.querySelector('[aria-label="Measure 2 start"]');const inputSetter=Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set;inputSetter.call(secondStart,'0:02.100');secondStart.dispatchEvent(new dom.window.Event('input',{bubbles:true}));secondStart.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();
  const secondDraft='rehearsal.timing-draft.'+secondSong.id;assert.ok(dom.window.sessionStorage.getItem(secondDraft));
  await chooseSong(song.id);assert.ok(document.querySelector('#song-switch-title'));
  [...document.querySelectorAll('.share-modal button')].find(b=>b.textContent==='Switch and keep tab draft').click();await waitFor(()=>document.querySelector('.song-heading h1')?.textContent===song.title);
  assert.equal(document.querySelector('.recovery-modal'),null,'The first song must not receive the second song?s draft');
  await chooseSong(secondSong.id);await waitFor(()=>document.querySelector('.recovery-modal'));
  [...document.querySelectorAll('.recovery-modal button')].find(b=>b.textContent==='Restore draft').click();await settle();
  [...document.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Timing editor').click();await settle();
  assert.equal(document.querySelector('[aria-label="Measure 2 start"]').value,'0:02.100');
  assert.equal(app.library.get(secondSong.id).store.get().timings[1].seconds,2,'Changing songs must not silently save draft edits');

  // Corrected practice controls use the new timeline and never enable unreviewed parts by default.
  document.querySelector('.calibration-save').click();await waitFor(()=>!dom.window.sessionStorage.getItem(secondDraft));
  await chooseSong(correctedId);await waitFor(()=>document.querySelector('.practice-mixer'));
  assert.equal(document.querySelector('.practice-mixer').closest('.score-panel'),document.querySelector('.score-panel'),'Mix controls sit above the chart, not below the sidebar player');assert.match(document.querySelector('.edition-banner').textContent,/All imported instruments/);const options=[...document.querySelector('#part').options].map(o=>o.value);assert.ok(options.includes('tenor-saxophone-1')&&options.includes('flute'));assert.ok(options.includes('alto-saxophone-2')&&options.includes('trumpet-4')&&!options.includes('clarinet')&&!options.includes('guitar')&&!options.includes('drums'));assert.equal(document.querySelector('#part').value,'alto-saxophone-1');
  assert.equal(document.querySelector('video').getAttribute('src'),null,'The full export with omitted instruments is not the automatic fallback');
  const clickMix=text=>[...document.querySelectorAll('.practice-mixer button')].find(b=>b.textContent===text).click();
  clickMix('Solo my instrument');await waitFor(()=>document.querySelector('video').getAttribute('src')?.includes('/audio/alto-saxophone-1.mp3'));
  assert.equal(document.querySelector('.play-button').disabled,false);
  const mixButton=text=>[...document.querySelectorAll('.practice-mixer button')].find(b=>b.textContent===text);assert.equal(mixButton('Solo my instrument').getAttribute('aria-pressed'),'true');assert.equal(mixButton('Performance band').getAttribute('aria-pressed'),'false');
  clickMix('Band without my instrument');await waitFor(()=>document.querySelector('video').getAttribute('src')?.includes('/practice-'));
  assert.equal(mixButton('Band without my instrument').getAttribute('aria-pressed'),'true');assert.equal(mixButton('Solo my instrument').getAttribute('aria-pressed'),'false');assert.equal(mixButton('Performance band').getAttribute('aria-pressed'),'false');
  const args=mixedInputs.at(-1);assert.equal(args.filter(a=>a==='-i').length,10);assert.ok(!args.some(a=>a.endsWith('guitar.mp3')||a.endsWith('drums.mp3')||a.endsWith('alto-saxophone-1.mp3')));
  clickMix('Saxophones');await waitFor(()=>mixButton('Saxophones').getAttribute('aria-pressed')==='true');assert.equal(mixButton('Performance band').getAttribute('aria-pressed'),'false');assert.equal(mixButton('Band without my instrument').getAttribute('aria-pressed'),'false');clickMix('Performance band');await waitFor(()=>mixButton('Performance band').getAttribute('aria-pressed')==='true');assert.equal(mixButton('Saxophones').getAttribute('aria-pressed'),'false');
  const currentVideo=document.querySelector('video');currentVideo.currentTime=108.75;await settle(180);assert.equal(document.querySelector('.transport-measure strong').textContent,'50');
  const partMenu=document.querySelector('#part');partMenu.value='piano';partMenu.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();
  [...document.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Timing editor').click();await settle();document.querySelector('[aria-label="Show measure 6 in timing chart"]').click();await settle();
  assert.match(document.querySelector('[aria-label="Chart while editing timing"]').textContent,/Rest 2 of 7/);
  const restHits=[...document.querySelectorAll('.timing-chart-preview .measure-hit')].filter(b=>b.getAttribute('aria-current')==='true');assert.equal(restHits.length,1,'One printed rest block highlights the current logical measure');


  // Reading help preserves the editor, suppresses rehearsal shortcuts and pauses audio.
  currentVideo.currentTime=corrected.store.get().timings[5].seconds+.01;document.querySelector('.mark-now').click();await settle();
  const pendingTime=document.querySelector('[aria-label="Measure 6 start"]').value;
  const targetBeforeGuide=document.querySelector('#mark-bar').value;
  [...document.querySelectorAll('.role-switch button')].find(b=>b.textContent==='Instructions').click();await settle();
  assert.equal(document.querySelector('.workspace').hidden,true);assert.ok(document.querySelector('.instructions-page'));
  assert.equal(document.querySelectorAll('.guide-video-card video').length,8);assert.ok(document.querySelector('.guide-site-link').href.startsWith('https://rehearsal-room.coronasda.church/'));
  assert.equal(document.querySelector('.transport'),null);assert.ok(dom.window.location.search.includes('help=1'));
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'m',code:'KeyM'}));await settle();assert.equal(document.querySelector('[data-testid="timing-chart-measure"]').textContent,targetBeforeGuide);
  assert.equal(document.querySelector('[aria-label="Measure 6 start"]').value,pendingTime);
  [...document.querySelectorAll('.instructions-page button')].find(b=>b.textContent==='Return to rehearsal').click();await settle();
  assert.equal(document.querySelector('.workspace').hidden,false);assert.equal(document.querySelector('#mark-bar').value,targetBeforeGuide);assert.ok(document.querySelector('.calibration-save'));
  assert.equal(document.querySelector('[aria-label="Measure 6 start"]').value,pendingTime);assert.ok(dom.window.sessionStorage.getItem('rehearsal.timing-draft.'+correctedId));

 }finally{
  // Unmount to cancel application timers and animation frames before closing the virtual window.
  testRoot?.unmount();await settle(30);
  dom.window.close();globalThis.fetch=originalFetch;
  for(const key of Object.keys(replacements)){if(original[key])Object.defineProperty(globalThis,key,original[key]);else delete globalThis[key];}
  app.server.closeAllConnections();await new Promise(resolve=>app.server.close(resolve));await rm(tempFile,{force:true});await rm(performanceFile,{force:true});await rm(instructionsFile,{force:true});assert.ok(path.resolve(temporary).startsWith(path.resolve(tmpdir())+path.sep+'rehearsal-ui-'));await rm(temporary,{recursive:true,force:true});
 }
});
