import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReadQueue,createReadScope} from '../src/live/read-queue.ts';
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('queued cancellation rejects immediately and never starts the stale network request',async()=>{
 const run=createReadQueue(1),hold=defer(),started=[];
 const first=run(async()=>{started.push('first');return hold.promise});
 const stale=new AbortController();
 const old=run(async()=>{started.push('old');return 'old'},stale.signal);
 const next=run(async()=>{started.push('next');return 'next'});
 await Promise.resolve();stale.abort();
 await assert.rejects(old,{name:'AbortError'});
 assert.deepEqual(started,['first']);
 hold.resolve('done');assert.equal(await first,'done');assert.equal(await next,'next');
 assert.deepEqual(started,['first','next']);
});
test('already aborted and cancelled queued reads cannot leak or consume read capacity',async()=>{
 const run=createReadQueue(1);const stopped=new AbortController();stopped.abort();
 await assert.rejects(run(async()=>assert.fail('cancelled request started'),stopped.signal),{name:'AbortError'});
 const hold=defer(),first=run(()=>hold.promise),old=new AbortController(),second=run(async()=>assert.fail('cancelled waiter started'),old.signal),third=run(async()=>42);
 old.abort();await assert.rejects(second,{name:'AbortError'});hold.resolve('ok');await first;
 assert.equal(await third,42);assert.equal(await run(async()=>43),43);
});
test('active poll receives abort; cleanup releases slot for the new conversation',async()=>{
 const run=createReadQueue(1),old=createReadScope(),current=createReadScope(),started=defer();
 let networkAborted=false;
 const pending=old.read(signal=>run(()=>new Promise((resolve,reject)=>{
  started.resolve();signal.addEventListener('abort',()=>{networkAborted=true;reject(new DOMException('aborted','AbortError'))},{once:true});
 }),signal));
 await started.promise;const currentRead=current.read(signal=>run(async()=> 'new thread',signal));
 old.close();await assert.rejects(pending,{name:'AbortError'});
 assert.equal(networkAborted,true);assert.equal(await currentRead,'new thread');
});
test('even a transport that ignores abort cannot display a completed response from the previous effect',async()=>{
 const old=createReadScope(),current=createReadScope(),hold=defer(),display=[];
 const pending=old.read(()=>hold.promise).then(value=>display.push(value));
 old.close();await current.read(async()=> 'new answer').then(value=>display.push(value));
 hold.resolve('stale answer');await assert.rejects(pending,{name:'AbortError'});
 assert.deepEqual(display,['new answer']);
 await assert.rejects(old.read(async()=>assert.fail('closed scope read entered')),{name:'AbortError'});
});
test('read queue maintains the current 3-slot bound and FIFO order for active requests',async()=>{
 const run=createReadQueue(3),holds=Array.from({length:6},defer),order=[];let peak=0,active=0;
 const jobs=holds.map((hold,i)=>run(async()=>{order.push(i);active++;peak=Math.max(peak,active);await hold.promise;active--;return i}));
 await Promise.resolve();assert.deepEqual(order,[0,1,2]);
 for(let i=0;i<6;i++){holds[i].resolve();await jobs[i];await Promise.resolve()}
 assert.deepEqual(order,[0,1,2,3,4,5]);assert.equal(peak,3);
});
