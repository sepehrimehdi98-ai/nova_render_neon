'use strict';
const concepts=[
 ['کدام عملگر برای انتساب است؟',['=','=='],0],
 ['نتیجهٔ ۲ + ۳ چیست؟',['۴','۵'],1],
 ['کدام نوع برای True است؟',['bool','str'],0],
 ['کدام تابع طول فهرست را می‌دهد؟',['sum','len'],1],
 ['print برای چه کاری است؟',['نمایش خروجی','دریافت ورودی'],0],
 ['عدد ۳ با ۴ برابر است؟',['بله','خیر'],1],
 ['کدام نمونه یک فهرست است؟',['[1, 2]','(1, 2)'],0],
 ['اندیس اولین عنصر فهرست چیست؟',['۱','۰'],1],
 ['برای تکرار روی فهرست از چه ساختاری استفاده می‌شود؟',['for','return'],0],
 ['کدام تابع مقدار را از کاربر می‌گیرد؟',['print','input'],1]
];
const questions=concepts.map(([prompt,options,correct])=>({prompt,options,correct,points:1,explanation:'انتخاب درست: '+options[correct]}));
const lesson={title:'درس نمونهٔ آزمایش مسیر پیشرفت',completion:{video:false,practice:false,quiz:false},blocks:[{id:'sample',kind:'text',body:'این داده فقط برای اجرای آزمون آزمایشی است.'}],exercise:{prompt:'یک مثال بزنید'},quiz:[{prompt:'آماده‌اید؟',options:['بله','خیر'],correct:0}]};
const payload=(title,weight,showResults=true)=>({title,questions,important:weight!=null,...(weight!=null?{leagueWeight:weight}:{}),showResults,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:30,passScore:70,status:'published'});
const answersFor=count=>questions.map((q,i)=>i<count?q.correct:i===9?null:1-q.correct);
async function sampleCourses(call,store,{leaveFinalOpen=false}={}){
 const users=(await call('admin','/users')).users,teacher=users.find(u=>u.role==='teacher'),student=users.find(u=>u.role==='student');
 const second=(await call('admin','/users',{username:'incomplete_league_qa',name:'عضو با کارنامه ناقص',role:'student',password:'isolated-league-test-2026!'},201)).id;
 async function makeCourse(title){const cid=(await call('admin','/courses',{title},201)).id;for(const userId of [teacher.id,student.id,second])await call('admin','/courses/'+cid+'/members',{userId,active:true});const lessonId=(await call('teacher','/courses/'+cid+'/lessons',lesson,201)).id;await call('teacher','/lessons/'+lessonId+'/publish',{draftRev:1});await call('admin','/courses/'+cid+'/status',{status:'published'});return cid}
 const python=await makeCourse('نمونه: پایتون مقدماتی'),logic=await makeCourse('نمونه: منطق برنامه‌نویسی');
 const hidden=(await call('admin','/courses',{title:'دورهٔ خارج از دسترسی'},201)).id;
 async function exam(cid,title,count,weight,opts={}){
  const eid=(await call('teacher','/courses/'+cid+'/exams',payload(title,weight,opts.showResults),201)).id;
  await call('student','/exams/'+eid+'/start',{});const submitted=await call('student','/exams/'+eid+'/submit',{answers:answersFor(count),revision:0});
  if(!opts.open)await store.tx(q=>q.run('UPDATE nova_exams SET closes_at=? WHERE id=?',[new Date(Date.now()-10000+opts.order*1000).toISOString(),eid]));
  return {eid,submitted};
 }
 const practice=await exam(python,'تمرین کلاسی',7,null,{order:1});
 const mid=await exam(python,'میان‌ترم',8,40,{order:2});
 const final=await exam(python,'پایان‌ترم',9,60,{open:leaveFinalOpen,order:3});
 const other=await exam(logic,'آزمون تعیین‌کنندهٔ منطق',6,100,{order:1});
 return {python,logic,hidden,practice,mid,final,other,student,second};
}
module.exports={sampleCourses,payload};
