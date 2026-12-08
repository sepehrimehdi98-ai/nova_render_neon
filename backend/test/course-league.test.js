'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openStore}=require('../lib/platform/store'),{start}=require('../product-server');
const {rankRows}=require('../lib/platform/course-league');
const {sampleCourses,payload}=require('./fixtures/course-league-data');
test('ties share a rank, missing exams stay unranked, and zero is a valid result',()=>{
 const rows=rankRows([{id:'a',name:'a'},{id:'b',name:'b'},{id:'c',name:'c'},{id:'d',name:'d'}],[{id:'m',weight:40},{id:'f',weight:60}],[
 ...['a','b','c'].flatMap(id=>[{user_id:id,exam_id:'m',score:id==='c'?0:80,submitted_at:'date'},{user_id:id,exam_id:'f',score:id==='c'?0:90,submitted_at:'date'}]),{user_id:'d',exam_id:'m',score:100,submitted_at:'date'}]);
 assert.deepEqual(rows.map(x=>[x.score,x.rank]),[[86,1],[86,1],[0,3],[null,null]]);
});
test('course-scoped leagues, released answer sheets only for important exams, and legacy progress still work',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,p,body,status=200){const res=await fetch(base+'/api/platform'+p,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const d=await res.json();assert.equal(res.status,status,role+' '+p+' '+JSON.stringify(d).slice(0,400));if(res.headers.get('set-cookie'))cookies[role]=res.headers.get('set-cookie').split(';')[0];return d}
 try{
  for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
  const f=await sampleCourses(call,store,{leaveFinalOpen:true}),league='/courses/'+f.python+'/league';
  assert.equal(f.mid.submitted.attempt.score,80);assert.equal(f.mid.submitted.review,null);assert.equal(f.mid.submitted.summary,null);
  assert.equal((await call('student',league)).state,'in_progress');
  assert.equal((await call('teacher',league)).rows[0].rank,null);
  await call('teacher','/courses/'+f.hidden+'/league',undefined,403);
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
  assert.deepEqual(student.own,{rank:1,score:86,tier:'gold',completed:2});assert.equal(student.rows,undefined);assert.equal(student.memberCount,undefined);
  assert.equal((await call('student','/courses/'+f.logic+'/league')).own.score,60);
  const important=await call('teacher','/courses/'+f.python+'/progress?examScope=important&student='+f.student.id);
  assert.deepEqual(important.exams.map(x=>x.title),['میان‌ترم','پایان‌ترم']);assert.equal(important.summary.average,85);
  assert.equal(important.selected.results.length,2);
  const own=await call('student','/courses/'+f.python+'/my-progress?examScope=important');
  assert.equal(own.change.delta,10);assert.equal(own.change.previous.score,80);assert.equal(own.change.latest.score,90);assert.equal(own.selected.results.length,2);
  assert.equal((await call('student','/courses/'+f.logic+'/my-progress?examScope=important')).change,null);
  await call('teacher','/exams/'+f.final.eid+'/visibility',{showResults:false});
  assert.equal((await call('student','/courses/'+f.python+'/my-progress?examScope=important')).change,null);
  const legacy=await call('teacher','/courses/'+f.python+'/progress');
  assert.equal(legacy.exams.length,3);assert.equal(legacy.courseTitle,'نمونه: پایتون مقدماتی');
  await call('admin','/courses/'+f.python+'/members',{userId:f.student.id,active:false});
  await call('student',league,undefined,403);
 }finally{await app.close()}
});
