'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openStore}=require('../lib/platform/store'),{start}=require('../product-server');
const {rankRows,studentStandings}=require('../lib/platform/course-league');
const {sampleCourses,payload}=require('./fixtures/course-league-data');
test('ties share a rank, missing exams stay unranked, and zero is a valid result',()=>{
 const rows=rankRows([{id:'a',name:'a'},{id:'b',name:'b'},{id:'c',name:'c'},{id:'d',name:'d'}],[{id:'m',weight:40},{id:'f',weight:60}],[
 ...['a','b','c'].flatMap(id=>[{user_id:id,exam_id:'m',score:id==='c'?0:80,submitted_at:'date'},{user_id:id,exam_id:'f',score:id==='c'?0:90,submitted_at:'date'}]),{user_id:'d',exam_id:'m',score:100,submitted_at:'date'}]);
 assert.deepEqual(rows.map(x=>[x.score,x.rank]),[[86,1],[86,1],[0,3],[null,null]]);
});
test('student standings hide other identities and every score beyond the first three rows',()=>{
 const rows=[100,90,80,80,0,null].map((score,i)=>({id:'person-secret-'+i,name:'حساب خصوصی '+i,scores:[score],rank:[1,2,3,3,5,null][i],score}));
 const a=studentStandings(rows,rows[4].id,'course-a');
 assert.equal(a.length,4);assert.deepEqual(a.map(r=>r.score),[100,90,80,undefined]);
 assert.deepEqual(a.map(r=>r.rank),[1,2,3,5]);
 assert.equal(a[3].label,'شما');assert.equal(a[3].medal,undefined);assert.equal(Object.hasOwn(a[3],'score'),false);
 assert.ok(a.every(r=>!['id','name','scores'].some(k=>Object.hasOwn(r,k))));
 for(const [i,tier] of ['gold','silver','bronze'].entries()){
  const top=studentStandings(rows,rows[i].id,'course-a');assert.equal(top.length,3);assert.equal(top.filter(r=>r.self).length,1);assert.equal(top[i].medal,tier);
 }
 const unranked=studentStandings(rows,rows[5].id,'course-a');
 assert.deepEqual(unranked[3],{position:null,rank:null,label:'شما',self:true});
 const tiedOutside=studentStandings(rows,rows[3].id,'course-a').at(-1);assert.equal(tiedOutside.rank,3);assert.equal(tiedOutside.medal,undefined);
 assert.notEqual(a[0].label,studentStandings(rows,rows[4].id,'course-b')[0].label);
});
test('course-scoped leagues, released answer sheets only for important exams, and legacy progress still work',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,p,body,status=200){const res=await fetch(base+'/api/platform'+p,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const d=await res.json();assert.equal(res.status,status,role+' '+p+' '+JSON.stringify(d).slice(0,400));if(res.headers.get('set-cookie'))cookies[role]=res.headers.get('set-cookie').split(';')[0];return d}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
  const f=await sampleCourses(call,store,{leaveFinalOpen:true}),league='/courses/'+f.python+'/league';
  assert.equal(f.mid.submitted.attempt.score,80);assert.equal(f.mid.submitted.review,null);assert.equal(f.mid.submitted.summary,null);
  assert.equal((await call('student',league)).state,'in_progress');
  assert.deepEqual((await call('student',league)).standings,[]);
  assert.equal((await call('teacher',league)).rows[0].rank,null);
  await call('teacher','/courses/'+f.hidden+'/league',undefined,403);
  const roster=await call('teacher','/courses/'+f.python+'/progress-roster');
  assert.deepEqual(roster.students.map(x=>x.id).sort(),[f.student.id,f.second].sort());
  assert.equal(roster.students.every(x=>Object.keys(x).sort().join(',')==='id,name'),true);
  await call('teacher','/courses/'+f.hidden+'/progress-roster',undefined,403);
  await call('student','/courses/'+f.python+'/progress-roster',undefined,403);
  await call('student','/courses/'+f.python+'/progress?student='+f.second+'&detailOnly=1',undefined,403);
  await call('student','/courses/'+f.python+'/my-progress?student='+f.second,undefined,400);
  const individual=await call('teacher','/courses/'+f.python+'/progress?examScope=important&student='+f.student.id+'&detailOnly=1');
  assert.equal(individual.selected.id,f.student.id);assert.equal(individual.students,undefined);
  const groupReport=await call('teacher','/courses/'+f.python+'/progress?examScope=assessments&detailOnly=1&student='+f.student.id);
  assert.equal(groupReport.students,undefined);assert.equal(groupReport.selected.id,f.student.id);
  assert.equal(groupReport.selected.results.find(e=>e.id===f.practice.eid).score,70);
  assert.equal(groupReport.exams.find(e=>e.id===f.practice.eid).average,70);
  await call('teacher','/courses/'+f.hidden+'/progress?examScope=assessments&detailOnly=1&student='+f.student.id,undefined,403);
  await call('student','/courses/'+f.python+'/progress?examScope=assessments&detailOnly=1&student='+f.student.id,undefined,403);

  await call('student','/courses/'+f.hidden+'/league',undefined,403);
  await call('teacher','/courses/'+f.python+'/exams',payload('invalid',101),400);
  const mid=await call('student','/exams/'+f.mid.eid+'/attempt'),ordinary=await call('student','/exams/'+f.practice.eid+'/attempt');
  assert.equal(mid.exam.important,true);assert.equal(mid.review.items.length,10);assert.equal(mid.summary.unanswered,1);
  assert.equal(ordinary.exam.important,false);assert.equal(ordinary.review,null);assert.equal(ordinary.standardAnalysis.items.length,10);assert.equal(ordinary.summary.percentage,70);assert.ok(!('items' in ordinary.summary));
  await store.tx(q=>q.run('UPDATE nova_exams SET closes_at=? WHERE id=?',[new Date(Date.now()-2000).toISOString(),f.final.eid]));
  await call('teacher','/exams/'+f.final.eid+'/visibility',{showResults:false});
  assert.equal((await call('student',league)).own,null);
  assert.equal((await call('student','/exams/'+f.final.eid+'/attempt')).review,null);
  await call('teacher','/exams/'+f.final.eid+'/visibility',{showResults:true});
  const teacher=await call('teacher',league),student=await call('student',league);
  assert.deepEqual(teacher.exams.map(x=>x.weight),[40,60]);assert.equal(teacher.rows.find(x=>x.id===f.second).score,null);assert.equal(teacher.memberCount,2);
  assert.deepEqual(student.own,{rank:1,score:86,tier:'gold',completed:2});assert.equal(student.rows,undefined);assert.equal(student.memberCount,undefined);assert.deepEqual(student.standings,[{position:1,rank:1,label:'شما',self:true,score:86,medal:'gold'}]);
  assert.equal((await call('student','/courses/'+f.logic+'/league')).own.score,60);
  const important=await call('teacher','/courses/'+f.python+'/progress?examScope=important&student='+f.student.id);
  assert.deepEqual(important.exams.map(x=>x.title),['میان‌ترم','پایان‌ترم']);assert.equal(important.summary.average,85);
  assert.equal(important.selected.results.length,2);
  const scopedResults='/exams/'+f.mid.eid+'/results?progressSince=';
  assert.equal((await call('teacher',scopedResults+encodeURIComponent(important.since))).results.length,1);
  assert.equal((await call('teacher',scopedResults+encodeURIComponent(new Date(Date.now()+60_000).toISOString()))).results.length,0);
  await call('student',scopedResults+encodeURIComponent(important.since),undefined,403);
  const own=await call('student','/courses/'+f.python+'/my-progress?examScope=important');
  const prior=new Date(Date.now()-120*86400000).toISOString();
  await store.tx(async q=>{
   for(const [course,user,seconds] of [[f.python,f.student.id,47],[f.python,f.second,150],[f.logic,f.student.id,90],[f.python,f.student.id,0]]){
    const l=await q.one("SELECT id,published_version FROM nova_lessons WHERE course_id=? AND status='published' LIMIT 1",[course]);
    await q.run('INSERT INTO nova_activity_events VALUES(?,?,?,?,?,?)',[crypto.randomUUID(),user,l.id,l.published_version,seconds,prior]);
   }
  });
  assert.equal(own.selected.activity,0);
  const all=await call('student','/courses/'+f.python+'/my-progress?examScope=important&days=all');
  assert.equal(all.days,'all');assert.equal(all.since,null);assert.equal(all.selected.activity,47);
  assert.equal(all.selected.daily.length,1);assert.equal(Number(all.selected.daily[0].seconds),47);
  assert.deepEqual(all.selected.recorded,{exercises:0,quizzes:0,exams:3});
  assert.equal(own.change.delta,10);assert.equal(own.change.previous.score,80);assert.equal(own.change.latest.score,90);assert.equal(own.selected.results.length,2);
  assert.equal((await call('student','/courses/'+f.logic+'/my-progress?examScope=important')).change,null);
  await call('teacher','/exams/'+f.final.eid+'/visibility',{showResults:false});
  assert.equal((await call('student','/courses/'+f.python+'/my-progress?examScope=important')).change,null);
  const legacy=await call('teacher','/courses/'+f.python+'/progress');
  assert.equal(legacy.exams.length,3);assert.equal(legacy.courseTitle,'پایتون مقدماتی');
  const timed=(await call('teacher','/courses/'+f.python+'/exams',payload('آزمون محدود به زمان',1),201)).id;
  await call('student','/exams/'+timed+'/start',{});
  const deadline=new Date(Date.now()-120_000).toISOString();
  await store.tx(async q=>{
   await q.run('UPDATE nova_exams SET closes_at=? WHERE id=?',[deadline,timed]);
   await q.run('UPDATE nova_exam_attempts SET deadline=? WHERE exam_id=? AND user_id=?',[deadline,timed,f.student.id]);
  });
  const firstView=await call('student','/courses/'+f.python+'/my-progress?examScope=important');
  const persisted=firstView.selected.results.find(x=>x.id===timed);
  assert.equal(persisted.score,0);assert.equal(persisted.submitted_at,deadline);
  const dashboardClass=await call('teacher','/courses/'+f.python+'/progress?examScope=important');
  assert.equal(dashboardClass.exams.find(x=>x.id===timed).average,0);
  const resultCard=(await call('student','/courses/'+f.python+'/exams')).exams.find(x=>x.id===timed);
  assert.equal(resultCard.submitted_at,deadline);assert.equal(resultCard.score,0);
  const attempt=await call('student','/exams/'+timed+'/attempt');
  assert.equal(attempt.summary.percentage,0);assert.equal(attempt.attempt.timedOut,true);
  await call('admin','/courses/'+f.python+'/members',{userId:f.student.id,active:false});
  await call('student',league,undefined,403);
  assert.equal((await call('teacher',scopedResults+encodeURIComponent(important.since))).results.length,0);
  assert.equal((await call('teacher','/exams/'+f.mid.eid+'/results')).results.length,1);
  const remaining=await call('teacher','/courses/'+f.python+'/progress-roster');
  assert.deepEqual(remaining.students.map(x=>x.id),[f.second]);
  await call('teacher','/courses/'+f.python+'/progress?student='+f.student.id+'&detailOnly=1',undefined,404);
  await store.tx(async q=>{for(let i=0;i<500;i++){
   const key='synthetic-roster-extra-'+i;
   await q.run('INSERT INTO nova_users (id,username,name,role,password_hash,active,created_at) VALUES (?,?,?,?,?,1,?)',[key,key,'A '+key,'student','test-only-no-login',new Date().toISOString()]);
   await q.run("INSERT INTO nova_enrollments (course_id,user_id,status) VALUES (?,?,'active')",[f.python,key]);
  }});
  const large=await call('teacher','/courses/'+f.python+'/progress');
  const fullRoster=await call('teacher','/courses/'+f.python+'/progress-roster');
  assert.equal(large.students.length,500);assert.equal(large.summary.students,501);
  assert.equal(fullRoster.students.length,501);
  assert.equal((await call('teacher','/courses/'+f.python+'/progress?student='+f.second+'&detailOnly=1')).selected.id,f.second);


 }finally{await app.close()}
});
