import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atomicRename } from '../server/atomic.ts';

test('atomic writes retry temporary locks and preserve non-transient or persistent errors',async()=>{
  let calls=0;
  await atomicRename('source.tmp','song.json',async(source,destination)=>{assert.equal(source,'source.tmp');assert.equal(destination,'song.json');if(++calls<3)throw Object.assign(new Error('file temporarily busy'),{code:'EPERM'});});
  assert.equal(calls,3);
  calls=0;await assert.rejects(()=>atomicRename('a','b',async()=>{calls++;throw Object.assign(new Error('invalid path'),{code:'EINVAL'});}),/invalid path/);assert.equal(calls,1);
  calls=0;await assert.rejects(()=>atomicRename('a','b',async()=>{calls++;throw Object.assign(new Error('persistent permission failure'),{code:'EACCES'});}),/persistent permission failure/);assert.equal(calls,6);
});
