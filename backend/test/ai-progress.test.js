'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {openStore}=require('../lib/platform/store'),{start}=require('../product-server'),{processAi}=require('../lib/platform/rag-engine');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('actual web lookup, answer generation and validation produce distinct leased progress states and a completed Persian answer',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,path,body,status=200){const r=await fetch(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d;}
 const search=deferred(),draft=deferred(),review=deferred();let task;
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
  const users=(await call('admin','/users')).users,student=users.find(u=>u.role==='student'),teacher=users.find(u=>u.role==='teacher'),cid=(await call('admin','/courses',{title:'واقعی‌نما · علوم'},201)).id;
  await store.tx(async q=>{await q.run("UPDATE nova_courses SET status='published' WHERE id=?",[cid]);await q.run('INSERT INTO nova_enrollments VALUES(?,?,?)',[cid,student.id,'active']);await q.run('INSERT INTO nova_teachers VALUES(?,?)',[cid,teacher.id]);});
  const thread=(await call('student','/courses/'+cid+'/student-chats',{},201)).id,endpoint='/courses/'+cid+'/ai/jobs',jid=(await call('student',endpoint,{question:'با جست‌وجوی وب توضیح بده اسمز چیست؟',contextMode:'general',threadId:thread,publicTopic:'اسمز',resilient:true},202)).id;
  const source={id:'web:demo',url:'https://openstax.org/books/biology-2e/pages/5-2-passive-transport',title:'OpenStax · Passive Transport',text:'Osmosis is the net movement of water across a semipermeable membrane toward lower water potential.'};
  const client={embeddingModel:'local-keyword-v1',search:async()=>{await search.promise;return [source]},json:async(instruction,input)=>{
    if(instruction.startsWith('Independently')){await review.promise;return {accepted:true,feedback:'Correct and sourced.'}}
    await draft.promise;assert.ok(input.webEvidenceIds.length);return {answer:'اسمز حرکت خالص آب از غشای نیمه‌تراوا به سمت پتانسیل آب کمتر است.',basis:'sources',citations:[input.webEvidenceIds[0]],needsTeacher:false,examples:[]};
  }};
  task=processAi(store,{client});
  async function waitPhase(expected){for(let i=0;i<60;i++){let j=(await call('student',endpoint+'?jobId='+jid)).jobs[0];let result=JSON.parse(j.result_json);if(j.status==='running'&&result.phase===expected){assert.deepEqual(Object.keys(result).sort(),['phase','phaseAt']);return;}await new Promise(r=>setTimeout(r,15));}assert.fail('never observed '+expected)}
  await waitPhase('searching');search.resolve();await waitPhase('generating');draft.resolve();await waitPhase('validating');review.resolve();await task;
  const completed=(await call('student',endpoint+'?jobId='+jid)).jobs[0],result=JSON.parse(completed.result_json);
  assert.equal(completed.status,'completed');assert.equal(result.webStatus,'retrieved');assert.match(result.answer,/اسمز حرکت خالص آب/);assert.equal(result.sources[0].url,source.url);assert.equal(result.phase,undefined);assert.ok(result.phaseHistory.some(p=>p.phase==='searching'));assert.ok(result.phaseHistory.some(p=>p.phase==='validating'));assert.ok(result.phaseHistory.some(p=>p.phase==='saving'));
  await new Promise(r=>setTimeout(r,35));assert.equal((await call('student',endpoint+'?jobId='+jid)).jobs[0].status,'completed');
  assert.equal((await call('teacher',endpoint+'?jobId='+jid)).jobs.length,0);
 }finally{search.resolve();draft.resolve();review.resolve();if(task)await task.catch(()=>{});await app.close();}
});
test('phase tracker exposes only allowed state values and cannot overwrite a completed or re-leased job',async()=>{
 const {progressTracker}=require('../lib/platform/ai-progress');let writes=[],release=deferred();
 const store={tx:async fn=>fn({run:async(sql,params)=>{writes.push({sql,params});await release.promise}})};
 const progress=progressTracker(store,'job-1','lease-1');progress.mark('searching');progress.mark('USER_PRIVATE_TEXT');progress.mark('generating');const stages=progress.finish();release.resolve();await new Promise(r=>setImmediate(r));
 assert.equal(writes.length,1);assert.match(writes[0].sql,/lease_id=\? AND status='running'/);assert.deepEqual(writes[0].params.slice(1),['job-1','lease-1']);assert.equal(JSON.parse(writes[0].params[0]).phase,'searching');assert.ok(!stages.some(s=>s.phase==='USER_PRIVATE_TEXT'));
});

test('Persian typography is normalized without rewriting code, links, literal quotes or Arabic requests',()=>{const {polishPersianAnswer}=require('../lib/platform/persian-format');const t='جزيیات و كاربرد `ك` https://example.com/ك «كتاب»';assert.equal(polishPersianAnswer(t,'این را توضیح بده'),'جزییات و کاربرد `ك` https://example.com/ك «كتاب»');assert.equal(polishPersianAnswer(t,'متن عربی را عینا نقل قول کن'),t);assert.equal(polishPersianAnswer(t,'Answer in English'),t);});

test('scientific consistency catches the observed Persian biology mistakes, not correct qualified statements',()=>{const {scientificIssue}=require('../lib/platform/scientific-consistency');assert.ok(scientificIssue('اسمز چیست؟','حرکت خالص جزیئات آب از غشای نیمه‌تراوا.'));assert.ok(scientificIssue('اسمز چیست؟','آب از محلول رقیق‌تر به محلول غلیظ‌تر می‌رود.'));assert.equal(scientificIssue('اسمز چیست؟','در فشار برابر و وقتی ماده حل‌شده از غشا عبور نمی‌کند، حرکت خالص آب از محلول رقیق به غلیظ است.'),null);assert.ok(scientificIssue('تفاوت انتقال فعال و غیرفعال چیست؟','انتقال فعال مولکولها را جابه‌جا می‌کند و مستقیما ATP مصرف می‌کند.'));assert.equal(scientificIssue('انتقال فعال چیست؟','انتقال فعال اولیه مستقیما ATP مصرف می‌کند، ولی ثانویه از شیب الکتروشیمیایی استفاده می‌کند.'),null);});
