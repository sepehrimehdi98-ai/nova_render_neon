'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {workerOptions,wakeSignal,runAiWorker}=require('../lib/platform/ai-runner');const {responseBudget}=require('../lib/platform/rag-engine');
test('AI workers wake immediately from idle and do not lose a wake before waiting',{timeout:2000},async()=>{const wake=wakeSignal(),observed=wake.generation;wake.wake();await wake.wait(10000,observed);const waiting=wake.wait(10000,wake.generation);wake.wake();await waiting;const c=new AbortController(),stopping=wake.wait(10000,wake.generation,c.signal);c.abort();await stopping;});
test('AI processing is bounded and lets two requests progress together',async()=>{const c=new AbortController();let active=0,peak=0,completed=0,started=0;await runAiWorker({store:{},client:{},signal:c.signal,concurrency:2,idleMs:5000,processJob:async()=>{if(started>=4)return false;started++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,10));active--;completed++;if(completed===4)c.abort();return true}});assert.equal(peak,2);assert.equal(completed,4);assert.equal(started,4);assert.deepEqual(workerOptions({}),{concurrency:2,idleMs:5000});assert.throws(()=>workerOptions({AI_CONCURRENCY:'50'}));assert.throws(()=>workerOptions({AI_IDLE_POLL_MS:'60000'}));});
test('AI response budgets keep review short and preserve full authoring capacity',()=>{assert.equal(responseBudget('Independently check factual support',{}),500);assert.equal(responseBudget('Refine Python lesson blocks',{}),4000);assert.equal(responseBudget('Act as a teacher author',{}),4000);assert.ok(responseBudget('Answer the teacher',{question:'Give a detailed explanation'})>responseBudget('Answer the teacher',{question:'Explain briefly'}));});
test('job claim rechecks an active user after acquiring the PostgreSQL claim lock',async()=>{const {processAi}=require('../lib/platform/rag-engine');let claimed=false;const q={postgres:true,run:async sql=>{if(sql.startsWith('UPDATE nova_ai_jobs'))claimed=true},one:async sql=>{if(sql.startsWith('SELECT j.*'))return {id:'second',user_id:'same-user'};if(sql.includes('pg_try_advisory_xact_lock'))return {locked:true};if(sql.startsWith('SELECT id FROM nova_ai_jobs'))return {id:'first-already-running'};return null}};const store={postgres:true,tx:async work=>work(q)};assert.equal(await processAi(store,{client:{json:()=>{throw Error('must not call provider')}}}),false);assert.equal(claimed,false);});

test('response guidance honors mixed-language requests and brevity without reducing authoring or review safeguards',async()=>{
 const {responseStyle}=require('../lib/platform/response-style'),{responseLanguage}=require('../lib/platform/chat-input');
 assert.equal(responseLanguage('متغیر چیست؟ Answer in English'),'English');assert.equal(responseLanguage('Explain variables. به فارسی پاسخ بده'),'Persian');assert.equal(responseStyle('Explain briefly').detail,'brief');assert.equal(responseStyle('Explain in depth').detail,'detailed');assert.equal(responseStyle('سلام!').greeting,true);
 assert.ok(responseBudget('Answer',{question:'سلام!'})<responseBudget('Answer',{question:'Explain variables briefly'}));assert.equal(responseBudget('Answer',{intent:'proposal',question:'Brief introduction',blockTypes:['code']}),4000);assert.equal(responseBudget('Independently verify',{question:'brief'}),500);
 const original=global.fetch;let payload;try{global.fetch=async(_url,options)=>{payload=JSON.parse(options.body);return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({answer:'A variable refers to a value.',citations:[],basis:'general'})}}]}))};const client=require('../lib/platform/rag-engine').provider({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'test-only',OPENROUTER_CHAT_MODEL:'nvidia/nemotron-3-ultra-550b-a55b:free'});await client.json('Answer the teacher',{question:'متغیر چیست؟ Answer in English, briefly'});assert.equal(payload.max_tokens,1000);assert.equal(JSON.parse(payload.messages[1].content).responseStyle.language,'English');assert.match(payload.messages[0].content,/latest request/)}finally{global.fetch=original}
});

test('only stable public reference hosts share bounded short-lived requests; errors and private/query links are not cached',async()=>{
 const {referenceCache}=require('../lib/platform/chat-reference');let calls=0,now=0;const cached=referenceCache(async()=>{calls++;return 'Public educational documentation'},()=>now),url='https://docs.python.org/3/tutorial/introduction.html';await Promise.all([cached(url),cached(url)]);assert.equal(calls,1);now=120001;await cached(url);assert.equal(calls,2);await cached('https://school.org/notes');await cached('https://school.org/notes');await cached(url+'?token=abc');await cached(url+'?token=abc');assert.equal(calls,6);let failures=0;const retry=referenceCache(async()=>{failures++;throw Error('unavailable')});await assert.rejects(retry(url));await assert.rejects(retry(url));assert.equal(failures,2);await assert.rejects(cached('https://127.0.0.1/private'));
});

