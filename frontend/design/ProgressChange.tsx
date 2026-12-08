import {useState} from 'react';
import {ArrowDownRight,ArrowUpRight,BookOpen,Clock3,Minus,TrendingUp,Trophy} from 'lucide-react';
import {fa,type Row} from '../src/live/api';
import {useResource} from '../src/live/shared';
import './course-league.css';
import './student-course-report.css';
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
 return <section className="nleague nleague-dashboard report-home-preview" dir="rtl" aria-label="تغییر پیشرفت در آزمون‌های مهم">
  <header className="report-home-heading">
   <div><span className="student-report-eyebrow"><BookOpen size={16}/>پیشرفت من</span><h2>خلاصهٔ گزارش عملکرد</h2>{course&&<p>{course.title} <span>· ۹۰ روز گذشته</span></p>}</div>
   {course&&<label>دوره<select aria-label="دورهٔ تغییر پیشرفت" value={course.id} onChange={e=>{setSelected(e.target.value);if(previewIntent&&e.target.value!==presentationCourse)setPreviewIntent(false)}}>{list.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
  </header>
  {!preview&&previewAvailable&&course?.id===presentationCourse&&<div className="student-report-preview-notice"><span>برای دیدن طرح با داده‌های آزمایشی:</span><a href={'/?course='+encodeURIComponent(course.id)+'&reportPreview=1'}>باز کردن پیش‌نمایش مهدی</a></div>}
  {preview&&<div className="student-report-preview-notice"><strong>حالت آزمایشی</strong><span>این اعداد جزو کارنامهٔ واقعی نیستند.</span><button type="button" onClick={()=>{setPreviewIntent(false);const u=new URL(location.href);u.searchParams.delete('reportPreview');history.replaceState(null,'',u)}}>نمایش داده‌های واقعی</button></div>}
  {courses.loading?<p role="status">در حال دریافت دوره‌ها…</p>:courses.error?<p role="alert">{courses.error} <button type="button" onClick={courses.reload}>تلاش دوباره</button></p>:course?<CourseChange key={course.id+':'+preview} course={course.id} preview={preview}/>:<p className="nleague-empty">هنوز در دوره‌ای ثبت‌نام نکرده‌اید.</p>}
 </section>;
}
function CourseChange({course,preview}:{course:string;preview:boolean}){
 const r=useResource(studentReportPath(course,90,preview)),league=useResource(preview?'':'/courses/'+encodeURIComponent(course)+'/league');
 const data=r.data?.courseId===course&&Boolean(r.data.previewMode)===preview?r.data:null;
 const board=preview?data?.league:league.data?.courseId===course?league.data:null, own=board?.own;
 const metrics=data?[
  {label:'میانگین آزمون‌های مهم',value:data.selected?.average==null?'—':fa(Math.round(Number(data.selected.average)/5*10)/10)+' از ۲۰',icon:TrendingUp,tone:'violet'},
  {label:'زمان ثبت‌شده در درس‌ها',value:visibleDuration(data.selected?.activity),icon:Clock3,tone:'green'},
  {label:'رتبهٔ لیگ دوره',value:own?.rank==null?'—':fa(own.rank)+' از '+fa(board.ranked),icon:Trophy,tone:'amber'},
 ]:[];
 return <div className="report-home-body">{r.error?<p role="alert">{r.error} <button onClick={r.reload}>تلاش دوباره</button></p>:data?<><div className="student-report-kpis">{metrics.map(({label,value,icon:Icon,tone})=><div key={label} className={'report-kpi '+tone}><Icon size={17} aria-hidden="true"/><div><span>{label}</span><strong>{value}</strong></div></div>)}</div><div className="report-home-change"><ProgressChangeValue change={data.change}/></div></>:<p role="status">در حال دریافت پیشرفت…</p>}
  {(!preview||data)&&<a className="nleague-exams-link" href={studentReportHref(course,preview)+'&progressDays=90'}>مشاهدهٔ گزارش کامل همین دوره</a>}
 </div>;
}
