import {useState} from 'react';
import {ClipboardCheck} from 'lucide-react';
import {fa,type Row} from '../src/live/api';
import {useResource} from '../src/live/shared';
import ExamOutcome from '../src/live/ExamOutcome';

export default function MarkedExamAnalysis({course,exams,student=false,since,previewExams}:{course:string;exams:Row[];student?:boolean;since?:string;previewExams?:Record<string,Row>}){
 const options=student?exams.filter(e=>e.score!==null&&e.score!==undefined):exams;
 const [chosen,setChosen]=useState('');
 const selected=options.find(e=>e.id===chosen)||options.at(-1);
 return <section className="nleague-card marked-analysis" aria-label="تحلیل آزمون‌های مهم" dir="rtl">
  <header className="nleague-dashboard-head"><h2><ClipboardCheck size={19}/>تحلیل آزمون‌های مهم</h2>
  {selected&&<label>آزمون <select aria-label="آزمون مهم برای مشاهدهٔ تحلیل" value={selected.id} onChange={e=>setChosen(e.target.value)}>{options.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select></label>}</header>
  {!selected?<p className="nleague-empty">هنوز نتیجهٔ آزمون مهمی برای نمایش در این بازه وجود ندارد.</p>:student?(previewExams?<ExamOutcome key={selected.id} state={previewExams[selected.id]} onRefresh={async()=>{}} backLabel="بازگشت به خلاصهٔ گزارش" onBack={()=>document.getElementById('report-scores')?.scrollIntoView({block:'start'})}/>:<StudentResult key={selected.id} course={course} exam={selected.id}/> ):<ClassResult key={selected.id+":"+since} exam={selected} since={since}/>}
 </section>
}

function StudentResult({course,exam}:{course:string;exam:string}){
 const r=useResource('/exams/'+encodeURIComponent(exam)+'/attempt');
 if(r.loading)return <p role="status">در حال دریافت کارنامه…</p>;
 if(r.error)return <p role="alert">{r.error} <button type="button" onClick={r.reload}>تلاش دوباره</button></p>;
 const result=r.data;
 if(!result?.exam?.important||result.exam.courseId!==course||!result.attempt?.submittedAt)return <p className="nleague-empty">این کارنامه در دسترس نیست.</p>;
 return <ExamOutcome state={result} onRefresh={async()=>r.reload()} backLabel="باز کردن در آزمون‌ها" onBack={()=>location.assign('/exams?course='+encodeURIComponent(course)+'&exam='+encodeURIComponent(exam))}/>;
}

function ClassResult({exam,since}:{exam:Row;since?:string}){
 const r=useResource('/exams/'+encodeURIComponent(exam.id)+'/results'+(since?'?progressSince='+encodeURIComponent(since):''));
 const rows:Row[]=r.data?.results||[];
 return <>
  <p className="nleague-note"><strong>{exam.title}</strong> · میانگین در بازه: {exam.average==null?'—':fa(Number(Number(exam.average).toFixed(1)))+'٪'} · {fa(Number(exam.attempts||0))} نتیجه در بازه</p>
  {r.error?<p role="alert">{r.error} <button type="button" onClick={r.reload}>تلاش دوباره</button></p>:r.loading?<p role="status">در حال دریافت نتایج اعضا…</p>:rows.length?<div className="nleague-scroll" tabIndex={0} role="region" aria-label="نتایج اعضا در آزمون مهم"><table className="teacher-data-table"><thead><tr><th>دانش‌آموز</th><th>وضعیت</th><th>نمره از ۱۰۰</th></tr></thead><tbody>{rows.map(a=><tr key={a.id}><td>{a.name}</td><td>{a.submitted_at?'ثبت‌شده':'در حال برگزاری'}</td><td>{a.score==null?'—':fa(Number(a.score))}</td></tr>)}</tbody></table></div>:<p className="nleague-empty">هنوز پاسخی برای این آزمون ثبت نشده است.</p>}
 </>;
}
