import {useId,useState} from 'react';
import {ArrowDownRight,ArrowLeft,ArrowUpRight,BarChart3,ChevronDown,Clock3,ListChecks,Minus,TrendingUp,Trophy} from 'lucide-react';
import {fa,type Row} from '../src/live/api';
import {useResource} from '../src/live/shared';
import './course-league.css';
import './student-course-report.css';
import './home-progress-overview.css';
import {presentationCourse,reportPreviewRequested,studentReportHref,studentReportPath} from './student-report-mode';

export function ProgressChangeValue({change}:{change?:Row|null}){
 if(!change)return <p className="nleague-empty">برای مقایسه، دو نتیجهٔ منتشرشده از آزمون‌های مهم همین دوره لازم است.</p>;
 const delta=Number(change.delta),Icon=delta>0?ArrowUpRight:delta<0?ArrowDownRight:Minus;
 return <div className="nleague-delta-value"><div className={'nleague-delta-number '+(delta>0?'up':delta<0?'down':'same')}><Icon size={20} aria-hidden="true"/><strong>{delta>0?'افزایش ':delta<0?'کاهش ':''}{fa(Math.abs(delta))} واحد درصد</strong></div><div className="nleague-delta-exams">
  <span title={change.previous.title}>{change.previous.title}<b>{fa(change.previous.score)}٪</b></span>
  <span title={change.latest.title}>{change.latest.title}<b>{fa(change.latest.score)}٪</b></span>
 </div></div>;
}
function visibleDuration(raw:unknown){
 const seconds=Number(raw)||0;
 if(seconds&&seconds<60)return fa(seconds)+' ثانیه';
 const mins=Math.floor(seconds/60),h=Math.floor(mins/60),m=mins%60;
 return h?fa(h)+' ساعت'+(m?' و '+fa(m)+' دقیقه':''):fa(mins)+' دقیقه';
}
export default function StudentDashboardChange({previewAvailable=false}:{previewAvailable?:boolean}){
 const courses=useResource('/courses'),[selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('course')||''),[previewIntent,setPreviewIntent]=useState(reportPreviewRequested);
 const list:Row[]=courses.data?.courses||[];
 const course=list.find(c=>c.id===selected)||list[0],preview=previewIntent&&course?.id===presentationCourse;
 return <section className="nleague nleague-dashboard report-home-preview nova-home-progress" dir="rtl" aria-label="تغییر پیشرفت در آزمون‌های مهم">
  <header className="nhp-heading">
   <div className="nhp-heading-content"><span className="nhp-heading-icon"><TrendingUp size={24} aria-hidden="true"/></span><h2>خلاصهٔ عملکرد</h2></div>
   {course&&<div className="nhp-picker"><label htmlFor="nhp-course">دوره</label><div><select id="nhp-course" aria-label="دورهٔ تغییر پیشرفت" value={course.id} onChange={e=>{setSelected(e.target.value);if(previewIntent&&e.target.value!==presentationCourse)setPreviewIntent(false)}}>{list.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></div></div>}
  </header>

  {preview&&<button className="nhp-original" type="button" onClick={()=>{setPreviewIntent(false);const u=new URL(location.href);u.searchParams.delete('reportPreview');history.replaceState(null,'',u)}}>بازگشت به گزارش اصلی</button>}
  {courses.loading?<p role="status">در حال دریافت دوره‌ها…</p>:courses.error?<p role="alert">{courses.error} <button type="button" onClick={courses.reload}>تلاش دوباره</button></p>:course?<CourseChange key={course.id+':'+preview} course={course.id} preview={preview} canPreview={previewAvailable&&course.id===presentationCourse}/>:<p className="nleague-empty">هنوز در دوره‌ای ثبت‌نام نکرده‌اید.</p>}
 </section>;
}
const examDay=new Intl.DateTimeFormat('fa-IR',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Tehran'});
type HomeMark={id:string;title:string;score:number;submitted_at?:string;important?:boolean};
function HomeTrend({marks,change}:{marks:HomeMark[];change?:Row|null}){
 const series=marks.slice(-6);
 const points=series.map((m,i)=>({x:series.length===1?238:26+i*428/(series.length-1),y:99-m.score*.8}));
 const stroke=points.map(({x,y},i)=>`${i?'L':'M'} ${x} ${y}`).join(' ');
 const delta=change?Number(change.delta):null;
 return <section className="nhp-panel nhp-trend" aria-label="روند نمره‌های آزمون‌های مهم">
  <div className="nhp-panel-head"><span className="nhp-tile-icon" data-tone="violet"><BarChart3 size={18} aria-hidden="true"/></span><div><h3>روند نمره‌ها</h3><span>آزمون‌های مهم همین دوره</span></div>{delta!==null&&<strong className={'nhp-delta '+(delta<0?'negative':'')} dir="rtl">{delta>0?'↑ ':delta<0?'↓ ':''}{fa(Math.abs(delta))} واحد درصد</strong>}</div>
  {series.length?<>
  <svg className="nhp-spark" viewBox="0 0 480 106" aria-label={series.map(m=>m.title+'، '+fa(m.score)+'٪').join('؛ ')} role="img">
   <defs><linearGradient id="nhp-score-shade" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#a380e1" stopOpacity=".34"/><stop offset="1" stopColor="#a380e1" stopOpacity=".03"/></linearGradient></defs>
   {[19,39,59,79,99].map(y=><path key={y} d={`M 13 ${y} H 467`} stroke="#e9e2f5" strokeDasharray="4 5"/>)}
   {series.length>1&&<><path d={stroke+` L ${points.at(-1)!.x} 99 H 26 Z`} fill="url(#nhp-score-shade)"/><path d={stroke} fill="none" stroke="#794abb" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/></>}
   {points.map(({x,y},i)=><circle key={series[i].id} cx={x} cy={y} r={i===points.length-1?6:4.5} fill={i===points.length-1?'#794abb':'white'} stroke="#794abb" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/>)}
  </svg>
  <div className="nhp-trend-captions"><span>{series.length>1?<>{series[0].title} <b>{fa(series[0].score)}٪</b></>:'یک نتیجهٔ منتشرشده'}</span><strong>{series.at(-1)!.title} <b>{fa(series.at(-1)!.score)}٪</b></strong></div>
  </>:<p className="nhp-empty">با انتشار اولین نتیجهٔ مهم، روند نمره‌ها اینجا دیده می‌شود.</p>}
 </section>
}
function scoreOutOf20(value:number){return fa(Math.round(value*2)/10)}
function formattedMarkDate(raw?:string){const d=raw?new Date(raw):null;return d&&Number.isFinite(+d)?examDay.format(d):''}
function examResultHref(course:string,id:string){return '/exams?course='+encodeURIComponent(course)+'&exam='+encodeURIComponent(id)}
function AllExamResults({marks,preview,course,loading,error,reload,reportHref}:{marks:HomeMark[];preview:boolean;course:string;loading:boolean;error:string;reload:()=>void;reportHref:string}){
 const [expanded,setExpanded]=useState(false),listId=useId();
 const visible=expanded?marks:marks.slice(0,3);
 return <section className="nhp-panel nhp-results" aria-label="نتایج آزمون‌ها">
  <div className="nhp-panel-head"><span className="nhp-tile-icon" data-tone="blue"><ListChecks size={17} aria-hidden="true"/></span><h3>نتایج آزمون‌ها</h3>{!loading&&!error&&marks.length>0&&<small className="nhp-result-count">{fa(marks.length)} نتیجه</small>}</div>
  {loading?<p className="nhp-empty" role="status">در حال دریافت نتایج…</p>:error?<p role="alert" className="nhp-empty">{error} <button type="button" onClick={reload}>تلاش دوباره</button></p>:marks.length?<ul id={listId} className="nhp-result-list">{visible.map(mark=>{
   const date=formattedMarkDate(mark.submitted_at);
   const body=<><span className="nhp-ordinary-name"><strong>{mark.title}</strong>{mark.important&&<b className="nhp-important">مهم</b>}{date&&<small>{date}</small>}</span><span className="nhp-ordinary-score"><b>{scoreOutOf20(mark.score)}</b><small>از ۲۰</small></span></>;
   const href=preview?(mark.important?reportHref+'#report-exams':null):examResultHref(course,mark.id);
   return <li key={mark.id}>{href?<a href={href} aria-label={'مشاهدهٔ نتیجهٔ '+mark.title}>{body}<ArrowLeft size={14} aria-hidden="true"/></a>:<div>{body}</div>}</li>;
  })}</ul>:<p className="nhp-empty">هنوز نتیجه‌ای منتشر نشده است.</p>}
  {marks.length>3&&!loading&&!error&&<button className="nhp-ordinary-link" type="button" aria-expanded={expanded} aria-controls={listId} onClick={()=>setExpanded(on=>!on)}>{expanded?'نمایش کمتر':'نمایش همهٔ نتیجه‌ها'} <ChevronDown size={14} aria-hidden="true"/></button>}
 </section>
}
function CourseChange({course,preview,canPreview}:{course:string;preview:boolean;canPreview:boolean}){
 const r=useResource(studentReportPath(course,90,preview)),league=useResource(preview?'':'/courses/'+encodeURIComponent(course)+'/league');
 const allExams=useResource(preview?'':'/courses/'+encodeURIComponent(course)+'/exams');
 const data=r.data?.courseId===course&&Boolean(r.data.previewMode)===preview?r.data:null;
 const board=preview?data?.league:league.data?.courseId===course?league.data:null, own=board?.own;
 const marks:HomeMark[]=(data?.selected?.results??[]).filter((m:Row)=>m.score!=null&&Number.isFinite(Number(m.score))).map((m:Row)=>({id:m.id,title:m.title,score:Number(m.score),submitted_at:m.submitted_at})).sort((a:HomeMark,b:HomeMark)=>(a.submitted_at??'').localeCompare(b.submitted_at??''));
 const source:Row[]=preview?[...marks.map(m=>({...m,important:true})),...(data?.ordinaryResults??[])]:allExams.data?.exams??[];
 const resultRows:HomeMark[]=source.filter(e=>e.score!=null&&Number.isFinite(Number(e.score))&&e.submitted_at).map(e=>({id:e.id,title:e.title,score:Number(e.score),submitted_at:e.submitted_at,important:Boolean(e.important)}))
  .sort((a,b)=>(b.submitted_at??'').localeCompare(a.submitted_at??''));
 const reportHref=studentReportHref(course,preview)+'&progressDays=90';
 const metrics=[
  {label:'میانگین آزمون مهم',value:data?.selected?.average==null?'—':fa(Math.round(Number(data.selected.average)/5*10)/10)+' از ۲۰',icon:TrendingUp,tone:'violet'},
  {label:'زمان در درس‌ها',value:visibleDuration(data?.selected?.activity),icon:Clock3,tone:'green'},
  {label:'رتبهٔ لیگ دوره',value:own?.rank==null?'—':fa(own.rank)+' از '+fa(board.ranked),icon:Trophy,tone:'amber'},
 ];
 return <div className="nhp-body">
  {r.error?<p role="alert">{r.error} <button type="button" onClick={r.reload}>تلاش دوباره</button></p>:data?<>
  <div className="nhp-panels">
   <AllExamResults marks={resultRows} preview={preview} course={course} loading={!preview&&allExams.loading} error={allExams.error} reload={allExams.reload} reportHref={reportHref}/>
   <HomeTrend marks={marks} change={data.change}/>
  </div>
  <div className="nhp-metrics">{metrics.map(({label,value,icon:Icon,tone})=><div key={label} className="nhp-metric"><span className="nhp-tile-icon" data-tone={tone}><Icon size={16} aria-hidden="true"/></span><div><span>{label}</span><strong>{value}</strong></div></div>)}</div>
  <footer className="nhp-footer"><span>نمودار: ۹۰ روز اخیر</span><a href={reportHref}>مشاهدهٔ گزارش کامل همین دوره <ArrowLeft size={16} aria-hidden="true"/></a></footer>
  {canPreview&&!preview&&<a className="nhp-preview-link" href={'/?course='+encodeURIComponent(course)+'&reportPreview=1'}>پیش‌نمایش مهدی</a>}
  </>:<p role="status">در حال دریافت پیشرفت…</p>}
 </div>;
}
