import {useState} from 'react';
import {ClipboardCheck,ListChecks,CheckCircle2,XCircle,MinusCircle,Crown} from 'lucide-react';
import {date,fa,type Row} from './api';
import './exam-outcome.css';

const labels:Record<string,string>={all:'همه',correct:'درست',wrong:'غلط',unanswered:'بی‌پاسخ'};
function ResponseSheet({report}:{report:Row}){
 const [filter,setFilter]=useState('all');
 const questions:Row[]=report.items.filter((q:Row)=>filter==='all'||q.status===filter);
 return <section className="nexam-panel" aria-label="مرور پاسخ‌برگ"><h2><ListChecks size={20}/>مرور پاسخ‌برگ</h2>
 <div className="nexam-filters" role="group" aria-label="فیلتر پاسخ‌برگ">{['all','wrong','unanswered','correct'].map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{labels[f]}</button>)}</div>
 {!questions.length&&<p>در این قسمت سؤالی نیست.</p>}
 <div className="nexam-answers">{questions.map(q=><details key={filter+':'+q.index} open={questions[0]===q}><summary><span>سؤال {fa(q.index+1)}</span><b className={q.status}>{labels[q.status]}</b></summary>
 <p>{q.prompt}</p>{q.imageUrl&&<img src={q.imageUrl} alt="تصویر سؤال"/>}{q.code&&<pre dir="ltr">{q.code}</pre>}
 <div className={'nexam-choice '+q.status}><strong>پاسخ شما:</strong> <span>{q.selected===null?'بی‌پاسخ':q.options[q.selected]}</span></div>
 <div className="nexam-choice correct"><strong>پاسخ درست:</strong> <span>{q.options[q.correct]}</span></div>
 {q.explanation&&<p className="nexam-explanation">{q.explanation}</p>}
 <small>امتیاز سؤال: {fa(q.earnedPoints)} از {fa(q.points)}</small></details>)}</div>
 </section>
}
export default function ExamOutcome({state,onBack,onRefresh,backLabel='بازگشت به آزمون‌ها'}:{state:Row;onBack:()=>void;onRefresh:()=>Promise<void>;backLabel?:string}){
 const exam=state.exam,attempt=state.attempt,summary=state.summary,review=state.review;
 const score=attempt.score==null?null:Number(attempt.score),passed=score!==null&&score>=exam.passScore;
 const [refreshing,setRefreshing]=useState(false),[error,setError]=useState('');
 const parts=summary?[[summary.correct,'درست','correct',CheckCircle2],[summary.wrong,'غلط','wrong',XCircle],[summary.unanswered,'بی‌پاسخ','unanswered',MinusCircle]] as const:[];
 return <div dir="rtl" className="nexam-outcome">
  <section className="nexam-panel nexam-hero" aria-label="خلاصه نتیجه آزمون">
   <div className="nexam-score-row"><ClipboardCheck size={34}/><div><span>نمرهٔ آزمون</span><strong>{score==null?'—':fa(score)} <small>از ۱۰۰</small></strong></div>{score!==null&&<span className={'nexam-verdict '+(passed?'correct':'wrong')}>{passed?'قبول':'حدنصاب کسب نشد'}</span>}</div>
   {score===null?<p>نتیجه هنوز توسط دبیر منتشر نشده است.</p>:<p>امتیاز کسب‌شده: {fa(summary?.earnedPoints??Math.round(score*exam.totalPoints)/100)} از {fa(exam.totalPoints)} · نمره از ۲۰: {fa(score/5)}</p>}
   {summary&&<><div className="nexam-segments" aria-hidden="true">{parts.filter(([count])=>count>0).map(([count,,kind])=><i key={kind} className={kind} style={{flex:count}}/>)}</div><div className="nexam-metrics">{parts.map(([count,label,kind,Icon])=><span key={kind}><Icon size={16} className={kind}/><strong>{fa(count)}</strong> {label}</span>)}</div></>}
   {exam.courseTitle&&<p className="nexam-course-title">{exam.courseTitle}</p>}<small>ثبت پاسخ‌ها: {date(attempt.submittedAt)}</small>
  </section>
  {exam.important&&<section className="nexam-panel nexam-weight"><span><Crown size={18}/>آزمون مهم · اثرگذار در لیگ دوره</span><b>{exam.leagueWeight!=null?'تأثیر '+fa(exam.leagueWeight):'سهم در لیگ'}{exam.leagueShare!=null?' · '+fa(exam.leagueShare)+'٪':''}</b></section>}
  {review?.keyReleased&&exam.important?<ResponseSheet key={exam.id} report={review}/>:exam.important&&<p className="nexam-hint">مرور پاسخ‌برگ بعد از پایان زمان آزمون و انتشار نتیجه در دسترس قرار می‌گیرد.</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="nexam-actions"><button className="nl-button" disabled={refreshing} onClick={async()=>{setRefreshing(true);setError('');try{await onRefresh()}catch(e){setError((e as Error).message)}finally{setRefreshing(false)}}}>{refreshing?'در حال دریافت…':'تازه‌سازی کارنامه'}</button><button className="nl-primary" onClick={onBack}>{backLabel}</button></div>
 </div>
}