test('vague file questions cover the beginning, middle and end while specific questions retain ranked retrieval',()=>{
 const {documentEvidence}=require('../lib/platform/builder-ai'),document={id:'doc-test',name:'guide.txt',pages_json:JSON.stringify(Array.from({length:9},(_,i)=>({page:i+1,text:i===7?'The mascot is Amber Otter.':'Generic educational material.'})))};
 const broad=documentEvidence([document],'Summarize this file');assert.deepEqual(broad.map(p=>p.page),[1,5,9]);assert.ok(broad.every(p=>p.totalPages===9&&p.coverage==='selected excerpts'));assert.equal(documentEvidence([document],'What is the mascot?')[0].page,8);
});

test('tutor JSON budgets leave room for Persian, code contracts and bounded repair',()=>{
 const instruction='Act as a student tutor: give hints and explanations';
 assert.ok(responseBudget(instruction,{question:'متغیر چیست؟ کوتاه بگو.'})>=1800);
 assert.ok(responseBudget(instruction,{question:'Show a code example'})>=2400);
 assert.equal(responseBudget(instruction,{question:'brief',critique:{accepted:false}}),3000);
 assert.equal(responseBudget('Independently check',{question:'کد'}),500);
});

test('compact tutor eligibility is conservative and preserves the strict review path',()=>{
 const {eligible,draftInstruction,reviewInstruction}=require('../lib/platform/compact-tutor');
 const input={resilient:true,contextMode:'general',purpose:'auto',question:'چرا آسمان آبی است؟'};
 assert.ok(eligible('tutor',input,{}));
 for(const patch of [{resilient:false},{contextMode:'lesson'},{lessonId:'lesson'},{documentIds:['file']},{publicTopic:'physics'},{webSearch:true},{question:'https://example.com explain'},{question:'اسمز را با جزئیات کامل توضیح بده'},{question:'نمره من چقدر است؟'},{question:'کد نمونه پایتون بنویس'},{question:'پاسخ امتحان را بگو'},{purpose:'practice'}])assert.equal(eligible('tutor',{...input,...patch},{}),false,JSON.stringify(patch));
 assert.equal(eligible('author',input,{}),false);assert.equal(eligible('tutor',input,{documents:[{}]}),false);
 assert.match(draftInstruction,/impermeant solute/);assert.match(draftInstruction,/never assessment solutions/);assert.match(reviewInstruction,/factual accuracy/);assert.match(reviewInstruction,/boundary conditions/);
 assert.equal(responseBudget(draftInstruction,{compactTutor:true,question:input.question}),720);assert.equal(responseBudget(reviewInstruction,{compactReview:true}),240);assert.equal(responseBudget(reviewInstruction,{compactReview:true,repairRequested:true}),500);
});

