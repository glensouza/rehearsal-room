// Capture the real app against original demonstration data, never private scores.
// First run prepare_instructions_demo.py --output <demo-root>, then npm run build.
// node scripts/capture-instructions.mjs <demo-root> [--qa]
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.ts';

const root=path.resolve(import.meta.dirname,'..');
const demo=path.resolve(process.argv[2] || path.join(root,'..','tmp','instructions-capture','demo'));
const qa=process.argv.includes('--qa');
const output=path.join(root,'client','public','instructions');
await mkdir(output,{recursive:true});await cp(path.join(root,'dist'),path.join(demo,'dist'),{recursive:true});
const app=await createApp({root:demo,dataDir:path.join(demo,'data'),password:'instructions-demo-only'});
const entry=app.library.get('tutorial-demo');
const audio='/library-assets/tutorial-demo/audio/demo.wav';
const ids=entry.store.get().practiceAudio.tracks.map(t=>t.partId);
entry.media.state=async()=>({status:'ready',message:'Demonstration practice audio is ready.',preferredSource:audio,sources:[{url:audio,label:'Performance band',type:'audio/wav'}],tracks:ids.map(id=>({id,name:entry.store.get().parts.find(p=>p.id===id).name,url:audio,offset:0})),practice:{defaultParts:ids,excludedParts:[],band:{status:'ready',url:audio,message:'Performance mix ready.',parts:ids}}});
entry.media.mix=async parts=>({status:'ready',url:audio,message:'Practice mix ready.',parts});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base=`http://127.0.0.1:${app.server.address().port}`;
const profile=path.join(demo,`browser-${Date.now()}`);
const edge=process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browserLog=openSync(path.join(demo,'browser-capture.log'),'w');
const browser=spawn(edge,['--headless=new','--disable-gpu','--in-process-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--hide-scrollbars','--remote-debugging-port=0','--user-data-dir='+profile,base+'/?part=piano&bar=13&end=16'],{stdio:['ignore','ignore',browserLog],windowsHide:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;let sequence=0;const requests=new Map();
async function call(method,params={}) {
  return new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{requests.delete(id);reject(new Error('Browser timeout: '+method));},20000);requests.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});
}
async function evaluate(expression){const value=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw new Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);return value.result.value;}
async function wait(expression){for(let i=0;i<80;i++){if(await evaluate(expression))return;await delay(100);}throw new Error('UI did not become ready: '+expression);}
async function click(text){await evaluate(`(()=>{const button=[...document.querySelectorAll('button,a,summary')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!button)throw Error('Missing button '+${JSON.stringify(text)});button.click()})()`);await delay(140);}
async function select(selector,value){await evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});element.value=${JSON.stringify(value)};element.dispatchEvent(new Event('change',{bubbles:true}));})()`);await delay(140);}
const shots={};
async function capture(id,selector,targets={},maximumHeight=1200){
  if(selector)await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start'})`);else await evaluate('window.scrollTo(0,0)');
  await delay(220);
  const bounds=await evaluate(`(()=>{const wanted=${JSON.stringify(targets)};const find=selector=>selector.startsWith('text=')?[...document.querySelectorAll('button,a,summary')].find(e=>e.textContent.trim()===selector.slice(5)):document.querySelector(selector);const element=${selector?`find(${JSON.stringify(selector)})`:'null'};const rect=element?.getBoundingClientRect();const clip=rect?{x:Math.max(0,Math.floor(rect.x+scrollX-8)),y:Math.max(0,Math.floor(rect.y+scrollY-8)),width:Math.ceil(rect.width+16),height:Math.min(${maximumHeight},Math.ceil(rect.height+16))}:{x:0,y:scrollY,width:innerWidth,height:innerHeight};const boxes={};for(const [key,selectors] of Object.entries(wanted)){const elements=(Array.isArray(selectors)?selectors:[selectors]).map(find);if(elements.some(e=>!e))throw Error('Missing screenshot control '+key);const all=elements.map(e=>e.getBoundingClientRect());const x=Math.min(...all.map(r=>r.x))+scrollX-clip.x,y=Math.min(...all.map(r=>r.y))+scrollY-clip.y;const right=Math.max(...all.map(r=>r.right))+scrollX-clip.x,bottom=Math.max(...all.map(r=>r.bottom))+scrollY-clip.y;if(x>=-1&&y>=-1&&right<=clip.width+1&&bottom<=clip.height+1)boxes[key]={x:Math.max(0,x-2),y:Math.max(0,y-2),width:right-x+4,height:bottom-y+4};else console.warn('Outside capture: '+key);}return{clip,boxes};})()`);
  const result=await call('Page.captureScreenshot',{format:'webp',quality:90,captureBeyondViewport:true,clip:{...bounds.clip,scale:1}});
  const image=`/instructions/${id}.webp`;await writeFile(path.join(output,id+'.webp'),Buffer.from(result.data,'base64'));
  shots[id]={image,width:bounds.clip.width,height:bounds.clip.height,targets:bounds.boxes};console.log('Captured '+id+' ('+Object.keys(bounds.boxes).length+' callouts)');
}
try{
  let port;
  for(let i=0;i<80;i++){try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(150);}}
  assert.ok(port,'Browser did not start');
  const tabs=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  ws.onmessage=event=>{const value=JSON.parse(event.data);const request=requests.get(value.id);if(!request)return;requests.delete(value.id);clearTimeout(request.timer);value.error?request.reject(new Error(value.error.message)):request.resolve(value.result);};
  await call('Browser.getVersion');await call('Emulation.setDeviceMetricsOverride',{width:1600,height:1200,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:base+'/?part=piano&bar=13&end=16'});await wait('!!document.querySelector(".practice-mixer")');await wait('[...document.images].every(image=>image.complete)');
  if(!qa){
    await capture('overview',null,{views:'.role-switch',song:'#song-library',refresh:'text=Refresh library',part:'#part',workspace:'.panel-tabs',pdf:'.download-link',share:'.share-top'});
    await capture('chart','.score-panel',{focus:'.chart-tools button:first-child',follow:'[aria-label="Follow playback"]',zoom:'[aria-label="Chart zoom"]',measure:'.chart-viewport .measure-hit.highlight'},1000);
    await click('Solo my instrument');assert.equal(await evaluate('document.querySelector(".mix-buttons button:nth-child(2)").getAttribute("aria-pressed")'),'true');assert.equal(await evaluate('document.querySelector(".mix-buttons button:first-child").getAttribute("aria-pressed")'),'false');
    await capture('mixes','.practice-mixer',{band:'text=Performance band',solo:'text=Solo my instrument',minus:'text=Band without my instrument',sections:'.section-mixes',status:'.mix-status',download:'.practice-mixer a[download]'});
    await capture('transport','.transport',{current:'.transport-measure','previous-next':['[aria-label="Previous measure"]','[aria-label="Next measure"]'],play:'.play-button',loop:'.transport-loop',position:'.scrubber','volume-speed':['.volume','.transport-speed']});
    await capture('passage','.passage',{range:'.range-inputs',go:'.passage-buttons .primary',loop:'.passage-buttons .loop-button',speed:'.practice-settings>label:first-child',count:'.countin-select',save:'.save-passage'});
    await evaluate(`fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'instructions-demo-only'})}).then(r=>r.json())`);
    await call('Page.reload');await wait('!!document.querySelector(".practice-mixer")');await click('Director');await select('#part','piano');await click('Rehearsal notes');
    await capture('notes','.notes-area',{jump:'.note>button',compose:'.note-form',publish:'text=Publish note',remove:'text=Remove'});
    await click('Timing editor');await capture('timing',null,{follow:'[aria-label="Follow recording in timing chart"]',preview:'[aria-label="Toggle timing chart measure view"]',target:'#mark-bar',mark:'.mark-now',advance:'.calibration-preferences',save:'.calibration-save'});
    await capture('timing-table','.timing-area',{time:'[aria-label="Measure 1 start"]',verified:'[aria-label="Measure 1 verified"]',listen:'[aria-label="Listen to measure 1"]',interpolate:'text=Interpolate between verified bars',backup:'text=Download draft backup'},1100);
    await evaluate(`document.querySelector('.song-library details').open=true`);await capture('library','.song-library',{import:'.song-library summary',folder:'.folder-import'});
    await click('Player');await click('Live performance');await wait('document.querySelector(".live-session strong")?.textContent==="Connected"');await click('Add second instrument');await select('[aria-label="Stand instrument 1"]','trombone-1');await select('[aria-label="Stand instrument 2"]','trumpet-1');
    await evaluate(`fetch('/api/performance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command:'jump',bar:5,songId:'tutorial-demo',requestId:crypto.randomUUID()})}).then(r=>r.json())`);
    await click('Stand view');await delay(200);await capture('live-player',null,{connection:'.live-session',part:'[aria-label="Stand instrument 1"]',second:'text=Remove second instrument',stand:'text=Exit stand view',notation:'.live-stage',browse:['text=Browse previous','text=Browse next'],rejoin:'text=Following band',jump:'.live-controls form',share:'text=Share stand link'});
    await click('Exit stand view');await click('Director');await click('Stand view');await capture('live-director',null,{next:['text=Previous','text=Next measure'],jump:'.live-controls form',session:'text=Start session'});
    await writeFile(path.join(root,'client','src','instructions-shots.ts'),"export type ShotBox = { x: number; y: number; width: number; height: number };\nexport type GuideShot = { image: string; width: number; height: number; targets: Record<string, ShotBox> };\nexport const instructionsShots: Record<string, GuideShot> = "+JSON.stringify(shots,null,2)+';\n');
  }else{
    await click('Instructions');await wait('!!document.querySelector(".instructions-page")');
    assert.equal(await evaluate('document.querySelectorAll(".guide-screenshot").length'),11);
    for(let index=0;index<11;index++){
      await evaluate(`document.querySelectorAll('.guide-screenshot')[${index}].scrollIntoView({block:'center'})`);
      await wait(`(()=>{const image=document.querySelectorAll('.guide-screenshot img')[${index}];return image.complete&&image.naturalWidth>0;})()`);
    }
    await evaluate('window.scrollTo(0,0)');await delay(150);
    assert.equal(await evaluate('document.querySelectorAll(".guide-video-card video").length'),8);
    assert.equal(await evaluate('document.querySelector(".workspace").hidden'),true);
    await call('Page.captureScreenshot',{format:'png'}).then(result=>writeFile(path.join(demo,'instructions-desktop.png'),Buffer.from(result.data,'base64')));
    await evaluate(`document.querySelector('.guide-screenshot button').click()`);assert.equal(await evaluate('!!document.querySelector("dialog[open]")'),true);await evaluate('document.querySelector("dialog[open]").close()');
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await evaluate('window.scrollTo(0,0)');await delay(200);
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Instructions must not overflow a phone viewport');
    await call('Page.captureScreenshot',{format:'png'}).then(result=>writeFile(path.join(demo,'instructions-mobile.png'),Buffer.from(result.data,'base64')));
    console.log('Guide browser QA passed: screenshots loaded, video placeholders, modal enlargement, 390px layout.');
  }
}finally{
  if(ws){try{await call('Browser.close');}catch{}ws.close();}
  browser.kill();closeSync(browserLog);for(const pending of requests.values())clearTimeout(pending.timer);
  app.performance.close();app.server.closeAllConnections();await new Promise(resolve=>app.server.close(resolve));
}
