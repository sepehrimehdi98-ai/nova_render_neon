'use strict';
// Used only by the disposable loopback PostgreSQL integration runner.
const assert=require('node:assert/strict');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {startPortal}=require('./portal-server.cjs');

module.exports=async({app,store,call,password})=>{
 const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS||'/tmp/nova-exam-tools/node_modules','playwright-core'));
 const course=(await call('admin','/courses',{title:'کلاس آزمون هم‌زمان'},201)).id;
 const users=(await call('admin','/users')).users;
 const teacher=users.find(u=>u.role==='teacher'),first=users.find(u=>u.role==='student');
 const learners=[{id:first.id,username:first.username,role:'student',answers:[0,1]}];
 for(let i=1;i<=13;i++){
  const username='deadline-qa-'+i,role='s'+i;
  const {id}=await call('admin','/users',{username,name:'شرکت‌کننده '+i,role:'student',password},201);
  await call(role,'/login',{username,password});
  learners.push({id,username,role,answers:i===1?[1,1]:[i%2,(i>>1)%2]});
 }
 for(const u of [teacher,...learners])await call('admin','/courses/'+course+'/members',{userId:u.id,active:true});
 const lesson=(await call('teacher','/courses/'+course+'/lessons',{title:'درس آمادگی آزمون',completion:{video:false,practice:false,quiz:false},blocks:[{id:'intro',kind:'text',body:'آمادگی برای آزمون'}],exercise:{prompt:'تمرین'},quiz:[{prompt:'۲+۲',options:['۴','۳'],correct:0}]},201)).id;
 await call('teacher','/lessons/'+lesson+'/publish',{draftRev:1});
 await call('admin','/courses/'+course+'/status',{status:'published'});
 const exam=(await call('teacher','/courses/'+course+'/exams',{title:'آزمون هم‌زمان در ثانیه‌های پایانی',important:true,leagueWeight:40,questions:[{prompt:'سؤال یک',options:['الف','ب'],correct:0,points:1},{prompt:'سؤال دو',options:['الف','ب'],correct:1,points:3}],opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:20,status:'published',showResults:true},201)).id;
 const examPath='/exams/'+exam;
 const saved=await Promise.all(learners.map(async(u,i)=>{
  await call(u.role,examPath+'/start',{});
  return (await call(u.role,examPath+'/save',{answers:i===1?[1,null]:u.answers,revision:0})).attempt;
 }));
 const gateway=startPortal({role:'student',root:path.resolve(__dirname,'../portals/student/dist'),port:0,upstream:'http://127.0.0.1:'+app.server.address().port});
 if(!gateway.listening)await new Promise(r=>gateway.once('listening',r));
 const origin='http://127.0.0.1:'+gateway.address().port;
 const prior=process.env.APP_ORIGINS;
 process.env.APP_ORIGINS=[prior,origin].filter(Boolean).join(',');
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.NOVA_CHROMIUM_PATH||'/tmp/nova-exam-chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const clients=await Promise.all(learners.slice(0,2).map(async u=>{
   const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
   const login=await context.request.post(origin+'/api/platform/portal/student/login',{data:{username:u.username,password},headers:{Origin:origin}});
   assert.equal(login.status(),200,await login.text());
   const p=await context.newPage();p.setDefaultTimeout(6000);
   return {context,p};
  }));
  const close=Date.now()+14000,deadline=new Date(close).toISOString();
  await store.tx(async q=>{
   await q.run('UPDATE nova_exams SET closes_at=? WHERE id=?',[deadline,exam]);
   await q.run('UPDATE nova_exam_attempts SET deadline=? WHERE exam_id=?',[deadline,exam]);
  });
  const clickConfirm=p=>p.getByRole('button',{name:'تأیید و ارسال نهایی پاسخ‌ها',exact:true}).click();
  await Promise.all(clients.map(async({p})=>{
   await p.goto(origin+'/exams?course='+course+'&exam='+exam);
   await p.getByRole('dialog',{name:'مشخصات آزمون پیش از شروع'}).getByRole('button',{name:'ادامه آزمون',exact:true}).click();
   await p.getByRole('timer').waitFor();
  }));
  const [lost,offline]=clients;
  let committedResponse,timestamp,offlineFailure;
  const submitGlob='**/exams/'+exam+'/submit';
  await lost.p.route(submitGlob,async route=>{
   committedResponse=await (await route.fetch()).json();
   timestamp=Date.now();
   await route.abort('connectionreset');
  },{times:1});
  await offline.context.setOffline(true);
  await offline.p.getByRole('button',{name:'رفتن به سؤال 2',exact:true}).click();
  await offline.p.locator('.nq-option').nth(1).click();
  await offline.p.locator('.nl-error').waitFor();
  await Promise.all(clients.map(({p})=>p.getByRole('button',{name:'پایان و ارسال آزمون',exact:true}).click()));
  await sleep(Math.max(0,close-4500-Date.now()));
  assert.ok(close-Date.now()>2500,'browser fixtures must be ready near deadline, not after it');
  const leadMs=close-Date.now();
  const apiCalls=learners.slice(2).flatMap((u,i)=>Array.from({length:3},()=>call(u.role,examPath+'/submit',{answers:u.answers,revision:saved[i+2].revision}).then(x=>{
   assert.deepEqual(x.attempt.answers,u.answers);
   assert.ok(x.attempt.submittedAt&&Date.parse(x.attempt.submittedAt)<close);
   return x.attempt.id;
  })));
  await Promise.all([clickConfirm(lost.p),clickConfirm(offline.p)]);
  await Promise.all(clients.map(({p})=>p.locator('.nl-error').waitFor()));
  assert.deepEqual(committedResponse?.attempt?.answers,learners[0].answers);
  assert.ok(timestamp<close,'server committed before lost response');
  offlineFailure=await offline.p.locator('.nl-error').innerText();
  assert.ok(offlineFailure.length);
  const unsynced=(await store.tx(q=>q.one('SELECT answers_json,submitted_at FROM nova_exam_attempts WHERE exam_id=? AND user_id=?',[exam,learners[1].id])));
  assert.deepEqual(JSON.parse(unsynced.answers_json),[1,null]);
  assert.equal(unsynced.submitted_at,null,'offline attempt was not silently accepted');
  await offline.context.setOffline(false);
  await clickConfirm(offline.p);
  await offline.p.getByRole('region',{name:'خلاصه نتیجه آزمون'}).waitFor();
  const ids=await Promise.all(apiCalls);
  assert.equal(new Set(ids).size,12,'three requests per account produced one attempt each');
  const beforeClose=await store.tx(q=>q.one('SELECT submitted_at FROM nova_exam_attempts WHERE exam_id=? AND user_id=?',[exam,learners[1].id]));
  assert.ok(Date.parse(beforeClose.submitted_at)<close,'offline student reconnected and submitted before deadline');

  await sleep(Math.max(0,close+1100-Date.now()));
  await lost.p.getByRole('region',{name:'خلاصه نتیجه آزمون'}).waitFor();
  const score=u=>(u.answers[0]===0?25:0)+(u.answers[1]===1?75:0);
  const result=await call('teacher',examPath+'/results');
  assert.equal(result.results.length,learners.length);
  const db=await store.tx(async q=>({
   rows:await q.all('SELECT user_id,score,answers_json,submitted_at FROM nova_exam_attempts WHERE exam_id=?',[exam]),
   audit:Number((await q.one("SELECT COUNT(*) AS n FROM nova_audit WHERE action='exam.submit' AND target_id=?",[exam])).n)
  }));
  assert.equal(db.rows.length,learners.length);
  assert.equal(db.audit,learners.length);
  await Promise.all(learners.map(async u=>{
   const expected=score(u),row=db.rows.find(x=>x.user_id===u.id);
   assert.deepEqual(JSON.parse(row.answers_json),u.answers);
   assert.equal(row.score,expected);
   assert.equal(result.results.find(x=>x.username===u.username).score,expected);
   const p=await call(u.role,'/courses/'+course+'/my-progress?days=all&examScope=important');
   assert.equal(p.selected.results.find(r=>r.id===exam).score,expected);
   const l=await call(u.role,'/courses/'+course+'/league');
   assert.equal(l.own.score,expected);
   assert.equal(l.own.rank,1+learners.filter(x=>score(x)>expected).length);
  }));
  // A retry after the deadline must acknowledge the same already-committed submission.
  const finalRetry=await call('student',examPath+'/submit',{answers:learners[0].answers,revision:saved[0].revision});
  assert.equal(finalRetry.attempt.id,committedResponse.attempt.id);
  assert.equal(finalRetry.attempt.submittedAt,committedResponse.attempt.submittedAt);
  assert.equal(Number((await store.tx(q=>q.one("SELECT COUNT(*) AS n FROM nova_audit WHERE action='exam.submit' AND target_id=?",[exam]))).n),learners.length);
  // If the device remains disconnected past cutoff, only acknowledged answers count.
  const second=(await call('teacher','/courses/'+course+'/exams',{title:'آزمون قطع اتصال تا پایان',questions:[{prompt:'سؤال یک',options:['الف','ب'],correct:0,points:1},{prompt:'سؤال دو',options:['الف','ب'],correct:1,points:3}],opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:20,status:'published',showResults:true},201)).id;
  await call('s1','/exams/'+second+'/start',{});
  await call('s1','/exams/'+second+'/save',{answers:[0,null],revision:0});
  const cutoff=Date.now()+8500,cutoffIso=new Date(cutoff).toISOString();
  await store.tx(async q=>{
   await q.run('UPDATE nova_exams SET closes_at=? WHERE id=?',[cutoffIso,second]);
   await q.run('UPDATE nova_exam_attempts SET deadline=? WHERE exam_id=?',[cutoffIso,second]);
  });
  await offline.p.goto(origin+'/exams?course='+course+'&exam='+second);
  await offline.p.getByRole('dialog',{name:'مشخصات آزمون پیش از شروع'}).getByRole('button',{name:'ادامه آزمون',exact:true}).click();
  await offline.context.setOffline(true);
  await offline.p.getByRole('button',{name:'رفتن به سؤال 2',exact:true}).click();
  await offline.p.locator('.nq-option').nth(1).click();
  await offline.p.locator('.nl-error').waitFor();
  assert.ok(Date.now()<cutoff);
  await sleep(Math.max(0,cutoff+1200-Date.now()));
  await offline.context.setOffline(false);
  await offline.p.getByRole('button',{name:'بررسی نتیجه ثبت پاسخ‌ها',exact:true}).click();
  await offline.p.getByRole('heading',{name:'آزمون ارسال شد',exact:true}).waitFor();
  const expired=await call('s1','/exams/'+second+'/attempt');
  assert.equal(expired.attempt.submittedAt,cutoffIso);
  assert.equal(expired.attempt.timedOut,true);
  assert.equal(expired.attempt.score,25);
  assert.deepEqual(expired.attempt.answers,[0,null]);
  const late=await call('s1','/exams/'+second+'/submit',{answers:[0,1],revision:expired.attempt.revision});
  assert.equal(late.attempt.score,25);
  assert.deepEqual(late.attempt.answers,[0,null]);
  assert.equal(Number((await store.tx(q=>q.one("SELECT COUNT(*) AS n FROM nova_audit WHERE action='exam.submit' AND target_id=?",[second]))).n),1);
  console.log(JSON.stringify({learners:learners.length,secondsBeforeDeadline:leadMs/1000,parallelApiSubmissions:apiCalls.length,browserDisconnects:2,uniqueResults:db.rows.length,finalizationEvents:db.audit,teacherResultsMatch:true,leagueAndProgressMatch:true,postDeadlineRetryIdempotent:true,unsyncedAnswersRemainUnsubmittedAfterDeadline:true,store:'PostgreSQL'},null,2));
 }finally{
  if(browser)await browser.close();
  await new Promise(resolve=>gateway.close(resolve));
  if(prior===undefined)delete process.env.APP_ORIGINS;else process.env.APP_ORIGINS=prior;
 }
};
