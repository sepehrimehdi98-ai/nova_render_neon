'use strict';
const {createHash}=require('node:crypto');
const DAY=86400000;
function stableId(key){const h=createHash('sha256').update('nova-presentation-history-v1:'+key).digest('hex');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');}
// Add only to the explicitly synthetic course and four synthetic learners.
// Deterministic IDs make a repeated refresh safe without replacing existing records.
async function refreshHistory(q,u,fail,now=Date.now()){
 const {COURSE}=require('./presentation');
 if(q.postgres)await q.one('SELECT pg_advisory_xact_lock(hashtext(?)) AS locked',['nova-presentation-history-v1']);
 const course=await q.one('SELECT id,title FROM nova_courses WHERE id=?',[COURSE]);
 if(course?.title!=='نووا — مسیر نمایشی یادگیری پایتون')fail(409,'ابتدا دورهٔ نمایشی را آماده کنید.');
 const students=await q.all("SELECT u.id,u.username FROM nova_users u JOIN nova_enrollments e ON e.user_id=u.id WHERE e.course_id=? AND e.status='active' AND u.username IN ('nova-presentation-ava','nova-presentation-armin','nova-presentation-sara','nova-presentation-reza') ORDER BY u.username",[COURSE]);
 const lessons=await q.all("SELECT id,published_version FROM nova_lessons WHERE course_id=? AND status='published' ORDER BY position,id LIMIT 4",[COURSE]);
 if(students.length!==4||!lessons.length)fail(409,'اعضای نمایشی یا درس‌های منتشرشده کامل نیستند.');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 const anchor=Date.parse(today+'T00:00:00+03:30'),rows=[];
 const first=new Date(anchor-30*DAY).toISOString();
 await q.run('UPDATE nova_courses SET created_at=? WHERE id=? AND created_at>?',[first,COURSE,first]);
 for(const lesson of lessons)await q.run('UPDATE nova_versions SET published_at=? WHERE lesson_id=? AND version=? AND published_at>?',[first,lesson.id,lesson.published_version,first]);
 for(let n=0;n<students.length;n++)for(let age=29;age>=0;age--){
  const day=anchor-age*DAY,serial=Math.floor(day/DAY),date=new Date(day).toISOString();
  if(age>0&&(serial+n)%6===0)continue;
  const lesson=lessons[(serial+n)%lessons.length],ticks=36+((serial*7+n*11)%49),start=Math.min(day+9*3600000,now-ticks*15000);
  for(let tick=0;tick<ticks;tick++)rows.push([stableId(students[n].id+':'+date+':'+tick),students[n].id,lesson.id,lesson.published_version,15,new Date(start+tick*15000).toISOString()]);
 }
 for(let i=0;i<rows.length;i+=200){const batch=rows.slice(i,i+200);await q.run('INSERT INTO nova_activity_events VALUES '+batch.map(()=>'(?,?,?,?,?,?)').join(',')+' ON CONFLICT(id) DO NOTHING',batch.flat());}
 const content=require('./presentation-content').lessons,questions=content.flatMap(l=>l.quiz).slice(0,8),examIds=[];
 for(let e=0;e<4;e++){
  const weekday=new Date(anchor+12*3600000).getUTCDay(),day=anchor-((weekday||7)+(3-e)*7)*DAY,opened=day+9*3600000,closed=opened+3600000,eid=stableId('exam:'+new Date(day).toISOString());examIds.push(eid);
  await q.run('INSERT INTO nova_exams VALUES(?,?,?,?,?,?,?,?,?,1,?,?) ON CONFLICT(id) DO NOTHING',[eid,COURSE,'ارزیابی روند پیشرفت نمایشی — هفتهٔ '+(e+1),JSON.stringify(questions),new Date(opened).toISOString(),new Date(closed).toISOString(),30,70,'published',u.id,new Date(opened-DAY).toISOString()]);
  await q.run('INSERT INTO nova_exam_settings VALUES(?,?,1) ON CONFLICT(exam_id) DO NOTHING',[eid,null]);
  for(let n=0;n<students.length;n++){
   const correctCount=Math.min(8,2+e+(n%3)),answers=questions.map((v,k)=>k<correctCount?v.correct:k===7?null:(v.correct+1)%v.options.length),review=require('./assessment-review').assessmentReview(questions,answers),at=new Date(opened+60000).toISOString();
   await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',[stableId(eid+':'+students[n].id),eid,students[n].id,at,new Date(opened+1860000).toISOString(),JSON.stringify(answers),Math.round(review.percentage),new Date(opened+1260000).toISOString()]);
  }
 }
 return {courseId:COURSE,synthetic:true,learners:students.length,days:30,from:new Date(anchor-29*DAY).toISOString(),through:new Date(now).toISOString(),activitySamples:rows.length,historicalExams:examIds.length,attempts:examIds.length*students.length};
}
module.exports={refreshHistory};
