'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {provider}=require('../lib/platform/rag-engine');
const E={AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'free-legacy-test',OPENROUTER_CHAT_API_KEY:'free-chat-test',OPENROUTER_CONTENT_API_KEY:'free-content-test',OPENROUTER_FREE_ONLY:'false',OPENROUTER_PAID_API_KEY:'paid-test-only',OPENROUTER_CHAT_MODEL:'example/paid-fast',OPENROUTER_CONTENT_MODEL:'example/paid-content',OPENROUTER_TUTOR_MODEL:'example/paid-tutor',OPENROUTER_PAID_KEY_LIMIT_USD:'2',OPENROUTER_PAID_MAX_PROMPT_PER_MILLION:'1',OPENROUTER_PAID_MAX_COMPLETION_PER_MILLION:'3'};
const key=(data={})=>Response.json({data:{limit:2,limit_remaining:1.75,limit_reset:null,...data}});
const answer=(model)=>Response.json({model,choices:[{message:{content:JSON.stringify({answer:'پاسخ آزمایشی',citations:[]})}}]});
test('paid policy requires explicit opt-in, dedicated key, exact model and all price bounds',()=>{
 assert.throws(()=>provider({...E,OPENROUTER_FREE_ONLY:'true'}),/FREE_MODEL_REQUIRED/);
 assert.throws(()=>provider({...E,OPENROUTER_PAID_API_KEY:''}),/PAID_AI_SEPARATE_KEY_REQUIRED/);
 assert.throws(()=>provider({...E,OPENROUTER_PAID_API_KEY:E.OPENROUTER_CHAT_API_KEY}),/PAID_AI_SEPARATE_KEY_REQUIRED/);
 for(const value of ['', 'NaN','Infinity','0','-1'])assert.throws(()=>provider({...E,OPENROUTER_PAID_MAX_COMPLETION_PER_MILLION:value}),/PAID_AI_LIMITS_REQUIRED/);
 assert.throws(()=>provider({...E,OPENROUTER_CHAT_MODEL:'openrouter/auto'}),/PAID_AI_EXACT_MODEL_REQUIRED/);
});
test('all paid routes preserve context and cap pricing with one key verification; no paid plugins by default',async()=>{
 const old=global.fetch,req=[];let checks=0;try{
 global.fetch=async(url,opts)=>{assert.equal(opts.headers.authorization,'Bearer paid-test-only');if(url.endsWith('/key')){checks++;return key()}const p=JSON.parse(opts.body);req.push(p);return answer(p.model)};
 const c=provider(E);
 for(const [kind,q] of [['tutor','اسمز چیست؟'],['tutor','Explain osmosis'],['conversation','روش تدریس اسمز چیست؟'],['author','طرح درس بنویس']])await c.forTask(kind,{},'test').json(kind==='author'?'Act as a teacher author':'Answer',{question:q,history:[{answer:'prior'}],evidence:{sources:[{id:'course:synthetic',text:'Approved evidence'}]}});
 assert.deepEqual(req.map(p=>p.model),['example/paid-tutor','example/paid-fast','example/paid-content','example/paid-content']);assert.equal(checks,1);
 for(const r of req){assert.deepEqual(r.provider,{allow_fallbacks:false,max_price:{prompt:1,completion:3,request:0}});assert.equal(r.plugins,undefined);assert.equal(JSON.parse(r.messages[1].content).history[0].answer,'prior');assert.ok(r.max_tokens<=4000)}
 await assert.rejects(provider({...E,AI_WEB_MODE:'openrouter'}).search('biology'),/WEB_NOT_CONFIGURED/);
 await assert.rejects(provider({...E,OPENROUTER_EMBEDDING_MODEL:'example/paid-embedding'}).embed(['test']),/PAID_EMBEDDINGS_DISABLED/);
 assert.equal((await c.embed(['زیست']))[0].length,1024);
 }finally{global.fetch=old}
});
test('uncapped, oversized, recurring, missing or exhausted paid key never sends a billable request',async()=>{
 const old=global.fetch;try{
 for(const data of [{limit:null},{limit:3},{limit_reset:'daily'},{limit_remaining:0},{limit_remaining:null}]){
 let billed=0,free=0;global.fetch=async(url,opts)=>{if(url.endsWith('/key'))return key(data);const p=JSON.parse(opts.body);if(opts.headers.authorization==='Bearer paid-test-only'){billed++;throw Error('must not bill')}free++;assert.deepEqual(p.provider.max_price,{prompt:0,completion:0});return answer(p.model)};
 const r=await provider(E).json('Answer',{question:'Hello'});assert.equal(billed,0);assert.equal(free,1);assert.equal(r.__routing.fallbackReason,'AI_CREDITS_REQUIRED');
 }
 }finally{global.fetch=old}
});
test('paid key budget-exhausted 403 uses zero-price fallback; normal authorization errors remain strict',async()=>{
 const old=global.fetch;try{
 let paid=0,free=0;global.fetch=async(url,opts)=>{if(url.endsWith('/key'))return key();const p=JSON.parse(opts.body);if(opts.headers.authorization==='Bearer paid-test-only'){paid++;return Response.json({error:{metadata:{limit_source:'openrouter_key_limit'}}},{status:403})}free++;assert.deepEqual(p.provider.max_price,{prompt:0,completion:0});return answer(p.model)};
 const c=provider(E);for(const q of ['Hello','Second question'])assert.equal((await c.json('Answer',{question:q})).__routing.fallbackReason,'AI_CREDITS_REQUIRED');assert.equal(paid,1);assert.equal(free,2);
 global.fetch=async(url)=>url.endsWith('/key')?key():Response.json({error:{message:'Access denied'}},{status:403});await assert.rejects(provider(E).json('Answer',{question:'Hello'}),/AI_ACCESS_BLOCKED/);
 }finally{global.fetch=old}
});
test('paid alternate does not silently activate on a free primary failure',async()=>{
 const old=global.fetch;try{let paid=0;global.fetch=async(url,opts)=>{assert.ok(!url.endsWith('/key'));const p=JSON.parse(opts.body);if(opts.headers.authorization==='Bearer paid-test-only')paid++;return p.model==='nvidia/nemotron-3.5-lightning:free'?Response.json({},{status:502}):answer(p.model)};
 const c=provider({...E,OPENROUTER_CHAT_MODEL:'nvidia/nemotron-3.5-lightning:free',OPENROUTER_CONTENT_MODEL:'nvidia/nemotron-3.5-super-vl:free',OPENROUTER_TUTOR_MODEL:'nvidia/nemotron-3-ultra-550b-a55b:free',OPENROUTER_ALTERNATE_MODEL:'example/paid-alternate'});
 assert.equal((await c.forTask('tutor',{resilient:true}).json('Answer',{question:'Hello'})).__routing.usedFreeFallback,true);assert.equal(paid,0);
 }finally{global.fetch=old}
});
test('paid text adapter completes actual student and teacher persisted worker flows, then falls back safely on low credit',async()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto'),{processAi}=require('../lib/platform/rag-engine');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nova-paid-test-')),oldDb=process.env.NOVA_LOCAL_DB,original=global.fetch;
 process.env.NOVA_LOCAL_DB=path.join(dir,'test.sqlite');let store;
 try{
 await require('../scripts/demo-seed').seed();store=await require('../lib/platform/store').openStore();
 const users=await store.tx(q=>q.all('SELECT * FROM nova_users')),lesson=(await store.tx(q=>q.all('SELECT * FROM nova_lessons')))[0];
 let probes=0,paid=0,free=0,low=false;
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/key')){probes++;return key(low?{limit_remaining:0}:{})}
  const p=JSON.parse(opts.body),input=JSON.parse(p.messages[1].content);
  if(opts.headers.authorization==='Bearer paid-test-only'){paid++;assert.deepEqual(p.provider.max_price,{prompt:1,completion:3,request:0})}
  else {free++;assert.deepEqual(p.provider.max_price,{prompt:0,completion:0})}
  assert.ok(!opts.body.includes('gradingTests'));const result=input.draft?{accepted:true,feedback:'Supported'}:{answer:'A variable stores a value.',citations:[input.evidence.sources[0].id],needsTeacher:false};
  return Response.json({model:p.model,choices:[{message:{content:JSON.stringify(result)}}]});
 };
 for(const mode of ['paid','low-credit']){
  low=mode==='low-credit';const client=provider(E);
  for(const role of ['student','teacher']){
   const uid=users.find(u=>u.role===role).id,id=randomUUID();
   await store.tx(q=>q.run('INSERT INTO nova_ai_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)',[id,uid,lesson.course_id,lesson.id,role==='student'?'tutor':'author',JSON.stringify({lessonId:lesson.id,question:'Explain variables'}),'queued','{}',null,null,new Date().toISOString()]));
   await processAi(store,{client});const job=await store.tx(q=>q.one('SELECT * FROM nova_ai_jobs WHERE id=?',[id]));assert.equal(job.status,'completed');assert.equal(JSON.parse(job.result_json).answer,'A variable stores a value.');
  }
 }
 assert.equal(paid,4);assert.equal(free,4);assert.equal(probes,2);
 }finally{global.fetch=original;if(store)await store.close();if(oldDb===undefined)delete process.env.NOVA_LOCAL_DB;else process.env.NOVA_LOCAL_DB=oldDb;fs.rmSync(dir,{recursive:true,force:true})}
});