test('same Persian general question on the HTTP job path reduces prompt load while retaining independent approval and exact timing',async()=>{
 const {openStore}=require('../lib/platform/store'),{start}=require('../product-server'),{processAi,provider}=require('../lib/platform/rag-engine');
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 const original=global.fetch;let scenario='baseline',calls=[],delayTotal=0;
 const question='چرا آسمان آبی است؟',answer='مولکول‌های هوا نور آبی را نسبت به نور قرمز بیشتر پراکنده می‌کنند. به همین دلیل از بیشتر جهت‌های آسمان، نور آبی به چشم ما می‌رسد.';
 async function call(role,path,body,status=200){const r=await original(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d;}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
  const users=(await call('admin','/users')).users,student=users.find(u=>u.role==='student'),teacher=users.find(u=>u.role==='teacher'),cid=(await call('admin','/courses',{title:'General physics benchmark'},201)).id;
  await store.tx(async q=>{await q.run("UPDATE nova_courses SET status='published' WHERE id=?",[cid]);await q.run('INSERT INTO nova_enrollments VALUES(?,?,?)',[cid,student.id,'active']);await q.run('INSERT INTO nova_teachers VALUES(?,?)',[cid,teacher.id]);});
  global.fetch=async(url,options)=>{
   if(!String(url).startsWith('https://openrouter.ai/'))return original(url,options);
   const payload=JSON.parse(options.body),system=payload.messages[0].content,input=JSON.parse(payload.messages[1].content),review=system.startsWith('You are a strict response-validation service');
   assert.equal(payload.provider.max_price.completion,0);
   const chars=payload.messages.reduce((n,m)=>n+m.content.length,0);
   calls.push({scenario,review,chars,maxTokens:payload.max_tokens,compactTutor:input.compactTutor,compactReview:input.compactReview});
   // This is an explicit simulated prefill+transport delay, not a real provider speed test.
   const delay=30+Math.round(chars/60);delayTotal+=delay;await new Promise(r=>setTimeout(r,delay));
   if(review){assert.equal(input.draft.answer,answer);return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({accepted:true,feedback:''})}}]}));}
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({answer,basis:'general',citations:[],needsTeacher:false,examples:[]})}}]}));
  };
  const ai=provider({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'synthetic-local-test',OPENROUTER_CHAT_MODEL:'nvidia/nemotron-3-ultra-550b-a55b:free'}),endpoint='/courses/'+cid+'/ai/jobs',measurements=[];
  for(const resilient of [false,true]){
   scenario=resilient?'compact':'baseline';delayTotal=0;
   const thread=(await call('student','/courses/'+cid+'/student-chats',{},201)).id,jid=(await call('student',endpoint,{question,contextMode:'general',threadId:thread,resilient,fastAnswer:false},202)).id;
   const before=performance.now();assert.equal(await processAi(store,{client:ai}),true);const elapsed=performance.now()-before;
   const completed=(await call('student',endpoint+'?jobId='+jid)).jobs[0],result=JSON.parse(completed.result_json);
   assert.equal(completed.status,'completed');assert.equal(result.answer,answer);assert.equal(result.verification,'model-reviewed; no fenced Python examples');assert.equal(result.timing.providerDraftCalls,1);assert.equal(result.timing.providerReviewCalls,1);assert.equal(result.timing.webSearchCalls,0);assert.ok(result.timing.providerDraftMs>0);assert.ok(result.timing.providerReviewMs>0);
   measurements.push({scenario,simulatedDelayMs:delayTotal,workerWallMs:Math.round(elapsed),promptChars:calls.filter(c=>c.scenario===scenario).reduce((n,c)=>n+c.chars,0)});
  }
  assert.equal(calls.length,4);assert.deepEqual(calls.map(c=>c.review),[false,true,false,true]);assert.equal(calls[2].compactTutor,true);assert.equal(calls[3].compactReview,true);assert.equal(calls[2].maxTokens,720);assert.equal(calls[3].maxTokens,240);
  assert.ok(measurements[1].promptChars<measurements[0].promptChars*0.65);assert.ok(measurements[1].simulatedDelayMs<measurements[0].simulatedDelayMs);
  console.log('SIMULATED (no real model/network):',JSON.stringify(measurements));
 }finally{global.fetch=original;await app.close();}
});

test('accepted identical review is reused only in the same scope and exact context; negative review is never cached',async()=>{
 const {provider}=require('../lib/platform/rag-engine'),{reviewReply}=require('../lib/platform/review-reply');const original=global.fetch;let calls=0;
 try{global.fetch=async(url,options)=>{calls++;const input=JSON.parse(JSON.parse(options.body).messages[1].content),accepted=!input.draft.answer.includes('incorrect');return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({accepted,feedback:accepted?'':'unsupported'})}}]}));};
 const root=provider({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'synthetic-local-test'}),a=root.forTask('tutor',{},'student-a:course-a'),b=root.forTask('tutor',{},'student-b:course-a'),instruction='Independently verify';const input={question:'Explain water',evidence:{sources:[{id:'one',text:'Approved evidence'}]},draft:{answer:'Supported answer'}};
 assert.equal((await reviewReply(a,instruction,input)).accepted,true);assert.equal((await reviewReply(a,instruction,input)).accepted,true);assert.equal(calls,1);
 await reviewReply(b,instruction,input);await reviewReply(a,instruction,{...input,evidence:{sources:[{id:'one',text:'Changed evidence'}]}});assert.equal(calls,3);
 const bad={...input,draft:{answer:'incorrect'}};assert.equal((await reviewReply(a,instruction,bad)).accepted,false);assert.equal((await reviewReply(a,instruction,bad)).accepted,false);assert.equal(calls,5);
 }finally{global.fetch=original;}
});

test('Gemma and Super VL get structured JSON mode; other free models retain JSON prompt validation but do not get unsupported response_format',async()=>{
 const {provider}=require('../lib/platform/rag-engine');const original=global.fetch,seen=[];
 try{global.fetch=async(url,options)=>{const p=JSON.parse(options.body);seen.push(p);return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok"}'}}]}));};
 for(const model of ['google/gemma-4-26b-a4b-it:free','nvidia/nemotron-3.5-super-vl:free','nvidia/nemotron-3.5-lightning:free','nvidia/nemotron-3-ultra-550b-a55b:free'])await provider({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'synthetic-local-test',OPENROUTER_CHAT_MODEL:model}).json('Answer',{question:'Hello'});
 assert.deepEqual(seen.map(p=>p.response_format),[{type:'json_object'},{type:'json_object'},undefined,undefined]);assert.ok(seen.every(p=>p.provider.max_price.prompt===0&&p.provider.max_price.completion===0));
 }finally{global.fetch=original;}
});
