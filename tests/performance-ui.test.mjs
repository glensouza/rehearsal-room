import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
const settle = () => new Promise(resolve => setTimeout(resolve, 80));

test('live stand: previous/current/next across systems, local parts, fixed controls, manual browse and reconnect', async () => {
  const root = path.resolve(import.meta.dirname, '..');
  const song = JSON.parse(await readFile(path.join(root,'tests','fixtures','legacy','seed','song.json'), 'utf8'));
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/?mode=performance&parts=piano,trumpet-1', pretendToBeVisual: true });
  const originals = {};
  for (const key of ['window', 'document', 'localStorage', 'location', 'navigator']) { originals[key] = Object.getOwnPropertyDescriptor(globalThis, key); Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] || dom.window }); }
  let stream; class FakeSource extends dom.window.EventTarget { constructor() { super(); stream = this; } close() { this.closed = true; } emit(name, data) { this.dispatchEvent(new dom.window.MessageEvent(name, { data: JSON.stringify(data) })); } }
  dom.window.EventSource = FakeSource;
  let chartWidth = 900; let reducedMotion = false;
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', {get(){return this.classList.contains('live-measure-window') ? chartWidth : 0;}});
  dom.window.HTMLElement.prototype.scrollTo = function(options) { this._scrollCalls ??= []; this._scrollCalls.push(options); this.scrollLeft = options.left; };
  dom.window.matchMedia = () => ({ matches: reducedMotion });
  let state = { songId: song.id, sessionId: 'test-session', bar: 14, active: true, revision: 1, connectedScreens: 3, updatedAt: new Date().toISOString() };
  const originalFetch = globalThis.fetch; const requests = []; let expire = false; let expired = 0;const songChanges=[];
  globalThis.fetch = async (_, init) => {
    const body = JSON.parse(init.body); requests.push(body);
    if (expire) return { ok: false, status: 401, json: async () => ({ error: 'Expired' }) };
    state = { ...state, revision: state.revision + 1, bar: body.command === 'next' ? Math.min(91, state.bar + 1) : body.command === 'previous' ? Math.max(1, state.bar - 1) : body.command === 'jump' ? body.bar : state.bar };
    return { ok: true, json: async () => state };
  };
  const file = path.join(root, 'client', 'src', `.ui-test-${randomUUID()}.mjs`); let reactRoot;
  try {
    const source = await readFile(path.join(root, 'client', 'src', 'PerformanceRoom.tsx'), 'utf8');
    await writeFile(file, ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText);
    const { PerformanceRoom } = await import(pathToFileURL(file).href);
    const props = { song, director: true, unlocked: true, unlock: React.createElement('p', null, 'Unlock here'), expired: () => expired++, blocked: false, onSongCue:id=>songChanges.push(id) };
    reactRoot = createRoot(document.getElementById('root')); reactRoot.render(React.createElement(PerformanceRoom, props)); for(let i=0;i<60&&!stream;i++) await settle(); assert.ok(stream, 'Live event stream initialized');
    stream.emit('cue', state); await settle();
    const piano = () => document.querySelector('[aria-label="Piano live chart"]');
    assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '14');
    assert.deepEqual([...piano().querySelectorAll('[aria-hidden=false] figcaption strong')].map(e => e.textContent), ['13', '14', '15']);
    assert.equal(piano().querySelector('[aria-current=true] figcaption strong').textContent, '14');
    const images = [...piano().querySelectorAll('[aria-hidden=false] image')].map(e => e.getAttribute('href')); assert.notEqual(images[1], images[2], 'Next measure crosses into the next system');
    const movingChart = piano().querySelector('.live-measure-window');
    const originalMeasure = piano().querySelector('[aria-label="Piano notation, measure 14"]');
    assert.equal(movingChart._scrollCalls.at(-1).behavior, 'auto', 'Initial joins land directly at the received cue');
    const initialLeft = movingChart.scrollLeft;
    state = { ...state, bar: 15, revision: 2 }; stream.emit('cue', state); await settle();
    assert.equal(movingChart._scrollCalls.at(-1).behavior, 'smooth');
    assert.ok(movingChart.scrollLeft > initialLeft, 'Scrolling right moves the notation left');
    assert.equal(piano().querySelector('[aria-label="Piano notation, measure 14"]'), originalMeasure, 'Notation nodes remain stable through the slide');
    state = { ...state, bar: 14, revision: 3 }; stream.emit('cue', state); await settle();
    assert.equal(movingChart._scrollCalls.at(-1).behavior, 'smooth');assert.equal(movingChart.scrollLeft, initialLeft, 'Previous measure slides back to the right');
    // Aspect fitting can leave spare horizontal room around a tall measure. The
    // full-system image must be clipped to the measure, not just the SVG viewport.
    const assertExactCrop = svg => {
      const bounds=svg.getAttribute('viewBox').split(/\s+/).map(Number);
      const clip=svg.querySelector('clipPath'),rect=clip?.querySelector('rect'),image=svg.querySelector('image');
      assert.ok(clip&&rect);assert.equal(clip.getAttribute('clipPathUnits'),'userSpaceOnUse');assert.equal(image.getAttribute('clip-path'),`url(#${clip.id})`);
      assert.deepEqual(['x','y','width','height'].map(name=>Number(rect.getAttribute(name))),bounds);
      assert.equal(svg.getAttribute('preserveAspectRatio'),'xMidYMid meet','Keep pitches and staff proportions undistorted');
      const [left,top,width,height]=bounds;
      for(const [viewportWidth,viewportHeight] of [[320,100],[320,240],[320,600],[90,240]]) {
        const scale=Math.min(viewportWidth/width,viewportHeight/height),offsetX=(viewportWidth-width*scale)/2,offsetY=(viewportHeight-height*scale)/2;
        const paintX=x=>(x-left)*scale+offsetX,paintY=y=>(y-top)*scale+offsetY;
        assert.ok(paintX(left)>=-1e-8&&paintX(left+width)<=viewportWidth+1e-8);assert.ok(paintY(top)>=-1e-8&&paintY(top+height)<=viewportHeight+1e-8);
        assert.ok(left-1<Number(rect.getAttribute('x'))&&left+width+1>Number(rect.getAttribute('x'))+Number(rect.getAttribute('width')),'Pixels from preceding/following measures fall outside the paint clip');
      }
    };
    for(const svg of document.querySelectorAll('.live-measure svg'))assertExactCrop(svg);
    const ids=[...document.querySelectorAll('.live-measure clipPath')].map(clip=>clip.id);assert.equal(new Set(ids).size,ids.length,'Every measure in both parts needs an independent clip ID');
    const pianoClip=piano().querySelector('[aria-current=true] clipPath');
    const footer = document.querySelector('[aria-label="Fixed live performance controls"]'); const next = footer.querySelector('.live-next'); assert.equal(footer.parentElement, document.body);
    next.click(); next.click(); next.click(); await settle(); await settle(); assert.equal(state.bar, 17); assert.equal(new Set(requests.map(r => r.requestId)).size, 3);
    assert.equal(document.querySelector('.live-next'), next, 'Cue button identity survives graphic changes');assert.ok(piano().contains(pianoClip),'Clip definitions survive adjacent cue changes');
    const select = document.querySelector('[aria-label="Stand instrument 2"]'); select.value = 'alto-saxophone-1'; select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); await settle();
    assert.deepEqual(JSON.parse(localStorage.getItem(`rehearsal.stand.parts.${song.id}`)), ['piano', 'alto-saxophone-1']);
    state = { ...state, bar: 50, revision: 10 }; stream.emit('cue', state); await settle(); assert.equal(document.querySelector('[aria-label="Stand instrument 2"]').value, 'alto-saxophone-1');
    const style = document.createElement('style'); style.textContent = await readFile(path.join(root, 'client', 'src', 'style.css'), 'utf8'); document.head.append(style);
    assert.equal(dom.window.getComputedStyle(footer).position, 'fixed'); assert.equal(movingChart._scrollCalls.at(-1).behavior, 'auto', 'Large jumps do not animate through intervening measures');
    chartWidth = 1200; dom.window.dispatchEvent(new dom.window.Event('resize')); await settle();
    assert.deepEqual([...piano().querySelectorAll('[aria-hidden=false] figcaption strong')].map(e => e.textContent), ['49', '50', '51', '52']);
    assert.equal(movingChart._scrollCalls.at(-1).behavior, 'auto', 'Resizing keeps the current slot aligned');
    reducedMotion = true; state = { ...state, bar: 51, revision: 11 }; stream.emit('cue', state); await settle();
    assert.equal(movingChart._scrollCalls.at(-1).behavior, 'auto', 'Reduced motion respects the device preference');
    reducedMotion = false; state = { ...state, bar: 50, revision: 12 }; stream.emit('cue', state); await settle();
    const clickText = text => [...document.querySelectorAll('button')].find(e => e.textContent === text).click();
    clickText('Stand view'); await settle(); assert.ok(document.querySelector('.performance-focus'));
    expire = true; next.click(); await settle(); assert.equal(expired, 1); assert.match(document.body.textContent, /check the current measure/i);
    reactRoot.render(React.createElement(PerformanceRoom, { ...props, director: false })); await settle();
    clickText('Browse previous'); await settle(); assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '49');
    state = { ...state, bar: 60, revision: 13 }; stream.emit('cue', state); await settle(); assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '49');
    clickText('Rejoin measure 60'); await settle(); assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '60');
    stream.onerror(); await settle(); assert.match(document.body.textContent, /Reconnecting/); assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '60');
    state = { ...state, bar: 70, revision: 14 }; stream.emit('cue', state); await settle(); assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '70');
    stream.emit('cue', { ...state, bar: 2, revision: 2 }); await settle(); assert.equal(document.querySelector('[data-testid=live-bar]').textContent, '70');
    stream.emit('cue', { ...state, songId: 'different' }); await settle(); assert.match(document.body.textContent, /different arrangement/); assert.deepEqual(songChanges,['different'],'Player stands request the director?s selected arrangement');
    const latestId=JSON.parse(await readFile(path.join(root,'seed','catalog.json'),'utf8')).defaultId;const corrected=JSON.parse(await readFile(path.join(root,'seed','library',latestId,'song.json'),'utf8'));
    dom.window.history.replaceState(null,'','/?mode=performance');localStorage.setItem('rehearsal.stand.preferred',JSON.stringify(['guitar','drums']));
    reactRoot.render(React.createElement(PerformanceRoom,{...props,key:corrected.id,song:corrected,director:false}));await settle();
    stream.emit('cue',{...state,songId:corrected.id,sessionId:'corrected-session',bar:6,revision:1});await settle();
    assert.equal(document.querySelector('[aria-label="Stand instrument 1"]').value,'alto-saxophone-1','Removed instruments are never auto-selected');
    const firstPart=document.querySelector('[aria-label="Stand instrument 1"]');firstPart.value='piano';firstPart.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();
    assert.equal(document.querySelector('[aria-label="Piano live chart"] [aria-current=true] .live-rest-count').textContent,'Rest 2 of 7 - m. 6');assertExactCrop(document.querySelector('[aria-label="Piano live chart"] [aria-current=true] svg'));

    // One part has a 4-bar printed rest, while the other plays individual measures.
    const firstMenu=document.querySelector('[aria-label="Stand instrument 1"]');firstMenu.value='trombone-1';firstMenu.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();
    clickText('Add second instrument');await settle();
    const secondMenu=document.querySelector('[aria-label="Stand instrument 2"]');secondMenu.value='trumpet-1';secondMenu.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await settle();
    let cueRevision=20;
    const cueBar=async bar=>{stream.emit('cue',{...state,songId:corrected.id,sessionId:'corrected-session',bar,revision:++cueRevision});await settle();};
    const tbn=()=>document.querySelector('[aria-label="Trombone 1 live chart"]');
    const tpt=()=>document.querySelector('[aria-label="Trumpet 1 live chart"]');
    const tbnView=tbn().querySelector('.live-measure-window'), tptView=tpt().querySelector('.live-measure-window');
    await cueBar(5);const restTile=tbn().querySelector('[aria-current=true]');const restScroll=tbnView.scrollLeft, restScrollCalls=tbnView._scrollCalls.length;
    assert.equal(restTile.dataset.start,'5');assert.equal(restTile.dataset.end,'8');
    assert.equal(tbn().querySelectorAll('[data-start="5"][data-end="8"]').length,1,'A condensed rest must not be duplicated into four sliding tiles');
    assert.equal(tbn().querySelector('[data-start="9"]').getAttribute('aria-hidden'),'false','Lookahead shows the entry after the rest');
    let trumpetScroll=tptView.scrollLeft;
    for(const bar of [6,7,8]) {
      await cueBar(bar);assert.equal(document.querySelector('[data-testid=live-bar]').textContent,String(bar));
      assert.equal(tbn().querySelector('[aria-current=true]'),restTile);assert.equal(tbnView.scrollLeft,restScroll);assert.equal(tbnView._scrollCalls.length,restScrollCalls,'No new scroll request within a rest group');
      assert.equal(restTile.querySelector('.live-rest-count').textContent,`Rest ${bar-4} of 4 - m. ${bar}`);
      assert.equal(tpt().querySelector('[aria-current=true]').dataset.start,String(bar));assert.ok(tptView.scrollLeft>trumpetScroll);trumpetScroll=tptView.scrollLeft;
    }
    await cueBar(9);assert.equal(tbn().querySelector('[aria-current=true]').dataset.start,'9');assert.ok(tbnView.scrollLeft>restScroll);
    assert.equal(tpt().querySelector('[aria-current=true]').dataset.start,'9');assert.equal(tpt().querySelector('[aria-current=true]').dataset.end,'12');
    await cueBar(8);assert.equal(tbn().querySelector('[aria-current=true]'),restTile);assert.equal(tbnView.scrollLeft,restScroll);
    const reverseCalls=tbnView._scrollCalls.length;await cueBar(7);assert.equal(tbnView._scrollCalls.length,reverseCalls);assert.match(restTile.textContent,/Rest 3 of 4/);
    await cueBar(12);assert.equal(tbn().querySelector('[aria-current=true]').dataset.start,'12');assert.equal(tpt().querySelector('[aria-current=true]').dataset.start,'9');
    stream.onerror();await settle();await cueBar(13);assert.equal(tbn().querySelector('[aria-current=true]').dataset.start,'13');assert.equal(tpt().querySelector('[aria-current=true]').dataset.start,'13');

    // A musician's own iPad starts with one part; a shared iPad explicitly adds another.
    localStorage.clear();dom.window.history.replaceState(null,'','/?mode=performance');
    reactRoot.render(React.createElement(PerformanceRoom,{...props,key:'personal-ipad',song:corrected,director:false}));await settle();
    await cueBar(7);assert.equal(document.querySelectorAll('.live-part').length,1);assert.equal(document.querySelector('[aria-label="Stand instrument 2"]'),null);for(const svg of document.querySelectorAll('.live-measure svg'))assertExactCrop(svg);
    const personalPart=document.querySelector('[aria-label="Stand instrument 1"]').value;const beforeChoices=requests.length;
    clickText('Add second instrument');await settle();assert.equal(document.querySelectorAll('.live-part').length,2);assert.notEqual(document.querySelector('[aria-label="Stand instrument 2"]').value,personalPart);assert.equal(document.querySelector('[data-testid=live-bar]').textContent,'7');
    const shared=JSON.parse(localStorage.getItem(`rehearsal.stand.parts.${corrected.id}`));assert.equal(shared.length,2);
    reactRoot.render(React.createElement(PerformanceRoom,{...props,key:'shared-reload',song:corrected,director:false}));await settle();assert.equal(document.querySelectorAll('.live-part').length,2);assert.deepEqual([...document.querySelectorAll('.stand-settings select')].map(s=>s.value),shared);
    await cueBar(7);clickText('Remove second instrument');await settle();assert.equal(document.querySelectorAll('.live-part').length,1);assert.equal(document.querySelector('[aria-label="Stand instrument 1"]').value,personalPart);assert.deepEqual(JSON.parse(localStorage.getItem(`rehearsal.stand.parts.${corrected.id}`)),[personalPart]);assert.equal(new URL(location.href).searchParams.get('parts'),personalPart);
    reactRoot.render(React.createElement(PerformanceRoom,{...props,key:'personal-reload',song:corrected,director:false}));await settle();assert.equal(document.querySelectorAll('.live-part').length,1);assert.equal(requests.length,beforeChoices,'Changing a stand layout never sends director commands');

    // Instructions hides the portal controls and blocks director keyboard cues.
    reactRoot.render(React.createElement(PerformanceRoom,{...props,key:'guide-hidden',song:corrected,hidden:true}));await settle();await cueBar(7);
    const requestsBeforeHelp=requests.length;assert.equal(document.querySelector('.live-controls').hidden,true);
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',code:'ArrowRight'}));await settle();assert.equal(requests.length,requestsBeforeHelp);
    reactRoot.render(React.createElement(PerformanceRoom,{...props,key:'guide-hidden',song:corrected,hidden:false}));await settle();assert.equal(document.querySelector('.live-controls').hidden,false);
  } finally {
    reactRoot?.unmount(); await settle(); dom.window.close(); globalThis.fetch = originalFetch;
    for (const [key, descriptor] of Object.entries(originals)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
    await rm(file, { force: true });
  }
});
