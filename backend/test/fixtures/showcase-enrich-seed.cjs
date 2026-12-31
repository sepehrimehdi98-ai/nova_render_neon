'use strict';
// Dedicated, empty database only. Never truncates, deletes or updates production rows.
const {randomUUID}=require('node:crypto');
const {schema}=require('../../lib/platform/store');
const {hashPassword}=require('../../lib/passwords');
const {validateLesson}=require('../../lib/platform/service');
const {assessmentReview}=require('../../lib/platform/assessment-review');
const {courses}=require('./showcase-enrich-content.cjs');
const D=86400000,H=3600000,MIN=60000,iso=t=>new Date(t).toISOString();
const nameList=['آرین رضایی','آوا رستمی','سامان نیک‌پور','مهسا کیانی','نیکان احمدی','سارا امینی'];
const rows=(q,table,items)=>items.reduce(async(prev,row)=>{await prev;await q.run('INSERT INTO '+table+' VALUES('+row.map(()=>'?').join(',')+')',row);},Promise.resolve());
// Test-only placeholder media: this fixture verifies data integrity, not decoding.
function mediaFile(name,max=6000000){return Buffer.from('local test asset:'+name).toString('base64');}
function studentAnswers(questions,right,offset){return questions.map((v,k)=>(k+offset)%questions.length<right?v.correct:(k+offset)%4===0?null:(v.correct+1)%v.options.length);}
function grade(questions,answers){return Math.round(assessmentReview(questions,answers).percentage);}
async function seedShowcase(store,{passwords,now=Date.now(),confirm}={}){
 if(confirm!=='empty-showcase-database')throw Error('Explicit empty-showcase-database confirmation required.');
 const roles=['admin','teacher','student','student2'];
 if(!passwords||roles.some(k=>typeof passwords[k]!=='string'||passwords[k].length<16)||new Set(roles.map(k=>passwords[k])).size!==roles.length)throw Error('Four distinct demo passwords of at least 16 characters are required.');
 const hashes=Object.fromEntries(await Promise.all(roles.map(async r=>[r,await hashPassword(passwords[r])])));
 const hidden=await hashPassword(randomUUID()+randomUUID());
 const anchor=now-20*D,counts={courses:0,lessons:0,exams:0,learners:6,submittedExams:0,quizAttempts:0,practice:0,completed:0,activityEvents:0,classes:0,planner:0,auditEvents:0,media:0,tickets:0};
 return store.tx(async q=>{
  if(q.postgres)await q.one('SELECT pg_advisory_xact_lock(hashtext(?)) AS locked',['nova-independent-showcase-v1']);
  const names=[...schema.matchAll(/CREATE TABLE IF NOT EXISTS (nova_\w+)\(/g)].map(m=>m[1]);for(const table of names){const count=await q.one('SELECT COUNT(*) AS n FROM '+table);if(Number(count.n))throw Error('Database is not empty. Refusing to modify existing records.');}
  const admin={id:randomUUID(),username:'showcase-admin',name:'مدیر مرکز آموزشی نوا',role:'admin',hash:hashes.admin},teacher={id:randomUUID(),username:'showcase-teacher',name:'دبیر نوا',role:'teacher',hash:hashes.teacher};
  const learners=nameList.map((name,i)=>({id:randomUUID(),username:i===0?'showcase-student':i===1?'showcase-student2':'showcase-learner-'+(i+1),name,role:'student',hash:i===0?hashes.student:i===1?hashes.student2:hidden}));
  const instructors=['مریم فرهمند','علی آذری','نگار کریمی'].map((name,i)=>({id:randomUUID(),username:'showcase-instructor-'+(i+1),name,role:'teacher',hash:hidden}));
  for(const [i,u]of [admin,teacher,...instructors,...learners].entries()){await q.run('INSERT INTO nova_users VALUES(?,?,?,?,?,1,?)',[u.id,u.username,u.name,u.role,u.hash,iso(anchor)]);await q.run('INSERT INTO nova_profiles VALUES(?,?)',[u.id,i%8+1]);}
  const audit=async(actor,action,target,at,detail={})=>{const aid=randomUUID();await q.run('INSERT INTO nova_audit VALUES(?,?,?,?,?)',[aid,actor,action,target,iso(at)]);await q.run('INSERT INTO nova_audit_details VALUES(?,?)',[aid,JSON.stringify({...detail,synthetic:true,dataset:'nova-showcase-v1'})]);counts.auditEvents++;};
  const courseIds=[],lessonIds=[],examIds=[];
  for(const [ci,c]of courses.entries()){
   const cid=randomUUID(),primary=instructors[ci],courseCreated=anchor+ci*H;courseIds.push(cid);counts.courses++;
   await q.run('INSERT INTO nova_courses VALUES(?,?,?,?,?,?)',[cid,c.title,c.description+' | داده‌های این محیط برای ارائهٔ قابلیت‌ها هستند.', 'published',admin.id,iso(courseCreated)]);
   const cover=mediaFile(c.key+'.jpg',48000);
   await q.run('INSERT INTO nova_course_settings VALUES(?,?,1)',[cid,JSON.stringify({brief:c.brief,subject:c.subject,level:'intermediate',durationHours:12,startsOn:iso(anchor).slice(0,10),endsOn:iso(now+12*D).slice(0,10),cover:'data:image/jpeg;base64,'+cover,primaryTeacherId:primary.id,access:'full-assigned-course'})]);
   await q.run('INSERT INTO nova_course_revisions VALUES(?,1)',[cid]);
   await q.run('INSERT INTO nova_teachers VALUES(?,?)',[cid,teacher.id]);await q.run('INSERT INTO nova_teachers VALUES(?,?)',[cid,primary.id]);
   // Distinct roster: two presenter learners always present, four peers vary by course.
   const roster=learners.filter((_,i)=>i!==2+(ci%4));
   for(const u of roster)await q.run('INSERT INTO nova_enrollments VALUES(?,?,?)',[cid,u.id,'active']);
   await audit(admin.id,'course.create',cid,courseCreated,{courseId:cid,title:c.title,status:'published'});
   const modules=c.modules.map(()=>randomUUID());for(const [i,m]of modules.entries()){await q.run('INSERT INTO nova_modules VALUES(?,?,?,?)',[m,cid,c.modules[i],i]);await q.run('INSERT INTO nova_module_details VALUES(?,?)',[m,'درس‌ها و فعالیت‌های ارزیابی '+c.modules[i]]);}
   const img=randomUUID(),vid=randomUUID();
   await q.run('INSERT INTO nova_media VALUES(?,?,?,?,?,?,?,?,?)',[img,cid,primary.id,'تصویر آموزشی '+c.lessons[0].title,'image/jpeg',cover,'approved','',iso(courseCreated)]);
   await q.run('INSERT INTO nova_media VALUES(?,?,?,?,?,?,?,?,?)',[vid,cid,primary.id,'ویدیوی توضیحی '+c.lessons[0].title,'video/mp4',mediaFile(c.key+'.mp4'),'approved','',iso(courseCreated)]);
   counts.media+=2;let audio=null;if(c.key==='physics'){audio=randomUUID();await q.run('INSERT INTO nova_media VALUES(?,?,?,?,?,?,?,?,?)',[audio,cid,primary.id,'توضیح صوتی کوتاه تبخیر','audio/mpeg',mediaFile('evaporation.mp3'),'ready','صدای تولیدشده برای نمایش',iso(courseCreated)]);counts.media++;}
   const lids=[];
   for(const [li,l]of c.lessons.entries()){
    const lid=randomUUID(),publishedAt=anchor+(li+1)*D+ci*H;lessonIds.push(lid);lids.push(lid);counts.lessons++;
    const blocks=[{id:'title',kind:'heading',title:'هدف یادگیری',body:l.title},{id:'concept',kind:'text',title:'درس‌نامه',body:l.concept},...(li===0?[{id:'visual',kind:'image',title:'نمای تصویری مفهوم',body:'تصویر آموزشی اختصاصی دوره',imageUrl:'/api/platform/files/'+img},{id:'video',kind:'video',title:'توضیح تصویری',body:'پویانمایی آموزشی کوتاه',sourceUrl:'/api/platform/files/'+vid}]:[]),...(audio&&li===c.lessons.length-1?[{id:'audio',kind:'audio',title:'توضیح صوتی',body:'تعریف کوتاه تبخیر',sourceUrl:'/api/platform/files/'+audio}]:[]),{id:'example',kind:'explanation',title:'مثال کاربردی',body:l.example},{id:'note',kind:'note',title:'نکتهٔ مهم',body:l.note},{id:'activity',kind:'exercise',title:'تمرین تعاملی',body:l.task,starter:'',sampleAnswer:l.answer,feedback:'پاسخ خود را با مفهوم درس مقایسه کنید.'},...l.quiz.map((v,i)=>({id:'quiz-'+i,kind:'mcq',title:'سؤال '+(i+1),body:v.prompt,options:v.options,correct:v.correct,explanation:v.explanation})),{id:'summary',kind:'summary',title:'جمع‌بندی درس',body:l.summary}];
    const doc=validateLesson({title:l.title,cover:{kind:'element',element:ci===2?'book':'science',color:c.color},metadata:{summary:l.summary,keywords:c.subject,difficulty:'intermediate',durationMinutes:18+li*5},completion:{video:li===0,practice:true,quiz:true,gateNext:false},blocks,exercise:{prompt:l.task,starter:''},quiz:l.quiz,passScore:70},true);
    await q.run('INSERT INTO nova_lessons VALUES(?,?,?,?,1,1,?,?)',[lid,cid,li,JSON.stringify(doc),'published',primary.id]);await q.run('INSERT INTO nova_versions VALUES(?,?,?,?,?)',[lid,1,JSON.stringify(doc),primary.id,iso(publishedAt)]);await q.run('INSERT INTO nova_lesson_layout VALUES(?,?)',[lid,modules[li<1?0:1]]);
    await audit(primary.id,'lesson.create',lid,publishedAt-2*H,{courseId:cid,title:l.title,status:'draft'});await audit(primary.id,'lesson.publish',lid,publishedAt,{courseId:cid,title:l.title,status:'published',publishedVersion:1,blocks:blocks.reduce((a,b)=>({...a,[b.kind]:(a[b.kind]||0)+1}),{})});
    for(const [j,u]of roster.entries()){
     const complete=li<1+(j+ci+1)%c.lessons.length, attempted=complete||((j+li)%3!==0),when=publishedAt+(2+j)*H+(li+1)*MIN,answers=studentAnswers(doc.quiz,complete?3+(j+li)%2:2,(j+li)%4);
     if(!attempted)continue;
     const score=grade(doc.quiz,answers);
     await q.run('INSERT INTO nova_attempts VALUES(?,?,?,?,?,?,?)',[randomUUID(),u.id,lid,1,JSON.stringify(answers),score,iso(when)]);counts.quizAttempts++;
     const sid=randomUUID();await q.run('INSERT INTO nova_practice VALUES(?,?,?,?,?,?)',[sid,u.id,lid,1,complete?l.answer:'پاسخ اولیه؛ نیازمند مرور بیشتر.',iso(when-10*MIN)]);await q.run('INSERT INTO nova_lesson_block_responses VALUES(?,?,?,?,?)',[u.id,lid,1,'activity',sid]);await q.run('INSERT INTO nova_reviews VALUES(?,?,?,?,?,?)',[sid,primary.id,score,complete?'مفهوم به‌درستی توضیح داده شده است.':'دلیل پاسخ را با مثال درس دوباره بررسی کنید.',1,iso(when+MIN)]);counts.practice++;
     await q.run('INSERT INTO nova_progress VALUES(?,?,?,?,?,?)',[u.id,lid,1,li===0?1:0,complete?iso(when+2*MIN):null,iso(when+2*MIN)]);
     if(complete){counts.completed++;await audit(u.id,'lesson.complete',lid,when+2*MIN,{courseId:cid,title:l.title});}
    }
   }
   const banks=c.lessons.flatMap(l=>l.quiz),titles=['آزمون تشخیصی','میان‌ترم','پایان‌ترم','آزمون زندهٔ ارائه','آزمون مرور و تثبیت'],days=[-12,-8,-3,-1,3],weight=[0,40,60,0,0];
   for(let ei=0;ei<5;ei++){
    const eid=randomUUID(),opens=now+days[ei]*D,closes=ei===3?now+7*D:opens+D,quest=Array.from({length:8},(_,k)=>banks[(ei*4+k)%banks.length]);examIds.push(eid);counts.exams++;
    await q.run('INSERT INTO nova_exams VALUES(?,?,?,?,?,?,?,?,?,1,?,?)',[eid,cid,titles[ei]+' | '+c.subject,JSON.stringify(quest),iso(opens),iso(closes),30,70,'published',teacher.id,iso(courseCreated+2*D)]);
    await q.run('INSERT INTO nova_exam_settings VALUES(?,?,1)',[eid,modules[ei===0?0:1]]);if(weight[ei])await q.run('INSERT INTO nova_exam_league VALUES(?,?)',[eid,weight[ei]]);
    await audit(teacher.id,'exam.create',eid,courseCreated+2*D+ei*MIN,{courseId:cid,title:titles[ei]+' | '+c.subject,status:'published',revision:1});
    if(ei<3)for(const [j,u]of roster.entries()){
     if(ei===2&&j===roster.length-1)continue; // one authentic absence, not zero
     const right=Math.min(8,Math.max(3,4+ei+(j===0?(ci===1?2:1):j===1?(ci===2?-1:0):j===2?2:-1))),answers=studentAnswers(quest,right,j),started=opens+(j+1)*10*MIN,submitted=started+18*MIN;
     const score=grade(quest,answers);await q.run('INSERT INTO nova_exam_attempts VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),eid,u.id,iso(started),iso(started+30*MIN),JSON.stringify(answers),score,iso(submitted)]);counts.submittedExams++;
     await audit(u.id,'exam.submit',eid,submitted,{courseId:cid,title:titles[ei]+' | '+c.subject,score});
    }
   }
   const events=[];
   for(const [j,u]of roster.entries())for(let age=1;age<=16;age++){if((age+j+ci)%6===0)continue;const li=(age+j)%lids.length,lid=lids[li],publishedAt=anchor+(li+1)*D+ci*H,start=Math.max(now-age*D-(ci+1)*H-j*5*MIN,publishedAt+H);for(let i=0;i<28+(age*7+j*11+ci*3)%48;i++)events.push([randomUUID(),u.id,lid,1,15,iso(start+i*15000)]);}
   for(let i=0;i<events.length;i+=200){const batch=events.slice(i,i+200);await q.run('INSERT INTO nova_activity_events VALUES '+batch.map(()=>'(?,?,?,?,?,?)').join(','),batch.flat());}counts.activityEvents+=events.length;
   for(let i=0;i<3;i++){const start=now+(i+1)*D+ci*H;await q.run('INSERT INTO nova_class_events VALUES(?,?,?,?,?,?,?,?,?)',[randomUUID(),cid,['مرور مفاهیم و رفع اشکال','کارگاه تمرین و حل مسئله','جلسهٔ جمع‌بندی'][i]+' | '+c.subject,'class',iso(start),iso(start+H),null,lids[i%lids.length],primary.id]);counts.classes++;}
   for(const [j,u]of [teacher,learners[0],learners[1]].entries())for(let i=0;i<2;i++){const start=now+(i+1)*D+(ci+j)*H;await q.run('INSERT INTO nova_planner VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[randomUUID(),u.id,cid,['مرور درس‌نامه','آمادگی آزمون'][i]+' | '+c.subject,'تمرین مفهومی و بررسی نکته‌ها','study',iso(start),iso(start+45*MIN),'normal','pending',1,iso(now)]);counts.planner++;}
   const source=randomUUID(),body=c.lessons.map(l=>l.title+'\n'+l.concept+'\n'+l.example+'\n'+l.summary).join('\n\n');
   await q.run('INSERT INTO nova_ai_sources VALUES(?,?,?,?,?,?,?,?)',[source,cid,primary.id,'منبع آموزشی '+c.subject,body,'approved',JSON.stringify({accepted:true,feedback:'محتوای اختصاصی دورهٔ نمایشی، بازبینی‌شده.'}),iso(courseCreated)]);await q.run('INSERT INTO nova_ai_visibility VALUES(?,1)',[source]);await q.run('INSERT INTO nova_library VALUES(?,?,?,?,?,?)',[randomUUID(),cid,'راهنمای مرور '+c.subject,body,primary.id,iso(courseCreated)]);
   const ticket=randomUUID(),t=now-(ci+1)*D;await q.run('INSERT INTO nova_tickets VALUES(?,?,?,?,?,?,?,?,?,?,?)',[ticket,teacher.id,cid,'هماهنگی جلسات و مرور '+c.subject,'education','normal','open',admin.id,iso(t),iso(t+H),2]);await q.run('INSERT INTO nova_ticket_messages VALUES(?,?,?,?,?,?)',[randomUUID(),ticket,teacher.id,'برای جلسهٔ بعد، مرور نقاط ضعف آزمون میان‌ترم پیشنهاد می‌شود.',0,iso(t)]);await q.run('INSERT INTO nova_ticket_messages VALUES(?,?,?,?,?,?)',[randomUUID(),ticket,admin.id,'جلسهٔ رفع اشکال در تقویم دوره قرار گرفت.',0,iso(t+H)]);counts.tickets++;await audit(teacher.id,'ticket.create',ticket,t,{courseId:cid,title:'هماهنگی جلسات '+c.subject,status:'open'});await audit(admin.id,'ticket.reply',ticket,t+H,{courseId:cid,title:'هماهنگی جلسات '+c.subject});
  }
  await audit(admin.id,'showcase.seed',courseIds[0],now,{counts,description:'ایجاد محیط اختصاصی ارائه با داده‌های مصنوعی؛ نه سوابق واقعی.'});
  return {counts,courseIds,lessonIds,examIds,usernames:{admin:admin.username,teacher:teacher.username,student:learners[0].username,student2:learners[1].username}};
 });
}
module.exports={seedShowcase};
