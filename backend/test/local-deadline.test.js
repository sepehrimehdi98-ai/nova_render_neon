'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareLocalDeadline}=require('../lib/platform/local-deadline'),{taskDeadline}=require('../lib/platform/ai-routing'),{provider,processAi}=require('../lib/platform/rag-engine'),{openStore}=require('../lib/platform/store'),{start}=require('../product-server');
const source={id:'bio',title:'اسمز | Osmosis',body:'تعریف: اسمز حرکت خالص آب از غشای نیمه‌تراوا به سمت پتانسیل آب کمتر است. در فشار برابر و وقتی ماده حل‌شده از غشا عبور نمی‌کند، حرکت خالص آب از محلول رقیق به غلیظ است. اسمز انرژی مستقیم ATP لازم ندارد.\nمثال تازه: سلول گیاهی در محلول نمکی غلیظ ممکن است آب از دست بدهد.'};
const input={question:'اسمز چیست؟',contextMode:'general',resilient:true,purpose:'auto'};
test('early deadline is earned only by an already complete verified reference, not user status or unknown topic',()=>{
 const now=Date.now(),p=prepareLocalDeadline({kind:'tutor',input,context:{sources:[source]},queuedAt:new Date(now-2000).toISOString(),clock:()=>now});
 assert.equal(p.candidate.basis,'sources');assert.equal(p.candidate.sources[0].sourceId,'bio');assert.equal(p.policy.deadline,now+3000);
 assert.ok(taskDeadline('tutor',input,p.policy)<=p.policy.deadline);
 assert.ok(taskDeadline('tutor',{...input,localReady:true,deadline:now+5})>now+11000);
 for(const other of [{publicTopic:'اسمز'},{webSearch:true},{documentIds:['doc']},{question:'اسمز در مریخ چگونه انجام می‌شود؟'},{question:'نمره من در آزمون اسمز چقدر است؟'},{question:'برای اسمز یک آزمون بساز'}]){
  assert.equal(prepareLocalDeadline({kind:'tutor',input:{...input,...other},context:{sources:[source]},queuedAt:new Date(now).toISOString()}),null);
 }
 assert.equal(prepareLocalDeadline({kind:'author',input,context:{sources:[source]}}),null);
});
const env={AI_PROVIDER:'openrouter',OPENROUTER_CHAT_API_KEY:'fake-chat',OPENROUTER_CONTENT_API_KEY:'fake-content',OPENROUTER_API_KEY:'fake-legacy',OPENROUTER_FREE_ONLY:'true'};
test('soft local deadline aborts pending transport without poisoning later ordinary online requests',async()=>{
 const old=global.fetch;let calls=0,aborted=false;
 try{
  global.fetch=async(_,opts)=>{calls++;if(calls===1)return new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>{aborted=true;reject(opts.signal.reason)},{once:true})});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok","citations":[]}'}}]}));};
  const c=provider(env),now=Date.now();
  await assert.rejects(c.forTask('tutor',input,'scope',{localReady:true,deadline:now+70}).json('Answer',{question:input.question}),e=>e.name==='TimeoutError'||e.name==='AbortError');
  assert.equal(aborted,true);assert.equal(calls,1);
  assert.equal((await c.forTask('tutor',input,'scope').json('Answer',{question:'Unrelated general question'})).answer,'ok');
  assert.equal(calls,2);
 }finally{global.fetch=old;}
});
test('real worker automatically serves prepared local result before queue deadline and resumes online for later unrelated turn',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};const old=global.fetch;
 async function call(role,path,body,status=200){const r=await old(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d;}
 try{for(const r of ['admin','teacher','student'])await call(r,'/login',{demoRole:r});const users=(await call('admin','/users')).users,student=users.find(u=>u.role==='student'),teacher=users.find(u=>u.role==='teacher'),cid=(await call('admin','/courses',{title:'Deadline QA'},201)).id;
 await store.tx(async q=>{await q.run("UPDATE nova_courses SET status='published' WHERE id=?",[cid]);await q.run('INSERT INTO nova_enrollments VALUES(?,?,?)',[cid,student.id,'active']);await q.run('INSERT INTO nova_teachers VALUES(?,?)',[cid,teacher.id]);await q.run('INSERT INTO nova_ai_sources VALUES(?,?,?,?,?,?,?,?)',[source.id,cid,teacher.id,source.title,source.body,'approved','{}',new Date().toISOString()]);await q.run('INSERT INTO nova_ai_visibility VALUES(?,?)',[source.id,1]);});
 const endpoint='/courses/'+cid+'/ai/jobs',tid=(await call('student','/courses/'+cid+'/student-chats',{},201)).id;
 let calls=0,aborted=false;
 global.fetch=async(url,opts)=>{if(!String(url).startsWith('https://openrouter.ai/'))return old(url,opts);calls++;if(calls===1)return new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>{aborted=true;reject(opts.signal.reason)},{once:true})});const p=JSON.parse(opts.body);const review=p.messages[0].content.includes('strict response-validation');return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(review?{accepted:true,feedback:''}:{answer:'درختان از نور خورشید برای فتوسنتز استفاده می‌کنند.',basis:'general',citations:[],needsTeacher:false,examples:[]})}}]}));};
 const c=provider(env);
 const j=await call('student',endpoint,{question:input.question,contextMode:'general',threadId:tid,fastAnswer:false,resilient:true},202);
 await store.tx(q=>q.run('UPDATE nova_ai_jobs SET created_at=? WHERE id=?',[new Date(Date.now()-4300).toISOString(),j.id]));
 const t=performance.now();await processAi(store,{client:c});const elapsed=performance.now()-t;
 const done=(await call('student',endpoint+'?jobId='+j.id)).jobs[0],r=JSON.parse(done.result_json);
 assert.equal(done.status,'completed');assert.equal(r.mode,'local-grounded');assert.equal(r.fallbackReason,'LOCAL_RESPONSE_DEADLINE');assert.match(r.answer,/ATP/);assert.ok(elapsed<1800,'deadline elapsed '+elapsed);assert.ok(aborted);assert.equal(calls,1);
 const later=await call('student',endpoint,{question:'چرا برگ‌های درخت سبز هستند؟',contextMode:'general',threadId:tid,fastAnswer:false,resilient:true},202);
 await processAi(store,{client:c});const row=(await call('student',endpoint+'?jobId='+later.id)).jobs[0],res=JSON.parse(row.result_json);assert.equal(row.status,'completed');assert.match(res.verification,/model-reviewed/);assert.equal(calls,3);
 console.log('Actual isolated HTTP worker with deliberately hung provider: '+Math.round(elapsed)+'ms to local response after context; subsequent online draft+review succeeded.');
 }finally{global.fetch=old;await app.close();}
});
