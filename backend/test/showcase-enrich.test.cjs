'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openStore}=require('../lib/platform/store');
const {start}=require('../product-server');
const {assessmentReview}=require('../lib/platform/assessment-review');
const {seedShowcase}=require('./fixtures/showcase-enrich-seed.cjs');
const {enrichShowcase,rollbackShowcase,CONFIRM}=require('../scripts/showcase-enrich.cjs');
const passwords={admin:'LocalDemo-admin-2026!',teacher:'LocalDemo-teacher-2026!',student:'LocalDemo-student-2026!',student2:'LocalDemo-student2-2026!'};
const opts={confirm:CONFIRM};
const tables=['nova_exams','nova_exam_settings','nova_exam_league','nova_exam_attempts','nova_practice','nova_reviews','nova_attempts','nova_activity_events','nova_planner','nova_planner_style','nova_audit','nova_audit_details','nova_progress'];
async function snapshot(store){return store.tx(async q=>Object.fromEntries(await Promise.all(tables.map(async t=>[t,(await q.all('SELECT * FROM '+t)).map(x=>JSON.stringify(Object.entries(x).sort())).sort()]))))}
test('synthetic enhancement is marker-guarded, additive, idempotent, role-scoped and reversibly manifest-checked',async()=>{
 const store=await openStore({filename:':memory:',url:''});
 let app;
 try{
  await assert.rejects(enrichShowcase(store,{}),/confirmation/);
  await assert.rejects(enrichShowcase(store,opts),/no unique synthetic showcase seed/);
  const seeded=await seedShowcase(store,{passwords,confirm:'empty-showcase-database'});
  const before=await snapshot(store),first=await enrichShowcase(store,opts),after=await snapshot(store);
  assert.equal(first.status,'applied');
  assert.equal(first.counts.nova_exams,6);assert.equal(first.counts.nova_exam_league,0);assert.equal(first.counts.nova_exam_attempts,30);
  assert.equal(first.counts.nova_practice,30);assert.equal(first.counts.nova_reviews,15);assert.equal(first.counts.nova_attempts,15);
  assert.equal(first.counts.nova_activity_events,1134);assert.equal(first.counts.nova_planner,30);
  for(const name of tables){const values=new Set(after[name]);assert.ok(before[name].every(x=>values.has(x)),name+' original rows preserved');}
  assert.deepEqual(after.nova_exam_league,before.nova_exam_league);
  assert.deepEqual(after.nova_progress,before.nova_progress);
  assert.equal((await enrichShowcase(store,opts)).status,'already-applied');
  assert.deepEqual(await snapshot(store),after);
  await store.tx(async q=>{
   for(const cid of seeded.courseIds){
    const weights=await q.all("SELECT l.weight FROM nova_exam_league l JOIN nova_exams e ON e.id=l.exam_id WHERE e.course_id=? ORDER BY l.weight",[cid]);
    assert.deepEqual(weights.map(x=>Number(x.weight)),[40,60]);
   }
   const attempts=await q.all('SELECT a.*,e.questions_json,e.opens_at,e.closes_at FROM nova_exam_attempts a JOIN nova_exams e ON e.id=a.exam_id');
   assert.equal(attempts.length,72);
   for(const x of attempts){assert.equal(x.score,assessmentReview(JSON.parse(x.questions_json),JSON.parse(x.answers_json)).percentage);assert.ok(x.started_at>=x.opens_at&&x.submitted_at<=x.deadline&&x.deadline<=x.closes_at);}
   assert.equal(Number((await q.one("SELECT count(*) AS n FROM nova_activity_events a JOIN nova_versions v ON a.lesson_id=v.lesson_id AND a.version=v.version WHERE a.created_at<v.published_at OR a.accepted_seconds<>15")).n),0);
   assert.equal(Number((await q.one("SELECT count(*) AS n FROM nova_practice p LEFT JOIN nova_reviews r ON r.submission_id=p.id WHERE r.submission_id IS NULL")).n),15);
   assert.equal(Number((await q.one("SELECT count(*) AS n FROM nova_planner WHERE status='done'")).n),15);
  });
  app=await start({port:0,demo:false,store});
  const base='http://127.0.0.1:'+app.server.address().port,origin='http://127.0.0.1:3003',cookies={};
  async function call(role,p,body,status=200){
   const r=await fetch(base+'/api/platform'+p,{method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',cookie:cookies[role]||''},body:body===undefined?undefined:JSON.stringify(body)});
   const c=r.headers.get('set-cookie');if(c)cookies[role]=c.split(';')[0];const payload=await r.json();assert.equal(r.status,status,p);return payload;
  }
  for(const role of Object.keys(passwords))await call(role,'/login',{username:seeded.usernames[role],password:passwords[role]});
  const teacherHome=await call('teacher','/dashboard/home');assert.equal(teacherHome.summary.pendingReviews,15);assert.equal(teacherHome.summary.examSubmissions,72);
  for(const cid of seeded.courseIds){
   const own=await call('student','/courses/'+cid+'/my-progress?days=30');
   const second=await call('student2','/courses/'+cid+'/my-progress?days=30');
   assert.notEqual(own.selected.id,second.selected.id);
   assert.ok(own.selected.activity>0&&second.selected.activity>0);
   const examList=await call('student','/courses/'+cid+'/exams');
   assert.equal(examList.exams.length,7);assert.equal(examList.exams.filter(e=>e.submitted_at).length,5);
   const league=await call('teacher','/courses/'+cid+'/league');assert.equal(league.rows.length,5);assert.equal(league.ranked,4);assert.ok(league.rows.some(r=>r.rank===null));
   await call('student','/courses/'+cid+'/progress',undefined,403);
   await call('student','/courses/'+cid+'/my-progress?student='+second.selected.id,undefined,400);
  }
  const plan=await call('student','/planner?all=1');assert.ok(plan.items.some(x=>x.status==='done'));
  // An operator rollback must preserve altered synthetic rows, too.
  const changed=await store.tx(async q=>{const x=await q.one("SELECT id,title FROM nova_planner WHERE title LIKE 'مرور انجام‌شده%' LIMIT 1");await q.run('UPDATE nova_planner SET title=? WHERE id=?',['edited locally',x.id]);return x});
  await assert.rejects(rollbackShowcase(store,opts),/edited or is absent/);
  assert.equal((await store.tx(q=>q.one('SELECT title FROM nova_planner WHERE id=?',[changed.id]))).title,'edited locally');
  await store.tx(q=>q.run('UPDATE nova_planner SET title=? WHERE id=?',[changed.title,changed.id]));
  assert.equal((await rollbackShowcase(store,opts)).status,'rolled-back');
  assert.deepEqual(await snapshot(store),before);
  assert.equal((await rollbackShowcase(store,opts)).status,'already-absent');
 }finally{if(app)await app.close();else await store.close();}
});
