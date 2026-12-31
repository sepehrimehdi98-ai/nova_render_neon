'use strict';
// Additive synthetic showcase data only. No operation occurs without the exact
// synthetic seed marker AND explicit operator confirmation.
const {randomUUID,createHash}=require('node:crypto');
const {openStore}=require('../lib/platform/store');
const {assessmentReview}=require('../lib/platform/assessment-review');
const {databaseTarget}=require('../lib/database');
const D=86400000,H=3600000,MIN=60000,iso=t=>new Date(t).toISOString();
const ACTION='showcase.enrich.student-activity-v2',CONFIRM='synthetic-showcase-activity-v2';
const keys={nova_exams:'id',nova_exam_settings:'exam_id',nova_exam_league:'exam_id',nova_exam_attempts:'id',nova_practice:'id',nova_reviews:'submission_id',nova_attempts:'id',nova_activity_events:'id',nova_planner:'id',nova_planner_style:'plan_id',nova_audit:'id',nova_audit_details:'audit_id'};
const order=Object.keys(keys);
const hash=row=>createHash('sha256').update(JSON.stringify(Object.entries(row).sort(([a],[b])=>a.localeCompare(b)))).digest('hex');
const chunks=(arr,size=150)=>Array.from({length:Math.ceil(arr.length/size)},(_,i)=>arr.slice(i*size,(i+1)*size));
const syntheticStudent=/^showcase-(?:student2?|learner-[3-6])$/;
const parse=s=>{try{return JSON.parse(s)}catch{return null}};
function assertConfirm(confirm){if(confirm!==CONFIRM)throw Error('Explicit synthetic showcase activity confirmation required.');}
async function scope(q){
 if(q.postgres)await q.one('SELECT pg_advisory_xact_lock(hashtext(?)) AS locked',['nova-independent-showcase-v1']);
 const markers=await q.all("SELECT a.id,a.actor_id,a.created_at,d.details_json FROM nova_audit a JOIN nova_audit_details d ON d.audit_id=a.id WHERE a.action='showcase.seed'");
 const seed=markers.length===1&&markers[0], detail=seed&&parse(seed.details_json);
 if(!detail||detail.synthetic!==true||detail.dataset!=='nova-showcase-v1')throw Error('Refusing to enrich: no unique synthetic showcase seed.');
 const admin=await q.one("SELECT id FROM nova_users WHERE id=? AND username='showcase-admin' AND role='admin' AND active=1",[seed.actor_id]);
 if(!admin)throw Error('Refusing to enrich: synthetic administrator is missing.');
 const rows=await q.all("SELECT a.target_id AS id,d.details_json FROM nova_audit a JOIN nova_audit_details d ON d.audit_id=a.id WHERE a.action='course.create' AND a.actor_id=?",[admin.id]);
 const courseIds=[...new Set(rows.filter(r=>{const x=parse(r.details_json);return x?.synthetic===true&&x.dataset==='nova-showcase-v1'}).map(r=>r.id))];
 if(courseIds.length!==3)throw Error('Refusing to enrich: the expected three seeded courses were not found.');
 const mark=await q.all('SELECT a.id,a.actor_id,d.details_json FROM nova_audit a JOIN nova_audit_details d ON d.audit_id=a.id WHERE a.action=?',[ACTION]);
 if(mark.length>1)throw Error('Refusing to enrich: duplicate enhancement marker.');
 if(mark.length&&(!parse(mark[0].details_json)?.manifest||mark[0].actor_id!==admin.id))throw Error('Refusing to enrich: invalid enhancement marker.');
 return {seed,admin,courseIds,mark:mark[0]};
}
function answersFor(qs,right,offset){return qs.map((v,k)=>(k+offset)%qs.length<right?v.correct:(k+offset)%4===0?null:(v.correct+1)%v.options.length);}
async function enrichShowcase(store,{confirm}={}){
 assertConfirm(confirm);
 return store.tx(async q=>{
  const {seed,admin,courseIds,mark}=await scope(q);
  if(mark)return {status:'already-applied',counts:parse(mark.details_json).counts};
  const seedTime=Date.parse(seed.created_at);
  if(!Number.isFinite(seedTime)||seedTime>Date.now())throw Error('Invalid synthetic seed timestamp.');
  const rows=Object.fromEntries(order.map(t=>[t,[]]));
  const add=(table,row)=>rows[table].push(row);
  const audit=(actor,action,target,at,detail)=>{const id=randomUUID();add('nova_audit',{id,actor_id:actor,action,target_id:target,created_at:iso(at)});add('nova_audit_details',{audit_id:id,details_json:JSON.stringify({...detail,synthetic:true,dataset:'nova-showcase-v1',enhancement:'student-activity-v2'})});};
  for(const [ci,cid] of courseIds.entries()){
   const course=await q.one("SELECT id,title,status FROM nova_courses WHERE id=? AND status='published'",[cid]);
   const members=await q.all("SELECT u.id,u.username FROM nova_enrollments e JOIN nova_users u ON u.id=e.user_id WHERE e.course_id=? AND e.status='active' AND u.role='student' AND u.active=1 ORDER BY u.username",[cid]);
   if(!course||members.length<2||members.length>6||members.some(u=>!syntheticStudent.test(u.username)))throw Error('Refusing to enrich: unexpected non-showcase learner or course.');
   const teacher=await q.one("SELECT u.id FROM nova_teachers t JOIN nova_users u ON u.id=t.user_id WHERE t.course_id=? AND u.username='showcase-teacher' AND u.role='teacher' AND u.active=1",[cid]);
   const lessons=await q.all("SELECT l.id,l.published_version AS version,v.content_json,v.published_at,m.module_id FROM nova_lessons l JOIN nova_versions v ON v.lesson_id=l.id AND v.version=l.published_version JOIN nova_lesson_layout m ON m.lesson_id=l.id WHERE l.course_id=? AND l.status='published' ORDER BY l.position",[cid]);
   const diagnostic=await q.one("SELECT id,opens_at,questions_json,title FROM nova_exams WHERE course_id=? AND title LIKE 'آزمون تشخیصی | %' AND status='published'",[cid]);
   const mid=await q.one("SELECT id,opens_at FROM nova_exams WHERE course_id=? AND title LIKE 'میان‌ترم | %' AND status='published'",[cid]);
   if(!teacher||lessons.length<3||!diagnostic||!mid)throw Error('Refusing to enrich: expected base content is unavailable.');
   // Two earlier, ordinary released exams. The two decisive exams retain exactly
   // their old 40/60 weights, rankings and intentionally missing final scores.
   const bank=lessons.flatMap(l=>parse(l.content_json).quiz);
   const examTitles=['ارزیابی آغاز مسیر','سنجش مفهومی هفتگی'];
   for(let ei=0;ei<2;ei++){
    const eid=randomUUID(),opens=(ei===0?Date.parse(diagnostic.opens_at)-3*D:Date.parse(mid.opens_at)-2*D),closes=opens+D;
    if(opens<Date.parse(lessons[0].published_at)||closes>=seedTime)throw Error('Invalid enhancement assessment dates.');
    const qs=Array.from({length:8},(_,k)=>bank[(ei*5+k)%bank.length]);
    const title=examTitles[ei]+' | '+diagnostic.title.split(' | ').at(-1);
    if(await q.one('SELECT id FROM nova_exams WHERE course_id=? AND title=?',[cid,title]))continue;
    add('nova_exams',{id:eid,course_id:cid,title,questions_json:JSON.stringify(qs),opens_at:iso(opens),closes_at:iso(closes),duration_minutes:30,pass_score:70,status:'published',revision:1,created_by:teacher.id,created_at:iso(opens-H)});
    add('nova_exam_settings',{exam_id:eid,module_id:lessons[ei].module_id,show_results:1});
    audit(teacher.id,'exam.create',eid,opens-H,{courseId:cid,title,status:'published',revision:1});
    for(const [j,u] of members.entries()){
     const right=Math.max(2,Math.min(8,3+ei+(u.username==='showcase-student'?1:0)+(j%3)));
     const answers=answersFor(qs,right,j+ci),score=assessmentReview(qs,answers).percentage;
     const started=opens+(j+1)*20*MIN,submitted=started+18*MIN;
     add('nova_exam_attempts',{id:randomUUID(),exam_id:eid,user_id:u.id,started_at:iso(started),deadline:iso(started+30*MIN),answers_json:JSON.stringify(answers),score,submitted_at:iso(submitted)});
     audit(u.id,'exam.submit',eid,submitted,{courseId:cid,title,score});
    }
   }
   for(const [j,u] of members.entries()){
    // Two review sessions on published lesson content, without touching completion state.
    for(let k=0;k<2;k++){
     const l=lessons[(j+k)%lessons.length],doc=parse(l.content_json),at=seedTime-(k===0?3:1)*D+4*H-ci*H-j*20*MIN;
     if(at<=Date.parse(l.published_at))throw Error('Activity predates lesson publication.');
     const count=28+(j*5+ci*3+k*9)%21;
     for(let i=0;i<count;i++)add('nova_activity_events',{id:randomUUID(),user_id:u.id,lesson_id:l.id,version:l.version,accepted_seconds:15,created_at:iso(at+i*15000)});
     const sid=randomUUID(),sample=doc.blocks.find(b=>b.kind==='exercise'&&b.sampleAnswer)?.sampleAnswer||'پیوند مثال درس و مفهوم اصلی را توضیح دادم.';
     // Existing pending exercises are preserved; never duplicate an open review.
     const pending=k===1&&await q.one("SELECT p.id FROM nova_practice p LEFT JOIN nova_reviews r ON r.submission_id=p.id WHERE p.user_id=? AND p.lesson_id=? AND p.version=? AND r.submission_id IS NULL",[u.id,l.id,l.version]);
     if(!pending){
     add('nova_practice',{id:sid,user_id:u.id,lesson_id:l.id,version:l.version,code:sample,created_at:iso(at+12*MIN)});
     if(k===0)add('nova_reviews',{submission_id:sid,reviewer_id:teacher.id,grade:85+(j%3)*5,feedback:'تمرین مرور: استدلال روشن است؛ برای تثبیت، یک مثال تازه هم حل کنید.',revision:1,updated_at:iso(at+35*MIN)});
     else audit(u.id,'practice.submit',sid,at+12*MIN,{courseId:cid,lessonId:l.id,title:doc.title,status:'submitted'});
     }
     if(k===0){const answers=answersFor(doc.quiz,doc.quiz.length,j),score=assessmentReview(doc.quiz,answers).percentage;add('nova_attempts',{id:randomUUID(),user_id:u.id,lesson_id:l.id,version:l.version,answers_json:JSON.stringify(answers),score,created_at:iso(at+20*MIN)});}
     const pid=randomUUID(),done=k===0;
     const planTitle=(done?'مرور انجام‌شده':'برنامهٔ تمرین بعدی')+' | '+doc.title;
     if(await q.one('SELECT id FROM nova_planner WHERE user_id=? AND course_id=? AND title=?',[u.id,cid,planTitle]))continue;
     add('nova_planner',{id:pid,user_id:u.id,course_id:cid,title:planTitle,details:done?'مرور نکته‌ها، یک تمرین و بازبینی پاسخ‌ها':'مرور کارنامه و حل یک مثال تازه',kind:done?'study':'practice',starts_at:iso(done?at:seedTime+(ci+1)*D+j*H),ends_at:iso((done?at:seedTime+(ci+1)*D+j*H)+25*MIN),priority:done?'normal':'high',status:done?'done':'pending',revision:1,created_at:iso(at-2*H)});
     add('nova_planner_style',{plan_id:pid,color:done?'#4bb897':'#efb94e',position:100000});
    }
   }
  }
  const manifest={},counts={};
  for(const table of order){
   const list=rows[table];counts[table]=list.length;manifest[table]=[];
   for(const batch of chunks(list)){
    const cols=Object.keys(batch[0]),values=batch.flatMap(row=>cols.map(c=>row[c]));
    await q.run('INSERT INTO '+table+' ('+cols.join(',')+') VALUES '+batch.map(()=> '('+cols.map(()=>'?').join(',')+')').join(','),values);
    manifest[table].push(...batch.map(row=>({id:row[keys[table]],hash:hash(row)})));
   }
  }
  const marker=randomUUID();
  await q.run('INSERT INTO nova_audit VALUES(?,?,?,?,?)',[marker,admin.id,ACTION,courseIds[0],iso(Date.now())]);
  await q.run('INSERT INTO nova_audit_details VALUES(?,?)',[marker,JSON.stringify({synthetic:true,dataset:'nova-showcase-v1',counts,manifest})]);
  return {status:'applied',counts};
 });
}
async function rollbackShowcase(store,{confirm}={}){
 assertConfirm(confirm);
 return store.tx(async q=>{
  const {mark}=await scope(q);
  if(!mark)return {status:'already-absent'};
  const detail=parse(mark.details_json);
  if(detail.synthetic!==true||detail.dataset!=='nova-showcase-v1')throw Error('Invalid enhancement rollback marker.');
  // Check all rows before deleting anything. Changed/absent records or foreign-key
  // dependencies make the whole rollback fail; never erase subsequent user edits.
  for(const table of order){
   const list=detail.manifest[table];
   if(!Array.isArray(list))throw Error('Invalid rollback manifest.');
   for(const batch of chunks(list)){
    const ids=batch.map(r=>r.id),actual=await q.all('SELECT * FROM '+table+' WHERE '+keys[table]+' IN ('+ids.map(()=>'?').join(',')+')',ids);
    const expected=new Map(batch.map(x=>[x.id,x.hash]));
    if(actual.length!==batch.length||actual.some(row=>hash(row)!==expected.get(row[keys[table]])))throw Error('Rollback refused: an enhancement row was edited or is absent.');
   }
  }
  for(const table of [...order].reverse())for(const batch of chunks(detail.manifest[table])){
   const ids=batch.map(r=>r.id);await q.run('DELETE FROM '+table+' WHERE '+keys[table]+' IN ('+ids.map(()=>'?').join(',')+')',ids);
  }
  await q.run('DELETE FROM nova_audit_details WHERE audit_id=?',[mark.id]);
  await q.run('DELETE FROM nova_audit WHERE id=?',[mark.id]);
  return {status:'rolled-back',counts:detail.counts};
 });
}
async function main(){
 assertConfirm(process.env.NOVA_SHOWCASE_ENRICH_CONFIRM);
 if(!['apply','rollback'].includes(process.argv[2]))throw Error('Use apply or rollback.');
 const target=databaseTarget();
 if(target.url&&!target.showcaseActive)throw Error('Hosted enrichment requires active dedicated showcase mode; original database not touched.');
 const store=await openStore({filename:process.env.NOVA_LOCAL_DB||require('node:path').join(__dirname,'../data/nova-showcase.sqlite'),migrate:false});
 try{const action=process.argv[2]==='apply'?enrichShowcase:rollbackShowcase;console.log(JSON.stringify(await action(store,{confirm:CONFIRM}),null,2));}finally{await store.close();}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={enrichShowcase,rollbackShowcase,CONFIRM};
