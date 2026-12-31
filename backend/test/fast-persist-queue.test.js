'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {persistFastGeneral}=require('../lib/platform/fast-persist');
function harness(overrides={}){
 const row={threads:1,allowed:1,turns:2,pending:0,recent:2,failures:1,window_at:Date.now(),lesson_title:null,sources:[],...overrides},calls=[];
 const q={postgres:true,one:async(sql,params)=>{calls.push({sql,params});return sql.startsWith('SELECT id FROM nova_users')?{id:'u'}:row},run:async(sql,params)=>{calls.push({sql,params});assert.equal((sql.match(/\?/g)||[]).length,params.length)}};
 return {q,calls};
}
const base={u:{id:'u',role:'student'},cid:'c',purpose:'auto',fail:(status,message)=>{throw Object.assign(Error(message),{status})},id:x=>x};
test('ordinary general questions enqueue atomically in three queries with no unnecessary source payload',async()=>{
 const {q,calls}=harness(),r=await persistFastGeneral({...base,q,data:{contextMode:'general',threadId:'t',fastAnswer:false,resilient:true},question:'چرا آسمان آبی است؟'});
 assert.equal(r.status,'queued');assert.equal(r.result,undefined);assert.equal(calls.length,3);assert.equal(calls[1].params.at(-2),false);assert.match(calls[2].sql,/WITH new_thread/);
 const inp=calls[2].params.find(x=>typeof x==='string'&&x.includes('"question"'));assert.equal(JSON.parse(inp).contextMode,'general');assert.ok(calls[2].params.filter(x=>x==='queued').length===2);
});
test('web intent and scope safeguards remain intact on batched queue',async()=>{
 const {q,calls}=harness(),r=await persistFastGeneral({...base,q,data:{contextMode:'general',createThread:true,fastAnswer:true},question:'اسمز چیست؟',publicTopic:'اسمز'});
 assert.equal(r.status,'queued');assert.ok(r.threadId);assert.equal(calls[1].params.at(-2),false);
 const h=harness({allowed:0});await assert.rejects(persistFastGeneral({...base,q:h.q,data:{contextMode:'general',threadId:'other'},question:'پرسش'}),e=>e.status===404);assert.equal(h.calls.length,2);
 const p=harness({pending:3});await assert.rejects(persistFastGeneral({...base,q:p.q,data:{contextMode:'general',createThread:true},question:'پرسش'}),e=>e.status===429);assert.equal(p.calls.length,2);
 const d=harness();assert.equal(await persistFastGeneral({...base,q:d.q,data:{contextMode:'general',createThread:true,documentIds:['owned']},question:'پرسش'}),null);assert.equal(d.calls.length,0);
});
