import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentBar, validateTimings, interpolateTimings, parseTime, formatTime } from '../shared/model.ts';
import { parseRange, safePath } from '../server/files.ts';
import path from 'node:path';
const timings = [{bar:1,seconds:2,verified:true},{bar:2,seconds:4,verified:false},{bar:3,seconds:8,verified:true}];
test('measure selection uses actual media time at boundaries and through pauses', () => {
  assert.equal(currentBar(timings,0),1);assert.equal(currentBar(timings,3.999),1);assert.equal(currentBar(timings,4),2);assert.equal(currentBar(timings,5),2);assert.equal(currentBar(timings,9),3);
});
test('timing maps reject reordered bars, duplicate times, NaN and recording overflow', () => {
  validateTimings(timings,3,10);
  for(const invalid of [[...timings].reverse(),timings.map(t=>({...t,seconds:4})),timings.map(t=>({...t,seconds:NaN})),timings.map(t=>({...t,seconds:t.seconds+10}))]) assert.throws(()=>validateTimings(invalid,3,10));
});
test('interpolation preserves verified anchors and keeps intermediate bars estimated',()=>{
  const result=interpolateTimings(timings);assert.equal(result[1].seconds,5);assert.equal(result[1].verified,false);assert.equal(timings[1].seconds,4);
});
test('timestamp parsing accepts decimals and formatting rolls minutes correctly',()=>{
  assert.equal(parseTime('1:05.250'),65.25);assert.equal(parseTime('65.25'),65.25);assert.equal(formatTime(59.8),'1:00');assert.equal(formatTime(65.25,true),'1:05.250');
  for(const invalid of ['-1','1:99','NaN','1:2:3',''])assert.throws(()=>parseTime(invalid));
});
test('media byte ranges support seeking and suffix requests and reject malformed ranges',()=>{
  assert.deepEqual(parseRange('bytes=2-5',10),{start:2,end:5});assert.deepEqual(parseRange('bytes=-3',10),{start:7,end:9});assert.deepEqual(parseRange('bytes=8-',10),{start:8,end:9});
  for(const range of ['bytes=10-','bytes=5-2','bytes=0-1,3-4','bytes=-0','garbage'])assert.equal(parseRange(range,10),undefined);
});
test('asset resolution confines paths to their root',()=>{
  const root=path.resolve('seed/assets');assert.equal(safePath(root,'../package.json'),undefined);assert.equal(safePath(root,'..\\package.json'),undefined);assert.equal(safePath(root,'charts/score/01.jpg'),path.join(root,'charts','score','01.jpg'));
});
