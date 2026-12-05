'use strict';
const {randomUUID,createHash}=require('node:crypto');
const COURSE='3e8b503b-0718-4569-a051-b112506c0001',TITLE='نووا — مسیر نمایشی یادگیری پایتون';
const QA_THREAD='2f434502-1c40-44b7-bf5b-e268365160fb';
const testTitle=/^(?:QA\b|test\b|live.*(?:test|qa)|آزمایش|تست|بررسی فنی)/i;
async function candidates(q){
 const students=await q.all("SELECT t.id,t.title,t.user_id,t.course_id FROM nova_student_threads t JOIN nova_users u ON u.id=t.user_id WHERE u.username IN ('mehdi-student','mehdi-teacher','mehdi-admin')");
 const teachers=await q.all("SELECT t.id,t.title,t.user_id,t.course_id FROM nova_teacher_threads t JOIN nova_users u ON u.id=t.user_id WHERE u.username IN ('mehdi-student','mehdi-teacher','mehdi-admin')");
 return [...students.filter(t=>t.id===QA_THREAD||testTitle.test(t.title)).map(t=>({...t,kind:'student'})),...teachers.filter(t=>testTitle.test(t.title)).map(t=>({...t,kind:'teacher'}))];
}
async function cleanup(q,ids,fail){
 const allowed=await candidates(q);if(!Array.isArray(ids)||ids.length>100||ids.some(id=>!allowed.some(t=>t.id===id)))fail(400,'فقط شناسهٔ گفت‌وگوهای آزمایشی شناسایی‌شده مجاز است.');
 let jobs=0,threads=0;
 for(const t of allowed.filter(t=>ids.includes(t.id))){
  if(q.postgres)await q.one('SELECT id FROM nova_users WHERE id=? FOR UPDATE',[t.user_id]);
  const rows=await q.all('SELECT id,input_json,status FROM nova_ai_jobs WHERE user_id=? AND course_id=?',[t.user_id,t.course_id]);const own=rows.filter(j=>JSON.parse(j.input_json).threadId===t.id);
  if(own.some(j=>['queued','running'].includes(j.status)))fail(409,'پردازش آزمایشی هنوز فعال است؛ پس از اتمام پاک‌سازی کنید.');
  if(t.kind==='student'){
   const removedTurns=await q.all('SELECT created_at FROM nova_student_turns WHERE thread_id=?',[t.id]);
   await q.run('DELETE FROM nova_student_turns WHERE thread_id=?',[t.id]);
   const key=createHash('sha256').update('student-chat:'+t.user_id).digest('hex');const throttle=await q.one('SELECT failures,window_at FROM nova_throttles WHERE key_hash=?',[key]);
   if(throttle)await q.run('UPDATE nova_throttles SET failures=? WHERE key_hash=?',[Math.max(0,Number(throttle.failures)-removedTurns.filter(turn=>Date.parse(turn.created_at)>=Number(throttle.window_at)).length),key]);
   await q.run('DELETE FROM nova_student_threads WHERE id=?',[t.id]);
  }else{await q.run('DELETE FROM nova_teacher_messages WHERE thread_id=?',[t.id]);await q.run('DELETE FROM nova_teacher_threads WHERE id=?',[t.id]);}
  for(const j of own){await q.run('DELETE FROM nova_ai_jobs WHERE id=?',[j.id]);jobs++;}threads++;
 }
 return {threads,jobs};
}
async function prepare(q,u,fail){
 if(q.postgres)await q.one('SELECT id FROM nova_users WHERE id=? FOR UPDATE',[u.id]);
 if(q.postgres)await q.one('SELECT pg_advisory_xact_lock(hashtext(?)) AS locked',['nova-presentation-v1']);
 const existing=await q.one('SELECT id,title FROM nova_courses WHERE id=?',[COURSE]);if(existing){if(existing.title!==TITLE)fail(409,'شناسهٔ دورهٔ ارائه قبلاً استفاده شده است.');return {courseId:COURSE,alreadyPrepared:true};}
 const teacher=await q.one("SELECT id FROM nova_users WHERE username='mehdi-teacher' AND role='teacher' AND active=1")||await q.one("SELECT id FROM nova_users WHERE role='teacher' AND active=1 ORDER BY created_at LIMIT 1");
 const presenter=await q.one("SELECT id,name FROM nova_users WHERE username='mehdi-student' AND role='student' AND active=1")||await q.one("SELECT id,name FROM nova_users WHERE role='student' AND active=1 ORDER BY created_at LIMIT 1");
 if(!teacher||!presenter)fail(409,'یک دبیر و دانش‌آموز فعال برای ارائه لازم است.');
 const now=Date.now(),iso=ms=>new Date(ms).toISOString();
 await q.run('INSERT INTO nova_courses VALUES(?,?,?,?,?,?)',[COURSE,TITLE,'داده‌های این دوره، سوابق و فعالیت‌ها صریحاً نمایشی و برای ارائهٔ قابلیت‌های نووا هستند؛ کارنامهٔ واقعی دانش‌آموزان نیستند. مسیر: متغیر، شرط، حلقه، تابع و گزارش مطالعه.','published',u.id,iso(now-14*86400000)]);
 await q.run('INSERT INTO nova_teachers VALUES(?,?)',[COURSE,teacher.id]);
 const learners=[presenter];
 const password=await require('../passwords').hashPassword(randomUUID()+randomUUID());
 for(const [slug,name]of [['ava','آوا'],['armin','آرمین'],['sara','سارا'],['reza','رضا']]){
  const username='nova-presentation-'+slug;let user=await q.one('SELECT id,name FROM nova_users WHERE username=?',[username]);
  if(!user){user={id:randomUUID(),name:'دانش‌آموز نمایشی — '+name};await q.run('INSERT INTO nova_users VALUES(?,?,?,?,?,1,?)',[user.id,username,user.name,'student',password,iso(now-14*86400000)]);}learners.push(user);
 }
 for(const user of learners)await q.run('INSERT INTO nova_enrollments VALUES(?,?,?)',[COURSE,user.id,'active']);
 const lessons=require('./presentation-content').lessons,lids=[],modules=[randomUUID(),randomUUID()];for(let i=0;i<2;i++){await q.run('INSERT INTO nova_modules VALUES(?,?,?,?)',[modules[i],COURSE,['مبانی و تصمیم‌گیری','تکرار و ساخت برنامه'][i],i]);await q.run('INSERT INTO nova_module_details VALUES(?,?)',[modules[i],['متغیر، خروجی و منطق شرطی','حلقه، تابع و پروژهٔ گزارش مطالعه'][i]]);}
 for(let i=0;i<lessons.length;i++){
  const l=lessons[i],lid=randomUUID(),doc=require('./service').validateLesson({title:l.title,completion:{video:false,practice:true,quiz:true,gateNext:false},blocks:[{id:'goals',kind:'heading',title:'هدف یادگیری',body:l.title},{id:'concept',kind:'text',title:'درس‌نامه',body:l.body},{id:'code',kind:'code',title:'مثال قابل اجرا',body:l.code,description:'کد را اجرا کنید، یک ورودی را تغییر دهید و نتیجه را توضیح دهید.'},{id:'tip',kind:'note',title:'تمرین و خودارزیابی',body:l.task},{id:'summary',kind:'summary',title:'جمع‌بندی',body:l.body.split('。')[0]}],exercise:{prompt:l.task,starter:'# راه‌حل خود را اینجا بنویسید\n',sampleAnswer:l.solution,feedback:'گام‌های راه‌حل را توضیح بده و با دو ورودی بررسی کن.'},quiz:l.quiz,passScore:70},true);
  await q.run('INSERT INTO nova_lessons VALUES(?,?,?,?,1,1,?,?)',[lid,COURSE,i,JSON.stringify(doc),'published',teacher.id]);await q.run('INSERT INTO nova_versions VALUES(?,?,?,?,?)',[lid,1,JSON.stringify(doc),teacher.id,iso(now-(13-i*2)*86400000)]);lids.push(lid);await q.run('INSERT INTO nova_lesson_layout VALUES(?,?)',[lid,modules[Math.floor(i/2)]]);
  for(let n=0;n<learners.length;n++){
   const user=learners[n],done=i<Math.max(1,4-n),at=iso(now-(12-i*2-n)*86400000),answers=l.quiz.map((question,k)=>k===(i+n)%3&&n>0&&!done?(question.correct+1)%question.options.length:question.correct),score=Math.round(100*answers.filter((a,k)=>a===l.quiz[k].correct).length/l.quiz.length);
   await q.run('INSERT INTO nova_attempts VALUES(?,?,?,?,?,?,?)',[randomUUID(),user.id,lid,1,JSON.stringify(answers),score,at]);
   await q.run('INSERT INTO nova_progress VALUES(?,?,?,?,?,?)',[user.id,lid,1,0,done?at:null,at]);
   const pid=randomUUID();await q.run('INSERT INTO nova_practice VALUES(?,?,?,?,?,?)',[pid,user.id,lid,1,l.solution,at]);await q.run('INSERT INTO nova_reviews VALUES(?,?,?,?,?,?)',[pid,teacher.id,score,'ارزیابی نمایشی: راه‌حل خوانا است؛ برای حالت‌های مرزی نیز آزمایش بنویسید.',1,at]);
   const events=Array.from({length:40+n*4+i*3},(_,d)=>[randomUUID(),user.id,lid,1,15,iso(Date.parse(at)+d*15000)]);await q.run('INSERT INTO nova_activity_events VALUES '+events.map(()=>'(?,?,?,?,?,?)').join(','),events.flat());
  }
 }
 const questions=lessons.flatMap(l=>l.quiz).slice(0,8);
 for(let e=0;e<3;e++){
  const eid=randomUUID(),past=e<2,open=now-(past?10-e*5:1)*86400000,close=past?open+86400000:now+7*86400000;
  await q.run('INSERT INTO nova_exams VALUES(?,?,?,?,?,?,?,?,?,1,?,?)',[eid,COURSE,['آزمون تشخیصی نمایشی','ارزیابی میان‌مسیر نمایشی','آزمون زندهٔ ارائه — پایتون'][e],JSON.stringify(questions),iso(open),iso(close),30,70,'published',teacher.id,iso(now-14*86400000)]);await q.run('INSERT INTO nova_exam_settings VALUES(?,?,1)',[eid,modules[Math.min(e,1)]]);
  if(past)for(let n=0;n<learners.length;n++){
   const answers=questions.map((v,k)=>k>=questions.length-(n+2-e)?(k%2?null:(v.correct+1)%v.options.length):v.correct),review=require('./assessment-review').assessmentReview(questions,answers),at=open+600000;
   await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),eid,learners[n].id,iso(at),iso(at+1800000),JSON.stringify(answers),Math.round(review.percentage),iso(at+900000)]);
  }
 }
 for(const user of [presenter,teacher])for(let i=0;i<3;i++)await q.run('INSERT INTO nova_planner VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[randomUUID(),user.id,COURSE,['مرور متغیر و شرط','تمرین حلقه و رفع اشکال','آمادگی آزمون ارائه'][i],'برنامهٔ نمایشی؛ قابل ویرایش از برنامه‌ریز شخصی.','study',iso(now+(i+1)*86400000),iso(now+(i+1)*86400000+2700000),'normal','pending',1,iso(now)]);
 const source=randomUUID();await q.run('INSERT INTO nova_ai_sources VALUES(?,?,?,?,?,?,?,?)',[source,COURSE,teacher.id,'درس‌نامهٔ نمایشی مبانی پایتون',lessons.map(l=>l.title+'\n'+l.body).join('\n\n'),'approved',JSON.stringify({accepted:true,feedback:'محتوای ثابت بازبینی‌شده برای ارائه، نیازمند بررسی مدرس در صورت تغییر.'}),iso(now)]);await q.run('INSERT INTO nova_ai_visibility VALUES(?,1)',[source]);
 return {courseId:COURSE,lessons:4,exams:3,learners:learners.length,synthetic:true};
}
async function presentationRoutes(c){const {q,u,route,req,data,send,res,fail,audit}=c;if(route!=='/admin/presentation')return null;if(u.role!=='admin')fail(403,'فقط مدیر');
 if(req.method==='GET')return send(res,200,{courseId:COURSE,prepared:!!await q.one('SELECT id FROM nova_courses WHERE id=?',[COURSE]),testChats:await candidates(q)});
 if(req.method!=='POST')fail(405,'روش مجاز نیست.');let result;if(data.action==='prepare')result=await prepare(q,u,fail);else if(data.action==='history')result=await require('./presentation-history').refreshHistory(q,u,fail);else if(data.action==='cleanup')result=await cleanup(q,data.threadIds,fail);else fail(400,'عملیات نامعتبر');await audit(q,u,'presentation.'+data.action,COURSE);return send(res,200,result);
}
module.exports={presentationRoutes,prepare,cleanup,COURSE};
