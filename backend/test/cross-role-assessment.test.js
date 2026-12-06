'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {openStore}=require('../lib/platform/store'),{start}=require('../product-server');
test('assessment totals agree across two learners, staff reports, visibility changes, duplicate submissions and revoked membership',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,p,body,status=200){const r=await fetch(base+'/api/platform'+p,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,p+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});const users=(await call('admin','/users')).users,teacher=users.find(u=>u.role==='teacher'),first=users.find(u=>u.role==='student');
  const second=await call('admin','/users',{username:'second_qa',name:'دانش‌آموز دوم',role:'student',password:'isolated-test-password-2026'},201);await call('second','/login',{username:'second_qa',password:'isolated-test-password-2026'});
  const cid=(await call('admin','/courses',{title:'سنجش دادهٔ جداگانه'},201)).id;for(const uid of [teacher.id,first.id,second.id])await call('admin','/courses/'+cid+'/members',{userId:uid,active:true});
  const doc={title:'درس سنجش',completion:{video:false,practice:false,quiz:false},blocks:[{id:'t',kind:'text',body:'محتوای عمومی درس'}],exercise:{prompt:'یک مثال بنویسید'},quiz:[{prompt:'گزینه درست؟',options:['الف','ب'],correct:0}]},lid=(await call('teacher','/courses/'+cid+'/lessons',doc,201)).id;await call('teacher','/lessons/'+lid+'/publish',{draftRev:1});await call('admin','/courses/'+cid+'/status',{status:'published'});
  const questions=[{prompt:'سؤال یک',options:['الف','ب'],correct:0,points:1,explanation:'پاسخ یک'},{prompt:'سؤال دو',options:['الف','ب'],correct:1,points:3,explanation:'پاسخ دو'}],eid=(await call('teacher','/courses/'+cid+'/exams',{title:'آزمون وزنی',questions,showResults:true,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:30,status:'published'},201)).id;
  const expected={student:{answers:[0,0],score:25},second:{answers:[1,1],score:75}};
  for(const [role,data] of Object.entries(expected)){
   await call(role,'/exams/'+eid+'/start',{});const replies=await Promise.all([call(role,'/exams/'+eid+'/submit',{answers:data.answers,revision:0}),call(role,'/exams/'+eid+'/submit',{answers:data.answers,revision:0})]);
   for(const r of replies){assert.equal(r.attempt.score,data.score);assert.equal(r.review.percentage,data.score);assert.equal(r.review.correct,1);assert.equal(r.review.wrong,1);assert.equal(r.review.unanswered,0);assert.equal(r.review.scoreOutOf20,data.score/5);assert.equal(r.review.keyReleased,false);assert.equal(r.review.items.some(x=>Object.hasOwn(x,'correct')),false)}
   const retry=await call(role,'/exams/'+eid+'/submit',{answers:[0,1],revision:0});assert.equal(retry.attempt.score,data.score);assert.deepEqual(retry.attempt.answers,data.answers);
  }
  assert.equal(Number((await store.tx(q=>q.one('SELECT COUNT(*) AS n FROM nova_audit WHERE action=? AND target_id=?',['exam.submit',eid]))).n),2);
  for(const role of ['admin','teacher']){const r=await call(role,'/courses/'+cid+'/progress');assert.equal(r.summary.average,50);assert.equal(r.exams.find(e=>e.id===eid).attempts,2);assert.equal(r.exams.find(e=>e.id===eid).average,50);assert.deepEqual(r.students.map(s=>s.average).sort((a,b)=>a-b),[25,75]);}
  await call('teacher','/exams/'+eid+'/visibility',{showResults:false});for(const role of ['student','second']){assert.equal((await call(role,'/exams/'+eid+'/attempt')).review,null);assert.equal((await call(role,'/courses/'+cid+'/my-progress')).selected.average,null)}
  await call('teacher','/exams/'+eid+'/visibility',{showResults:true});await store.tx(q=>q.run('UPDATE nova_exams SET closes_at=? WHERE id=?',[new Date(Date.now()-1000).toISOString(),eid]));
  for(const [role,data] of Object.entries(expected)){const r=await call(role,'/exams/'+eid+'/attempt');assert.equal(r.review.keyReleased,true);assert.equal(r.review.items[1].correct,1);assert.equal((await call(role,'/courses/'+cid+'/my-progress')).selected.average,data.score)}
  await call('admin','/courses/'+cid+'/members',{userId:second.id,active:false});for(const p of ['/courses/'+cid+'/my-progress','/exams/'+eid+'/attempt','/lessons/'+lid])await call('second',p,undefined,403);const remaining=await call('teacher','/courses/'+cid+'/progress');assert.equal(remaining.summary.students,1);assert.equal(remaining.summary.average,25);assert.equal(remaining.exams.find(e=>e.id===eid).attempts,1);
 }finally{await app.close()}
});
test('concurrent lesson edits preserve the winner, reject stale publication and keep drafts out of the student view',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function request(role,p,body){const r=await fetch(base+'/api/platform'+p,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return {status:r.status,data:await r.json()}}
 async function call(role,p,body,status=200){const r=await request(role,p,body);assert.equal(r.status,status,JSON.stringify(r));return r.data}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});const users=(await call('admin','/users')).users,cid=(await call('admin','/courses',{title:'ویرایش هم‌زمان'},201)).id;for(const user of users.filter(u=>u.role!=='admin'))await call('admin','/courses/'+cid+'/members',{userId:user.id,active:true});
  const doc={title:'نسخهٔ منتشرشده',completion:{video:false,practice:false,quiz:false},blocks:[{id:'t',kind:'text',body:'متن نسخهٔ اول'}],exercise:{prompt:'یک مثال بنویسید'},quiz:[{prompt:'گزینه درست؟',options:['الف','ب'],correct:0}]},lid=(await call('teacher','/courses/'+cid+'/lessons',doc,201)).id;await call('teacher','/lessons/'+lid+'/publish',{draftRev:1});await call('admin','/courses/'+cid+'/status',{status:'published'});
  const edits=await Promise.all(['پیش‌نویس الف','پیش‌نویس ب'].map(title=>request('teacher','/lessons/'+lid,{...doc,title,draftRev:1})));assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);const stored=await call('teacher','/lessons/'+lid);assert.equal(stored.draftRev,2);assert.notEqual(stored.content.title,doc.title);assert.equal((await call('student','/lessons/'+lid)).content.title,doc.title);
  await call('admin','/lessons/'+lid+'/publish',{draftRev:1},409);await call('admin','/lessons/'+lid+'/publish',{draftRev:2});assert.equal((await call('student','/lessons/'+lid)).content.title,stored.content.title);await call('student','/lessons/'+lid+'/complete',{version:1},409);
 }finally{await app.close()}
});
