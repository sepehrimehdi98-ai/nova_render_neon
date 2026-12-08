'use strict';

const {createHash}=require('node:crypto');
const {COURSE}=require('./presentation');
const ACTION='presentation.starter-plans.20261208';
const fixtures=new Set(['nova-presentation-ava','nova-presentation-armin','nova-presentation-sara','nova-presentation-reza']);
const DAY=86400000,HOUR=3600000,MINUTE=60000;
const id=s=>createHash('sha256').update(ACTION+':'+s).digest('hex').slice(0,32).replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
const plans=[
 [['مرور متغیرها و شرط‌ها','یک مثال با دو ورودی بساز و پیش از اجرا خروجی را حدس بزن.','study',20],['تمرین حلقه و فهرست','روی یک فهرست از نمره‌ها حلقه بزن و فقط مقادیر بالاتر از ۱۵ را نمایش بده.','practice',25],['آمادگی آزمون تابع‌ها','یک تابع کوچک بنویس و آن را با ورودی معمول و ورودی خالی امتحان کن.','practice',30]],
 [['مرور ورودی و خروجی پایتون','یک برنامهٔ کوتاه برای گرفتن دو مقدار و نمایش نتیجه بنویس.','study',20],['تمرین تصمیم‌گیری با شرط','با سه ورودی متفاوت، هر سه شاخهٔ یک شرط را امتحان کن.','practice',25],['جمع‌بندی حلقه و تابع','یک تمرین سادهٔ جمع مقادیر را به‌صورت تابع بنویس و مرحله‌ها را توضیح بده.','practice',30]],
];
const iso=ms=>new Date(ms).toISOString();
async function seedPresentationStarterPlans(q,now=Date.now()){
 if(q.postgres)await q.one('SELECT pg_advisory_xact_lock(hashtext(?)) AS locked',[ACTION]);
 const initial=await q.one('SELECT title,description,status,created_by FROM nova_courses WHERE id=?',[COURSE]);
 if(initial?.title!=='نووا — مسیر نمایشی یادگیری پایتون'||initial.status!=='published'||!initial.description.includes('کارنامهٔ واقعی دانش‌آموزان نیستند'))return {status:'not_presentation_course'};
 const auditId=id('audit');
 if(await q.one('SELECT id FROM nova_audit WHERE id=? AND target_id=?',[auditId,COURSE]))return {status:'already_seeded'};
 const members=await q.all("SELECT u.id,u.username FROM nova_enrollments n JOIN nova_users u ON u.id=n.user_id WHERE n.course_id=? AND n.status='active' AND u.active=1 AND u.role='student'",[COURSE]);
 const knownFixtures=members.filter(u=>fixtures.has(u.username)),real=members.filter(u=>!fixtures.has(u.username));
 const mehdi=real.find(u=>u.username==='mehdi-student');
 if(knownFixtures.length!==4||real.length!==2||!mehdi)return {status:'identity_not_verified',eligible:real.length};
 const cohort=[mehdi,real.find(u=>u.id!==mehdi.id)],today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)),startOfDay=Date.parse(today+'T00:00:00+03:30');
 const classEvents=await q.all('SELECT starts_at,ends_at FROM nova_class_events WHERE course_id=? AND ends_at>?',[COURSE,iso(now)]);
 const exams=await q.all("SELECT opens_at AS starts_at,closes_at AS ends_at FROM nova_exams WHERE course_id=? AND status='published' AND closes_at>?",[COURSE,iso(now)]);
 const records=[];
 for(const [index,u] of cohort.entries()){
  const personal=await q.all("SELECT starts_at,ends_at FROM nova_planner WHERE user_id=? AND status='pending' AND ends_at>?",[u.id,iso(now)]);
  const busy=[...classEvents,...exams,...personal].map(e=>[Date.parse(e.starts_at),Date.parse(e.ends_at)]);
  let lastDay=0;
  for(const [i,[title,details,kind,minutes]] of plans[index].entries()){
   let chosen;
   for(let day=Math.max(1,lastDay+1);day<=9&&!chosen;day++)for(const hour of [17,18,19,16]){
    const from=startOfDay+day*DAY+hour*HOUR,to=from+minutes*MINUTE;
    if(!busy.some(([a,b])=>from<b&&to>a)){chosen={day,from,to};break;}
   }
   if(!chosen)return {status:'no_conflict_free_slots'};
   lastDay=chosen.day;
   records.push([id('plan:'+u.id+':'+i),u.id,COURSE,title,details,kind,iso(chosen.from),iso(chosen.to),'normal','pending',1,iso(now)]);
  }
 }
 for(const values of records)await q.run('INSERT INTO nova_planner VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',values);
 await q.run('INSERT INTO nova_audit VALUES(?,?,?,?,?)',[auditId,initial.created_by,ACTION,COURSE,iso(now)]);
 const counts={accounts:cohort.length,plans:records.length};
 await q.run('INSERT INTO nova_audit_details VALUES(?,?)',[auditId,JSON.stringify(counts)]);
 return {status:'seeded',...counts};
}
// The starter-plan seed already bound one specific account to cohort position 2.
async function hasSecondPresentationIdentity(q,u){
 const planIds=[0,1,2].map(i=>id('plan:'+u.id+':'+i));
 return Boolean(await q.one(`SELECT p.id FROM nova_planner p
  JOIN nova_enrollments n ON n.user_id=p.user_id AND n.course_id=p.course_id AND n.status='active'
  JOIN nova_audit a ON a.id=? AND a.target_id=p.course_id AND a.action=?
  WHERE p.course_id=? AND p.user_id=? AND ((p.id=? AND p.title=?) OR (p.id=? AND p.title=?) OR (p.id=? AND p.title=?)) LIMIT 1`,
 [id('audit'),ACTION,COURSE,u.id,...planIds.flatMap((planId,i)=>[planId,plans[1][i][0]])]));
}
module.exports={seedPresentationStarterPlans,hasSecondPresentationIdentity};
