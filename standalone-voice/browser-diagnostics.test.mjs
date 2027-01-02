import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {watchPage} from './browser-diagnostics.mjs';
test('runtime page failure bypasses a slow readiness timeout and retains exact diagnostic',async()=>{
 const page=new EventEmitter(),logs=[],guard=watchPage(page,'silk',logs);
 const stalled=guard.run(()=>new Promise(()=>{}));page.emit('pageerror',new ReferenceError('process is not defined'));
 await assert.rejects(stalled,/silk: ReferenceError: process is not defined/);
 assert.equal(logs.length,1);assert.match(logs[0].message,/process is not defined/);
 await assert.rejects(guard.run(()=>Promise.resolve('wrong success')),/process is not defined/);guard.close();assert.equal(page.listenerCount('pageerror'),0);
});
test('successful page operations continue; errors after readiness are still fatal',async()=>{
 const page=new EventEmitter(),logs=[],guard=watchPage(page,'mobile',logs);
 assert.equal(await guard.run(()=>Promise.resolve('ready')),'ready');guard.assertClean();
 page.emit('pageerror',new Error('late crash'));assert.throws(()=>guard.assertClean(),/late crash/);guard.close();
});
