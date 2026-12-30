'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const src=process.env.NOVA_TEST_SOURCE||require('node:path').resolve(__dirname,'..');
const {provider}=require(src+'/backend/lib/platform/rag-engine.js'),v=require(src+'/backend/lib/platform/voice-worker.js'),{preflight}=require('./voice-stage-preflight.cjs');
const M='nvidia/nemotron-3.5-super-vl:free';
const base={AI_PROVIDER:'openrouter',OPENROUTER_CHAT_MODEL:M,OPENROUTER_CONTENT_MODEL:M,OPENROUTER_TUTOR_MODEL:M,OPENROUTER_FALLBACK_MODEL:M,OPENROUTER_FREE_ONLY:'true',OPENROUTER_FREE_FALLBACK:'off',AI_WEB_ENABLED:'false',OPENROUTER_API_KEY:'synthetic-fixture-key',DATABASE_URL:'fixture'};
const voice={NOVA_VOICE_ENABLED:'true',NOVA_VOICE_PROVIDER:'modal-stage',NOVA_VOICE_ORIGIN:'https://stage-example.modal.run',NOVA_VOICE_SHARED_SECRET:'x'.repeat(48),NOVA_MODAL_PROXY_KEY:'m'.repeat(12),NOVA_MODAL_PROXY_SECRET:'s'.repeat(38)};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
test('explicit same model for all routes and validation; no real calls',async()=>{
 const original=global.fetch,req=[];
 try{
 global.fetch=async(url,opt)=>{req.push({url,opt,p:JSON.parse(opt.body)});return reply({model:M,choices:[{message:{content:'{"answer":"fixture-only"}'}}]});};
 for(const multi of [false,true]){
 const env=multi?{...base,OPENROUTER_CHAT_API_KEY:'fixture-chat',OPENROUTER_CONTENT_API_KEY:'fixture-content'}:base;
 const p=provider(env);
 await p.forTask?.('tutor',{})?.json('Act as a student tutor',{question:'یاخته چیست؟',history:[{answer:'prior only'}]}) ?? await p.json('Act as a student tutor',{question:'یاخته چیست؟'});
 await p.json('Answer in English',{question:'Define cell'});
 await (p.forTask?.('block',{intent:'proposal'})||p).json('Act as a teacher author',{question:'تمرین طراحی کن',evidence:[{id:'one',text:'fictional evidence'}]});
 await (p.forTask?.('tutor',{documentIds:['fixture']})||p).json('Independently check relevance',{question:'What is correct?'});
 if(p.repairJson)await p.repairJson('Refine',{question:'بازنویسی کن'},false);
 assert.equal((await p.embed(['یاخته']))[0].length,1024);
 await assert.rejects(p.search('search'),/WEB_NOT_CONFIGURED/);
 }
 assert.equal(req.length,9);for(const r of req){assert.equal(r.url,'https://openrouter.ai/api/v1/chat/completions');assert.equal(r.opt.redirect,'error');assert.equal(r.p.model,M);assert.equal(r.p.provider.allow_fallbacks,false);assert.equal(r.p.reasoning.enabled,false);assert.equal(r.p.response_format.type,'json_object');assert.equal(Object.hasOwn(r.p,'plugins'),false);}
 }finally{global.fetch=original}
});
test('strict route errors never retry to other model',async()=>{
const original=global.fetch;try{for(const status of [401,402,403,429,503]){
let calls=0;global.fetch=async(_u,o)=>{calls++;assert.equal(JSON.parse(o.body).model,M);return reply({error:{message:'unavailable'}},status);};await assert.rejects(provider({...base,OPENROUTER_CHAT_API_KEY:'fixture-chat'}).json('Answer',{question:'یاخته چیست؟'}));assert.equal(calls,1);
}}finally{global.fetch=original}
});
test('reject paid model in multi-route setup',()=>assert.throws(()=>provider({...base,OPENROUTER_CHAT_API_KEY:'fixture',OPENROUTER_TUTOR_MODEL:'nvidia/paid'}),/FREE_MODEL_REQUIRED/));
test('stage credential completeness, disabled, wrong model and no secret leakage',()=>{
assert.equal(preflight({...base,...voice}).ok,true);assert.equal(preflight({...base,...voice,NOVA_VOICE_ENABLED:'false'}).ok,false);
const r=preflight({...base,...voice,OPENROUTER_TUTOR_MODEL:'wrong',NOVA_MODAL_PROXY_SECRET:'short'});assert.equal(r.ok,false);assert.equal(JSON.stringify(r).includes('short'),false);
});
function wav(){const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);return b;}
test('Modal/portable worker HTTP bridge fixture with credential separation and no redirects',async()=>{
for(const provider of ['modal-stage','portable']){
const c=v.config({...voice,NOVA_VOICE_PROVIDER:provider});let calls=0;await v.synthesize(c,'سلام',{fetcher:async(url,opt)=>{calls++;assert.equal(url,voice.NOVA_VOICE_ORIGIN+'/synthesize');assert.equal(opt.redirect,'error');assert.equal(opt.headers.authorization,'Bearer '+voice.NOVA_VOICE_SHARED_SECRET);assert.deepEqual(JSON.parse(opt.body),{text:'سلام'});
assert.equal(opt.headers['Modal-Key'],provider==='modal-stage'?voice.NOVA_MODAL_PROXY_KEY:undefined);assert.equal(opt.headers['Modal-Secret'],provider==='modal-stage'?voice.NOVA_MODAL_PROXY_SECRET:undefined);return new Response(wav(),{headers:{'content-type':'audio/wav'}});}});assert.equal(calls,1);assert.equal(c.timeout,provider==='modal-stage'?70000:12000);}
assert.throws(()=>v.config({...voice,NOVA_VOICE_ORIGIN:'https://not-modal.example'}));assert.throws(()=>v.config({...voice,NOVA_MODAL_PROXY_SECRET:''}));
});
test('voice-specific NVIDIA prompt stays educational and only applies to flagged turns',async()=>{const original=global.fetch,req=[];try{global.fetch=async(url,opt)=>{req.push(JSON.parse(opt.body));return reply({model:M,choices:[{message:{content:'{"answer":"fixture-only"}'}}]});};const p=provider(base);const task=p.forTask?.('tutor',{})||p;await task.json('Act as a student tutor',{question:'چرا اکسیژن وارد خون می‌شود؟',voiceMode:true});await task.json('Act as a student tutor',{question:'چرا اکسیژن وارد خون می‌شود؟'});assert.match(req[0].messages[0].content,/opt-in voice conversation/);assert.doesNotMatch(req[1].messages[0].content,/opt-in voice conversation/);assert.equal(req[0].model,M);assert.ok(req[0].max_tokens<=req[1].max_tokens);assert.match(req[0].messages[0].content,/citation, verification, privacy and assessment constraints/);}finally{global.fetch=original}});
