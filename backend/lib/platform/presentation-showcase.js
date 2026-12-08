'use strict';

const {createHash}=require('node:crypto');
const {COURSE}=require('./presentation');
const {assessmentReview}=require('./assessment-review');
const {lessons:content}=require('./presentation-content');
const DAY=86400000, HOUR=3600000;
const key='presentation.showcase.20261208';
const id=s=>{const h=createHash('sha256').update(key+':'+s).digest('hex').slice(0,32);return h.replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5')};
const iso=ms=>new Date(ms).toISOString();
const handles=['nova-presentation-ava','nova-presentation-armin','nova-presentation-sara','nova-presentation-reza'];

async function seedPresentationShowcase(q,now=Date.now()){
 if(q.postgres)await q.one('SELECT pg_advisory_xact_lock(hashtext(?)) AS locked',[key]);
 const course=await q.one('SELECT title,description,status,created_by FROM nova_courses WHERE id=?',[COURSE]);
 if(course?.title!=='نووا — مسیر نمایشی یادگیری پایتون'||course.status!=='published'||!course.description.includes('کارنامهٔ واقعی دانش‌آموزان نیستند'))return {status:'not_presentation_course'};
 const auditId=id('audit');
 if(await q.one('SELECT id FROM nova_audit WHERE id=? AND target_id=?',[auditId,COURSE]))return {status:'already_seeded'};
 const members=await q.all("SELECT u.id FROM nova_enrollments n JOIN nova_users u ON u.id=n.user_id WHERE n.course_id=? AND n.status='active' AND u.role='student' AND u.active=1 AND u.username IN (?,?,?,?) ORDER BY u.username",[COURSE,...handles]);
 const lessons=await q.all("SELECT id,published_version FROM nova_lessons WHERE course_id=? AND status='published' ORDER BY position,id LIMIT 4",[COURSE]);
 if(members.length!==handles.length||!lessons.length)return {status:'not_ready'};
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 const at=Date.parse(today+'T16:30:00+03:30');
 const questionBank=content.flatMap(l=>l.quiz);
 const exams=[
  {title:'ارزیابی متغیرها و شرط',day:-9,important:40,questions:questionBank.slice(0,8)},
  {title:'ارزیابی حلقه‌ها و تابع‌ها',day:-2,important:60,questions:questionBank.slice(-8)},
  {title:'آزمون کاربرد حلقه‌ها',day:2,questions:questionBank.slice(4,12)},
  {title:'آزمون تابع‌ها و ورودی‌ها',day:5,questions:questionBank.slice(-8)},
  {title:'آزمون جمع‌بندی مبانی پایتون',day:8,questions:questionBank.slice(0,10)},
 ];
 for(const [i,e] of exams.entries()){
  const eid=id('exam:'+i),opens=at+e.day*DAY,closes=opens+2*HOUR;
  await q.run('INSERT INTO nova_exams VALUES(?,?,?,?,?,?,?,?,?,1,?,?)',[eid,COURSE,e.title,JSON.stringify(e.questions),iso(opens),iso(closes),30,70,'published',course.created_by,iso(now)]);
  await q.run('INSERT INTO nova_exam_settings VALUES(?,?,1)',[eid,null]);
  if(!e.important)continue;
  await q.run('INSERT INTO nova_exam_league VALUES(?,?)',[eid,e.important]);
  for(const [j,m] of members.entries()){
   const right=[[4,7,5,3],[6,7,8,5]][i][j],total=e.questions.length;
   const answers=e.questions.map((v,k)=>(k+j+i)%total<right?v.correct:(k+j)%5===0?null:(v.correct+1)%v.options.length);
   const score=Math.round(assessmentReview(e.questions,answers).percentage),started=opens+(5+j*3)*60000;
   await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?)',[id('attempt:'+eid+':'+m.id),eid,m.id,iso(started),iso(started+30*60000),JSON.stringify(answers),score,iso(started+19*60000)]);
  }
 }
 const classes=[['مرور شرط‌ها و تمرین کلاسی',1],['کارگاه حلقه‌ها و فهرست‌ها',4],['رفع اشکال توابع و جمع‌بندی',7]];
 for(const [i,[title,day]] of classes.entries()){
  const starts=at+day*DAY;
  await q.run('INSERT INTO nova_class_events VALUES(?,?,?,?,?,?,?,?,?)',[id('class:'+i),COURSE,title,'class',iso(starts),iso(starts+HOUR),null,lessons[i%lessons.length].id,course.created_by]);
 }
 const rows=[];
 for(const [j,m] of members.entries())for(let age=1;age<=12;age++){
  if((age+j)%6===0)continue;
  const lesson=lessons[(j+age)%lessons.length],start=at-age*DAY+(j-2)*HOUR;
  for(let i=0;i<32+(age*7+j*11)%44;i++)rows.push([id('activity:'+m.id+':'+age+':'+i),m.id,lesson.id,lesson.published_version,15,iso(start+i*15000)]);
 }
 for(let i=0;i<rows.length;i+=200){const batch=rows.slice(i,i+200);await q.run('INSERT INTO nova_activity_events VALUES '+batch.map(()=>'(?,?,?,?,?,?)').join(','),batch.flat());}
 const counts={learners:members.length,activityEvents:rows.length,markedExams:2,upcomingExams:3,classes:classes.length,submittedAttempts:members.length*2};
 await q.run('INSERT INTO nova_audit VALUES(?,?,?,?,?)',[auditId,course.created_by,key,COURSE,iso(now)]);
 await q.run('INSERT INTO nova_audit_details VALUES(?,?)',[auditId,JSON.stringify(counts)]);
 return {status:'seeded',...counts};
}
module.exports={seedPresentationShowcase};
