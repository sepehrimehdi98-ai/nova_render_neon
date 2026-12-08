import {useEffect,useState} from 'react';
import {ArrowDownRight,ArrowUpRight,Minus,TrendingUp} from 'lucide-react';
import {api,fa,type Row} from '../src/live/api';
import {useResource} from '../src/live/shared';
import './course-league.css';

export function ProgressChangeValue({change}:{change?:Row|null}){
 if(!change)return <p className="nleague-empty">برای مقایسه، دو نتیجهٔ منتشرشده از آزمون‌های مهم همین دوره لازم است.</p>;
 const delta=Number(change.delta),Icon=delta>0?ArrowUpRight:delta<0?ArrowDownRight:Minus;
 return <div className="nleague-delta-value"><div className={'nleague-delta-number '+(delta>0?'up':delta<0?'down':'same')}><Icon size={20} aria-hidden="true"/><strong>{delta>0?'افزایش ':delta<0?'کاهش ':''}{fa(Math.abs(delta))} واحد درصد</strong></div><div className="nleague-delta-exams">
  <span title={change.previous.title}>{change.previous.title}<b>{fa(change.previous.score)}٪</b></span>
  <span title={change.latest.title}>{change.latest.title}<b>{fa(change.latest.score)}٪</b></span>
 </div></div>;
}
export default function StudentDashboardChange(){
 const courses=useResource('/courses'),[selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('course')||'');
 const list:Row[]=courses.data?.courses||[];
 const course=list.find(c=>c.id===selected)||list[0];
 return <section className="nleague nleague-dashboard" dir="rtl" aria-label="تغییر پیشرفت در آزمون‌های مهم">
  <div className="nleague-card"><div className="nleague-dashboard-head"><h2><TrendingUp size={21}/>تغییر پیشرفت</h2>{course&&<select aria-label="دورهٔ تغییر پیشرفت" value={course.id} onChange={e=>setSelected(e.target.value)}>{list.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>}</div>
  {courses.loading?<p role="status">در حال دریافت دوره‌ها…</p>:courses.error?<p role="alert">{courses.error} <button type="button" onClick={courses.reload}>تلاش دوباره</button></p>:course?<CourseChange key={course.id} course={course.id}/>:<p className="nleague-empty">هنوز در دوره‌ای ثبت‌نام نکرده‌اید.</p>}</div>
 </section>;
}
function CourseChange({course}:{course:string}){
 const [data,setData]=useState<Row|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{const c=new AbortController();setError('');api('/courses/'+encodeURIComponent(course)+'/my-progress?days=90&examScope=important',undefined,c.signal).then(result=>{if(!c.signal.aborted)setData(result)}).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[course,retry]);
 return <>{error?<p role="alert">{error} <button onClick={()=>setRetry(i=>i+1)}>تلاش دوباره</button></p>:data?<ProgressChangeValue change={data.change}/>:<p role="status">در حال دریافت نمره‌ها…</p>}
 <a className="nleague-exams-link" href={'/progress?course='+encodeURIComponent(course)}>جزئیات پیشرفت همین دوره</a></>;
}
