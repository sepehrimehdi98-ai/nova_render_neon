'use strict';
const {assessmentReview}=require('./assessment-review');
const {COURSE}=require('./presentation');
const {hasSecondPresentationIdentity}=require('./presentation-starter-plans');
const {rankRows,studentStandings}=require('./course-league');

async function studentReportProfile(q,u){
 if(u.role!=='student')return null;
 if(u.username==='mehdi-student')return 'original';
 return await hasSecondPresentationIdentity(q,u)?'second':null;
}

const questions=[
 ['کدام عملگر برای انتساب استفاده می‌شود؟',['=','=='],0],
 ['نوع مقدار True چیست؟',['str','bool'],1],
 ['حاصل ۲ + ۳ چیست؟',['۵','۶'],0],
 ['کدام تابع طول فهرست را می‌دهد؟',['sum','len'],1],
 ['برای نمایش خروجی از چه تابعی استفاده می‌شود؟',['print','input'],0],
 ['کدام ساختار یک فهرست پایتون است؟',['(1, 2)','[1, 2]'],1],
 ['اندیس اولین عنصر چیست؟',['۰','۱'],0],
 ['برای پیمایش روی فهرست از کدام ساختار استفاده می‌شود؟',['return','for'],1],
 ['خروجی len([3, 4]) چیست؟',['۲','۴'],0],
 ['برای دریافت ورودی از کاربر از چه تابعی استفاده می‌شود؟',['print','input'],1],
].map(([prompt,options,correct])=>({prompt,options,correct,points:1,explanation:'پاسخ درست: '+options[correct]}));

function buildPreview(course,name,days,now=Date.now(),second=false){
 const iso=back=>new Date(now-back*86400000).toISOString();
 const groups=[
  {id:'preview-variables',title:'آزمون متغیرها',score:60,weight:10,back:14},
  {id:'preview-conditions',title:'آزمون شرط‌ها',score:70,weight:15,back:9},
  {id:'preview-midterm',title:'میان‌ترم',score:80,weight:40,back:5},
  {id:'preview-final',title:'پایان‌ترم',score:90,weight:35,back:2},
 ];
 const cohort=[
  [88,81,91,94,83,91,86],
  [75,82,84,86,87,79,78],
  [73,71,77,82,68,76,71],
  [70,80,80,90,88,84,79],
 ];
 // The same fictional cohort feeds the comparison chart and the weighted league.
 const classAverage=i=>cohort.reduce((sum,marks)=>sum+marks[i],0)/cohort.length;
 if(second)groups.forEach((g,i)=>{g.score=cohort[3][i];g.classAverage=classAverage(i)});
 const visible=groups.filter(x=>days==='all'||x.back<=days);
 const results=visible.map(g=>({id:g.id,title:g.title,score:g.score,...(second?{classAverage:g.classAverage}:{}),submitted_at:iso(g.back)}));
 const previewExams=Object.fromEntries(visible.map(g=>{
  const answers=questions.map((q,i)=>i<g.score/10?q.correct:i===9?null:1-q.correct);
  const review=assessmentReview(questions,answers),{items,...summary}=review;
  return [g.id,{exam:{id:g.id,title:g.title,courseId:course.id,courseTitle:course.title,totalPoints:10,passScore:70,important:true,leagueWeight:g.weight,leagueShare:g.weight},attempt:{score:g.score,submittedAt:iso(g.back)},review,summary}];
 }));
 const ordinaryResults=[
  {id:'preview-functions',title:'توابع و ورودی‌ها',score:85,back:1},
  {id:'preview-loop-practice',title:'تمرین کلاسی حلقه‌ها',score:95,back:4},
  {id:'preview-strings',title:'رشته‌ها و متدها',score:75,back:7},
 ].map((x,i)=>second?{...x,score:cohort[3][i+4],classAverage:classAverage(i+4)}:x).filter(x=>days==='all'||x.back<=days).map(({back,...x})=>({...x,submitted_at:iso(back)}));
 const daily=(second?[21,36,28,42,33,19,44,31,48,26,38]:[15,25,31,18,42,27,37,48,33]).map((m,i)=>{const back=(second?13:10)-i;return {day:iso(back).slice(0,10),seconds:m*60,back}}).filter(d=>days==='all'||d.back<=days).map(({day,seconds})=>({day,seconds}));
 const [previous,latest]=results.slice(-2);
 const change=previous&&latest?{previous,latest,delta:latest.score-previous.score}:null;
 let league={courseId:course.id,courseTitle:course.title,state:'released',ranked:4,own:{rank:3,score:80,completed:4},standings:[
  {position:1,rank:1,label:'رقیب 9DD0',self:false,score:94},{position:2,rank:2,label:'رقیب 34D5',self:false,score:90},{position:3,rank:3,label:'شما',self:true,score:80,medal:'bronze'},
 ]};
 if(second){
  const members=cohort.map((_,i)=>({id:'comparison-'+i,name:i===3?name:'رقیب '+i}));
  const attempts=members.flatMap((member,i)=>groups.map((g,j)=>({user_id:member.id,exam_id:g.id,score:cohort[i][j],submitted_at:iso(g.back)})));
  const rows=rankRows(members,groups,attempts),viewer=members[3].id;
  const {rank,score,completed}=rows.find(row=>row.id===viewer);
  league={...league,ranked:rows.length,own:{rank,score,completed},standings:studentStandings(rows,viewer,course.id)};
 }
 return {previewMode:true,comparisonAvailable:second,courseId:course.id,courseTitle:course.title,days,since:days==='all'?null:iso(days),generatedAt:iso(0),change,league,previewExams,ordinaryResults,
  selected:{name,results,daily,average:results.length?results.reduce((a,b)=>a+b.score,0)/results.length:null,lessons:second?4:1,completed:second?3:1,activity:daily.reduce((a,b)=>a+b.seconds,0),recorded:{exercises:second?(days===7?4:8):3,quizzes:second?(days===7?2:5):2,exams:results.length+ordinaryResults.length}},
  activityDefinition:'مدت‌زمان نمایش‌داده‌شده مربوط به مطالعهٔ درس‌هاست.'};
}
async function studentReportPreview(c,cid){
 const {q,u,req,url,fail,send,res}=c;
 const profile=req.method==='GET'&&cid===COURSE?await studentReportProfile(q,u):null;
 if(!profile)fail(403,'پیش‌نمایش آزمایشی برای این حساب یا دوره فعال نیست.');
 if(url.searchParams.has('student'))fail(400,'شناسهٔ دانش‌آموز پذیرفته نمی‌شود.');
 const raw=url.searchParams.get('days')||'30',days=raw==='all'?'all':Number(raw);
 if(days!=='all'&&![7,30,90].includes(days))fail(400,'بازه زمانی معتبر نیست.');
 const course=await q.one('SELECT id,title,status FROM nova_courses WHERE id=?',[cid]);
 if(course?.status!=='published'||course.title!=='نووا — مسیر نمایشی یادگیری پایتون')fail(403,'پیش‌نمایش آزمایشی برای این دوره فعال نیست.');
 res.setHeader('Cache-Control','private, no-store');return send(res,200,buildPreview(course,u.name,days,Date.now(),profile==='second'));
}
module.exports={studentReportPreview,studentReportProfile};
