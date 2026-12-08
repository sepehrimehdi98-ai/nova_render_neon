'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('presentation setup, private cleanup and released exam reports work across roles',async()=>{
 const {start}=require('../product-server'),{openStore}=require('../lib/platform/store');const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 async function call(role,path,body,status=200){const r=await fetch(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003',cookie:cookies[role]||'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));if(r.headers.get('set-cookie'))cookies[role]=r.headers.get('set-cookie').split(';')[0];return d;}
 try{
 for(const role of ['admin','teacher','student'])await call(role,'/login',{demoRole:role});
 await call('student','/admin/presentation',undefined,403);const p=await call('admin','/admin/presentation',{action:'prepare'});assert.equal(p.lessons,4);assert.equal(p.learners,5);assert.equal((await call('admin','/admin/presentation',{action:'prepare'})).alreadyPrepared,true);
 await call('student','/courses/'+p.courseId+'/report-preview',undefined,403);
 await call('teacher','/courses/'+p.courseId+'/report-preview',undefined,403);
 const cid=p.courseId,course=await call('student','/courses/'+cid);assert.equal(course.lessons.length,4);const ex=(await call('student','/courses/'+cid+'/exams')).exams;assert.equal(ex.length,3);
 const done=ex.find(e=>e.submitted_at),report=await call('student','/exams/'+done.id+'/attempt');assert.equal(report.review,null);assert.ok(report.summary.wrong+report.summary.unanswered>0);assert.equal(report.summary.correct+report.summary.wrong+report.summary.unanswered,8);assert.ok(!Object.hasOwn(report.summary,'items'));
 const open=ex.find(e=>!e.submitted_at),running=await call('student','/exams/'+open.id+'/start',{});assert.equal(running.review,null);assert.ok(!JSON.stringify(running.exam.questions).includes('correct'));
 const submitted=await call('student','/exams/'+open.id+'/submit',{answers:[0,1,null,0],revision:0});assert.equal(submitted.review,null);assert.equal(submitted.summary,null);
 await call('teacher','/exams/'+open.id+'/visibility',{showResults:false});assert.equal((await call('student','/exams/'+open.id+'/attempt')).review,null);
 const stats=await call('teacher','/courses/'+cid+'/progress?days=30');assert.equal(stats.students.length,5);assert.ok(stats.summary.completion>0);assert.ok(stats.students.every(s=>Number(s.activity)>0));
 const plans=await call('student','/planner?all=1');assert.ok((plans.personal||plans.items||[]).length||JSON.stringify(plans).includes('مرور متغیر'));
 const plain=(await call('teacher','/courses/'+cid+'/lessons',{title:'درس متنی آزمون ثبت و انتشار',completion:{video:false,practice:false,quiz:true},blocks:[{id:'text',kind:'text',body:'مقداردهی با = انجام می‌شود.'}],exercise:{prompt:'یک مقداردهی بنویسید.'},quiz:[{prompt:'عملگر مقداردهی؟',options:['=','=='],correct:0,explanation:'= برای مقداردهی است.'}]},201)).id;
 await call('teacher','/lessons/'+plain+'/publish',{draftRev:1});
 const badQuiz=await call('student','/lessons/'+plain+'/quiz',{version:1,attemptId:crypto.randomUUID(),answers:[1]});assert.equal(badQuiz.review.wrong,1);assert.equal(badQuiz.review.items[0].correct,0);
 const goodQuiz=await call('student','/lessons/'+plain+'/quiz',{version:1,attemptId:crypto.randomUUID(),answers:[0]});assert.equal(goodQuiz.review.correct,1);await call('student','/lessons/'+plain+'/complete',{version:1});
 const createdPlan=await call('student','/planner',{courseId:cid,title:'برنامه آزمون مسیر',details:'مرور کوتاه',kind:'study',priority:'normal',startsAt:new Date(Date.now()+3600000).toISOString(),endsAt:new Date(Date.now()+7200000).toISOString()},201);
 const updated=await call('student','/planner',{id:createdPlan.id,revision:1,courseId:cid,title:'برنامه آزمون مسیر',details:'مرور کوتاه',kind:'study',priority:'normal',status:'done',startsAt:new Date(Date.now()+3600000).toISOString(),endsAt:new Date(Date.now()+7200000).toISOString()});assert.equal(updated.revision,2);
 await call('admin','/courses/'+cid+'/progress?days=30');
 await call('teacher','/admin/presentation',{action:'history'},403);
 const history=await call('admin','/admin/presentation',{action:'history'});assert.equal(history.days,30);assert.equal(history.learners,4);assert.equal(history.historicalExams,4);assert.ok(history.activitySamples>5000);
 const selected=stats.students.find(s=>s.username.startsWith('nova-presentation-'));
 const detailed=await call('teacher','/courses/'+cid+'/progress?days=30&student='+selected.id);assert.ok(detailed.selected.daily.length>=24);assert.equal(detailed.selected.daily.at(-1).day,new Date().toISOString().slice(0,10));assert.ok(detailed.selected.results.filter(r=>r.score!==null).length>=6);
 const adminReport=await call('admin','/courses/'+cid+'/progress?days=7&student='+selected.id);assert.ok(adminReport.selected.daily.length>=5);
 const counts=()=>store.tx(q=>q.one('SELECT (SELECT COUNT(*) FROM nova_activity_events) AS activity,(SELECT COUNT(*) FROM nova_exam_attempts) AS attempts'));
 const countBefore=await counts();await call('admin','/admin/presentation',{action:'history'});assert.deepEqual(await counts(),countBefore,'refresh does not duplicate activity or attempts');
 const presenterAfter=await call('student','/exams/'+done.id+'/attempt');assert.deepEqual(presenterAfter.summary,report.summary,'existing presenter results are preserved');

 const seed=require('../lib/platform/presentation-showcase').seedPresentationShowcase;
 const first=await store.tx(q=>seed(q));assert.equal(first.status,'seeded');assert.equal(first.learners,4);assert.equal(first.markedExams,2);assert.equal(first.upcomingExams,3);assert.equal(first.classes,3);assert.equal(first.submittedAttempts,8);assert.ok(first.activityEvents>1500);
 assert.deepEqual(await store.tx(q=>seed(q)),{status:'already_seeded'});
 const league=await call('teacher','/courses/'+cid+'/league');assert.equal(league.state,'released');assert.equal(league.ranked,4);
 const important=await call('teacher','/courses/'+cid+'/progress?examScope=important&days=30');assert.equal(important.exams.length,2);assert.ok(important.exams.every(e=>Number(e.attempts)===4));assert.ok(Number(important.summary.average)>0);
 const fresh=(await call('student','/courses/'+cid+'/exams')).exams.filter(e=>Date.parse(e.opens_at)>Date.now());
 assert.equal(fresh.length,3);assert.ok(fresh.every(e=>e.attempt_id===null));assert.equal((await call('student','/courses/'+cid+'/my-progress?examScope=important')).selected.results.filter(e=>e.score!==null).length,0);
 const events=await store.tx(q=>q.all("SELECT starts_at FROM nova_class_events WHERE course_id=? AND kind='class'",[cid]));assert.equal(events.length,3);assert.ok(events.every(e=>Date.parse(e.starts_at)>Date.now()));
 const lid=course.lessons[0].id,thread=(await call('student','/courses/'+cid+'/student-chats',{title:'QA presentation temporary'},201)).id;
 // Fixture uses demo logins, so whitelist account names explicitly for the cleanup test only.
 await store.tx(q=>q.run("UPDATE nova_users SET username='mehdi-student' WHERE role='student' AND id=(SELECT user_id FROM nova_student_threads WHERE id=?)",[thread]));
 await call('student','/courses/'+cid+'/student-chats/'+thread+'/local',{lessonId:lid,question:'متغیر چیست؟'});
 const before=(await call('admin','/admin/presentation')).testChats;assert.ok(before.some(t=>t.id===thread));await call('admin','/admin/presentation',{action:'cleanup',threadIds:['not-whitelisted']},400);
 const removed=await call('admin','/admin/presentation',{action:'cleanup',threadIds:[thread]});assert.equal(removed.threads,1);await call('student','/courses/'+cid+'/student-chats/'+thread,undefined,404);
 const starter=require('../lib/platform/presentation-starter-plans').seedPresentationStarterPlans;
 assert.deepEqual(await store.tx(q=>starter(q)),{status:'identity_not_verified',eligible:1});
 const snapshot=()=>store.tx(q=>q.one('SELECT (SELECT COUNT(*) FROM nova_activity_events) AS activities,(SELECT COUNT(*) FROM nova_exam_attempts) AS attempts,(SELECT COUNT(*) FROM nova_planner) AS plans'));
 const baseline=await snapshot(),second=crypto.randomUUID(),third=crypto.randomUUID();
 const demoReport=await call('student','/courses/'+cid+'/report-preview?days=30');
 assert.equal(demoReport.previewMode,true);assert.equal(demoReport.selected.activity,276*60);assert.equal(demoReport.selected.average,75);
 assert.equal(demoReport.league.own.rank,3);assert.equal(demoReport.league.standings[2].medal,'bronze');
 assert.equal(demoReport.previewExams['preview-final'].review.percentage,90);
 assert.equal((await call('student','/courses/'+cid+'/report-preview?days=7')).selected.results.length,2);
 await call('student','/courses/'+cid+'/report-preview?student=someone',undefined,400);
 await call('student','/courses/'+cid+'/report-preview',{},403);
 assert.deepEqual(await snapshot(),baseline);
 const actualReport=await call('student','/courses/'+cid+'/my-progress?examScope=important&days=30');
 assert.equal(actualReport.previewMode,undefined);assert.ok(actualReport.selected.results.every(x=>x.score===null));
 await store.tx(async q=>{
  for(const [sid,username] of [[second,'qa-second-student'],[third,'qa-extra-student']]){
   await q.run('INSERT INTO nova_users VALUES(?,?,?,?,?,1,?)',[sid,username,username,'student','test-only',new Date().toISOString()]);
   await q.run('INSERT INTO nova_enrollments VALUES(?,?,?)',[cid,sid,'active']);
  }
 });
 assert.deepEqual(await store.tx(q=>starter(q)),{status:'identity_not_verified',eligible:3});
 assert.deepEqual(await snapshot(),baseline);
 await store.tx(q=>q.run("UPDATE nova_enrollments SET status='withdrawn' WHERE course_id=? AND user_id=?",[cid,third]));
 assert.deepEqual(await store.tx(q=>starter(q)),{status:'seeded',accounts:2,plans:6});
 assert.deepEqual(await store.tx(q=>starter(q)),{status:'already_seeded'});
 assert.deepEqual({...await snapshot()},{...baseline,plans:baseline.plans+6});
 const secondPlans=await store.tx(q=>q.all('SELECT title,status FROM nova_planner WHERE user_id=?',[second]));
 assert.equal(secondPlans.length,3);assert.ok(secondPlans.every(x=>x.status==='pending'));
 const ownStarter=(await call('student','/planner?all=1')).items.find(x=>x.title==='آمادگی آزمون تابع‌ها');
 assert.equal(ownStarter.status,'pending');
 assert.ok(!(await call('student','/planner?all=1')).items.some(x=>x.title===secondPlans[0].title));
 }finally{await app.close()}
});
