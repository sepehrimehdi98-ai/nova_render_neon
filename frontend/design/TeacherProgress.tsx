import MarkedExamAnalysis from './MarkedExamAnalysis';
import {TeacherLeagueView,StudentLeagueView} from './CourseLeagueView';
import ScoreChart,{scoreValue} from './ScoreChart';
import {downloadReport,progressReport,classProgressReport,classCsvRows,examCsvRows,reportDate} from '../src/live/student-report';
import {useEffect,useRef,useState} from 'react';
import {BookOpen,CalendarDays,Trophy,Users,Search,ChevronLeft,X,Clock3,Download,CheckSquare} from 'lucide-react';
import {api,type Row,downloadCsv} from '../src/live/api';
import {useResource} from '../src/live/shared';
import './teacher-workspace.css';
import './student-course-report.css';
import {presentationCourse,useStudentReportMode,studentReportHref,studentReportPath} from './student-report-mode';
const n=(v:any,d=1)=>v===null||v===undefined?'—':Number(v).toLocaleString('fa-IR',{maximumFractionDigits:d});
type TeacherProgressProps={courseId?:string;onCourseChange?:(id:string)=>void;standaloneStudents?:boolean};
const period=()=>{const v=Number(new URLSearchParams(location.search).get('progressDays'));return [7,30,90].includes(v)?v:30;};
function progressUrl(cid:string,days:number,student?:string){
 const url=new URL(location.href);
 url.searchParams.set('course',cid);url.searchParams.set('progressDays',String(days));url.searchParams.set('progressTab','league');
 if(student)url.searchParams.set('progressStudent',student);else url.searchParams.delete('progressStudent');
 return url.pathname+url.search;
}
export default function TeacherProgress(props:TeacherProgressProps={}){
 const params=new URLSearchParams(location.search),sid=params.get('progressStudent'),cid=params.get('course');
 if(props.standaloneStudents&&sid&&cid)return <TeacherStudentPage cid={cid} sid={sid}/>;
 return <TeacherClassProgress {...props}/>;
}
function TeacherClassProgress({courseId,onCourseChange,standaloneStudents}:TeacherProgressProps){
 const studentPicker=useRef<HTMLSelectElement>(null);
 const [courses,setCourses]=useState<Row[]>([]),[cid,setCid]=useState(''),[days,setDays]=useState(()=>standaloneStudents?period():30),[student,setStudent]=useState(''),[query,setQuery]=useState(''),[data,setData]=useState<Row|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[tab,setTab]=useState('average'),[retry,setRetry]=useState(0),[reportOpen,setReportOpen]=useState(false);
 useEffect(()=>{const c=new AbortController();api('/courses',undefined,c.signal).then(r=>{setCourses(r.courses);const preferred=courseId||new URLSearchParams(location.search).get('course');setCid(preferred&&r.courses.some((c:Row)=>c.id===preferred)?preferred:r.courses[0]?.id||'')}).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>c.abort()},[]);
 useEffect(()=>{if(!cid)return;const c=new AbortController();setLoading(true);setError('');setData(null);api('/courses/'+cid+'/progress?examScope=important&days='+days,undefined,c.signal).then(x=>{if(!c.signal.aborted)setData(x)}).catch(e=>{if(e.name!=='AbortError')setError(e.message)}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[cid,days,retry]);
 useEffect(()=>{if(courseId){setCid(courseId);setStudent('');setData(null)}},[courseId]);
 function openStudent(id:string){if(standaloneStudents){location.assign(progressUrl(cid,days,id));return;}setStudent(id);studentPicker.current?.scrollIntoView({block:'nearest'});}

 async function fullExport(kind:'html'|'csv'|'json'){try{const full=await api('/courses/'+encodeURIComponent(cid)+'/progress?days='+days);if(kind==='html')downloadReport('گزارش-فارسی-کلاس-نووا.html',classProgressReport(full));if(kind==='csv')downloadCsv('nova-class-progress.csv',classCsvRows(full));if(kind==='json')downloadReport('nova-class-progress.json',JSON.stringify({schema:'nova-class-progress-v1',scoreScale:100,...full},null,2),'application/json;charset=utf-8')}catch(e){setError((e as Error).message)}}
 const roster=useResource(cid?'/courses/'+encodeURIComponent(cid)+'/progress-roster':'');
 const courseMembers:Row[]=roster.data?.courseId===cid?roster.data.students:[];
 const students:Row[]=(data?.courseId===cid?data.students:[]).filter((s:Row)=>s.name.includes(query));
 const chosen=courseMembers.find(s=>s.id===student);

 return <section className="teacher-modern-view teacher-progress" dir="rtl"><header className="teacher-view-header">{courseId?<h2>گزارش کلاس</h2>:<h1>تحلیل و لیگ دوره</h1>}<div><label><span className="teacher-sr-only">دوره پیشرفت</span><select aria-label="دوره پیشرفت" value={cid} onChange={e=>{if(e.target.value===cid)return;setCid(e.target.value);onCourseChange?.(e.target.value);setStudent('');setData(null);setQuery('');setError('')}}>{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>{!standaloneStudents&&<label className="progress-student-picker"><Users size={17}/><span>نمایش</span><select ref={studentPicker} aria-label="انتخاب دانش‌آموز دوره" disabled={!courseMembers.length} value={chosen?.id||''} onChange={e=>setStudent(e.target.value)}><option value="">کل کلاس</option>{courseMembers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}<label><CalendarDays size={17}/><select aria-label="بازه زمانی پیشرفت" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>۷ روز گذشته</option><option value={30}>۳۰ روز گذشته</option><option value={90}>۹۰ روز گذشته</option></select></label></div></header>
 {roster.error&&<p role="alert" className="teacher-error">فهرست اعضای دوره دریافت نشد. <button className="teacher-outline-button" type="button" onClick={roster.reload}>تلاش دوباره</button></p>}
 {chosen&&<TeacherIndividual key={cid+':'+chosen.id+':'+days} cid={cid} student={chosen} days={days} courseExams={data?.exams||[]} close={()=>setStudent('')}/>}
 {cid&&<div role="region" aria-label="آمار و لیگ کل کلاس"><TeacherLeagueView key={cid} course={cid} data={data?.courseId===cid?data:null} openMember={standaloneStudents?undefined:openStudent} showCompletion={standaloneStudents} members={standaloneStudents&&roster.data?.courseId===cid?courseMembers:undefined} memberHref={standaloneStudents?(id=>progressUrl(cid,days,id)):undefined}/></div>}
 {data?.courseId===cid&&data&&<div className="nleague"><MarkedExamAnalysis key={cid} course={cid} exams={data.exams||[]} since={data.since}/></div>}
 <div className="progress-export-actions" aria-label="خروجی گزارش کامل دوره"><button className="teacher-outline-button" disabled={loading||!data} onClick={()=>void fullExport('html')}><Download size={16}/>دانلود گزارش فارسی کلاس</button><button className="teacher-outline-button" disabled={loading||!data?.students.length} onClick={()=>void fullExport('csv')}><Download size={16}/>CSV فهرست کلاس</button><button className="teacher-outline-button" disabled={loading||!data} onClick={()=>void fullExport('json')}>JSON داده‌های خام کلاس</button></div>
 {error&&<div className="teacher-error" role="alert">{error}<button className="teacher-outline-button" onClick={()=>setRetry(x=>x+1)}>تلاش دوباره</button></div>}{loading&&<p className="teacher-loading" role="status">در حال دریافت آمار…</p>}
 {!standaloneStudents&&data&&!loading&&<details className="nleague-detail-disclosure" open={reportOpen} onToggle={e=>setReportOpen(e.currentTarget.open)}><summary>جزئیات گزارش، فعالیت و فهرست دانش‌آموزان</summary><div className="progress-layout"><main className="progress-class"><section className="teacher-white-panel"><div className="progress-section-head"><h2>نمای کلی کلاس</h2><div className="progress-tabs"><button className={tab==='average'?'active':''} onClick={()=>setTab('average')}>میانگین کلاس</button><button className={tab==='exams'?'active':''} onClick={()=>setTab('exams')}>جزئیات آزمون‌ها</button></div></div><div className="progress-stats"><div><Trophy size={23}/><span>میانگین نمره</span><strong>{data?.summary.average==null?'—':n(Number(data.summary.average)/5)+' از ۲۰'}</strong></div><div><CheckSquare size={22}/><span>تکمیل درس‌ها</span><strong>{n(data?.summary.completion||0)}٪</strong></div><div><Users size={23}/><span>دانش‌آموزان</span><strong>{n(data?.summary.students||0,0)} نفر</strong></div></div><div className="progress-chart-panel"><h3>{tab==='average'?'روند میانگین نمرات کلاس':'نتایج آزمون‌های دوره'}</h3>{tab==='average'?<ScoreChart rows={data?.exams||[]}/>:<table className="teacher-data-table"><thead><tr><th>آزمون</th><th>میانگین از ۲۰</th><th>نتایج ثبت‌شده</th></tr></thead><tbody>{data?.exams.map((x:Row)=><tr key={x.id}><td>{x.title}</td><td>{x.average===null?'—':n(Number(x.average)/5)}</td><td>{n(x.attempts,0)}</td></tr>)}</tbody></table>}</div></section>
 <section className="teacher-white-panel progress-roster"><div className="progress-section-head"><div><h2>دانش‌آموزان</h2><p>برای مشاهده جزئیات، نام دانش‌آموز را انتخاب کنید.</p></div><label className="teacher-search"><Search size={17}/><input aria-label="جست‌وجوی دانش‌آموز" placeholder="جست‌وجوی دانش‌آموز…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="teacher-table-scroll" role="region" tabIndex={0} aria-label="فهرست دانش‌آموزان؛ جدول قابل پیمایش"><table className="teacher-data-table"><thead><tr><th>نام دانش‌آموز</th><th>میانگین از ۲۰</th><th>تکمیل</th><th>فعالیت</th><th>جزئیات</th></tr></thead><tbody>{students.map((s:Row)=><tr key={s.id} className={student===s.id?'selected':''}><td><button onClick={()=>openStudent(s.id)}>{s.name}</button></td><td>{s.average==null?'—':n(Number(s.average)/5)}</td><td><bdi dir="ltr">{n(s.completed,0)} / {n(s.lessons,0)}</bdi></td><td>{n(Number(s.activity||0)/60,0)} دقیقه</td><td><button aria-label={'جزئیات '+s.name} onClick={()=>openStudent(s.id)}><ChevronLeft size={18}/></button></td></tr>)}</tbody></table>{!students.length&&<p className="teacher-empty">دانش‌آموزی در این فهرست نیست.</p>}</div></section></main>
 </div></details>}</section>
}

function TeacherStudentPage({cid,sid}:{cid:string;sid:string}){
 const [days,setDays]=useState(period);
 const path='/courses/'+encodeURIComponent(cid)+'/progress?examScope=assessments&detailOnly=1&days='+days+'&student='+encodeURIComponent(sid);
 const r=useResource(path),model=r.data?.courseId===cid&&r.data.selected?.id===sid&&r.data.days===days?r.data:null;
 return <section className="teacher-modern-view teacher-progress teacher-student-page" dir="rtl" aria-label="صفحهٔ پروندهٔ دانش‌آموز">
  <header className="teacher-view-header">
   <div className="teacher-student-title"><a className="teacher-outline-button" href={progressUrl(cid,days)}>بازگشت به نمای کلاس</a>
    <div><h1>پروندهٔ دانش‌آموز</h1>{model&&<p>{model.courseTitle} · آزمون‌های عادی و مهم</p>}</div></div>
   <label><CalendarDays size={17}/><select aria-label="بازهٔ گزارش دانش‌آموز" value={days} onChange={e=>{const value=Number(e.target.value);setDays(value);history.replaceState(null,'',progressUrl(cid,value,sid))}}><option value={7}>۷ روز گذشته</option><option value={30}>۳۰ روز گذشته</option><option value={90}>۹۰ روز گذشته</option></select></label>
  </header>
  {r.error?<p role="alert" className="teacher-error">{r.error} <button type="button" className="teacher-outline-button" onClick={r.reload}>تلاش دوباره</button></p>:r.loading||!model?<p role="status">در حال دریافت پرونده…</p>:<PerformanceDetail key={sid+':'+days} selected={model.selected} exams={model.exams||[]} definition={model.activityDefinition} reportContext={{course:model.courseTitle,courseId:cid,days,since:model.since,generatedAt:model.generatedAt}} extended/>}
 </section>;
}
function TeacherIndividual({cid,student,days,courseExams,close}:{cid:string;student:Row;days:number;courseExams:Row[];close:()=>void}){
 const path='/courses/'+encodeURIComponent(cid)+'/progress?days='+days+'&student='+encodeURIComponent(student.id)+'&detailOnly=1';
 const r=useResource(path+'&examScope=important');
 const model=r.data?.courseId===cid&&r.data.selected?.id===student.id?r.data:null;
 return <section className="teacher-individual-section" role="region" aria-label="تحلیل فردی دانش‌آموز انتخاب‌شده">
 {r.loading?<p role="status">در حال دریافت پروندهٔ {student.name}…</p>:r.error?<p role="alert">{r.error} <button type="button" onClick={r.reload}>تلاش دوباره</button></p>:model?<PerformanceDetail selected={model.selected} exams={courseExams} definition={model.activityDefinition} reportContext={{course:model.courseTitle,courseId:cid,days,since:model.since,generatedAt:model.generatedAt}} loadFull={()=>api(path)} onClose={close}/>:<p>پروندهٔ این دانش‌آموز در این دوره در دسترس نیست.</p>}
 </section>;
}

function ExamReportResults({results,exams,extended}:{results:Row[];exams:Row[];extended:boolean}){
 const title=extended?'کارنامهٔ همهٔ آزمون‌ها':'نتایج ثبت‌شده';
 const classByExam=new Map(exams.map(exam=>[exam.id,scoreValue(exam.average)]));
 const mark=(score:number)=>Math.round(score*2)/10;
 return <section className="progress-results">
  <h3>{title}</h3>
  <table className={extended?'teacher-data-table progress-results-table':'teacher-data-table'} role="table" aria-label={title}>
   <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">آزمون</th><th scope="col" role="columnheader">{extended?'نمرهٔ دانش‌آموز':'نمره'}</th>{extended&&<><th scope="col" role="columnheader">میانگین کلاس</th><th scope="col" role="columnheader">تاریخ ثبت</th></>}</tr></thead>
   <tbody role="rowgroup">{results.map(r=>{
    const score=scoreValue(r.score),average=classByExam.get(r.id)??null;
    const delta=score===null||average===null?null:mark(score)-mark(average);
    return <tr key={r.id} role="row">
     <td role="cell"><span className="progress-result-title">{r.title}</span></td>
     {extended?<><td role="cell" className="progress-result-metric">
      <span className="progress-result-mobile-label" aria-hidden="true">نمرهٔ دانش‌آموز</span>
      {score===null?<span>ثبت نشده</span>:<><strong className="progress-result-score">{n(mark(score))} از ۲۰</strong><span className="progress-result-meter" aria-hidden="true"><i style={{width:score+'%'}}/></span></>}
     </td>
     <td role="cell" className="progress-result-metric progress-result-class">
      <span className="progress-result-mobile-label" aria-hidden="true">میانگین کلاس</span>
      {average===null?<span>بدون میانگین</span>:<><strong>{n(mark(average))} از ۲۰</strong><span className="progress-result-meter" aria-hidden="true"><i style={{width:average+'%'}}/></span></>}
      {delta!==null&&<span className={'progress-result-delta '+(delta>0?'above':delta<0?'below':'even')}>{delta===0?'برابر با کلاس':n(Math.abs(delta))+' نمره '+(delta>0?'بالاتر':'پایین‌تر')+' از کلاس'}</span>}
     </td>
     <td role="cell" className="progress-result-date"><span className="progress-result-mobile-label" aria-hidden="true">تاریخ ثبت</span>{r.submitted_at?<time dateTime={r.submitted_at}><bdi>{new Date(r.submitted_at).toLocaleDateString('fa-IR')}</bdi></time>:'—'}</td>
     </>:<td role="cell">{score===null?'ثبت نشده':n(mark(score))+' از ۲۰'}</td>}
    </tr>;
   })}</tbody>
  </table>
  {extended&&!results.length&&<p className="teacher-empty">آزمونی برای نمایش در این دوره نیست.</p>}
 </section>;
}

export function PerformanceDetail({selected,exams=[],definition,onClose,personal=false,reportContext,loadFull,extended=false,hideActivity=false}:{selected:Row;exams?:Row[];definition?:string;onClose?:()=>void;personal?:boolean;reportContext?:Row;loadFull?:()=>Promise<Row>;extended?:boolean;hideActivity?:boolean}){return <aside className="progress-detail teacher-white-panel" aria-label="جزئیات پیشرفت دانش‌آموز"><header><span className="progress-avatar">{selected.name.slice(0,1)}</span><div><h2>{selected.name}</h2><small>جزئیات پیشرفت فردی</small></div>{onClose&&<button aria-label="بستن جزئیات دانش‌آموز" onClick={onClose}><X size={19}/></button>}</header><div className="progress-stats"><div><Trophy size={19}/><span>میانگین نمره</span><strong>{selected.average==null?'—':n(Number(selected.average)/5)+' از ۲۰'}</strong></div><div><CheckSquare size={19}/><span>تکمیل درس</span><strong>{n(selected.lessons?selected.completed/selected.lessons*100:0)}٪</strong></div><div><Clock3 size={19}/><span>زمان فعالیت</span><strong>{n(Number(selected.activity||0)/3600)} ساعت</strong></div></div><section className="progress-chart-panel"><h3>عملکرد در آزمون‌ها</h3><ScoreChart student compare={!personal} showData={!extended} rows={selected.results.map((r:Row)=>({...r,average:r.score,classAverage:exams.find((x:Row)=>x.id===r.id)?.average??null}))}/></section><ExamReportResults results={selected.results} exams={exams} extended={extended}/>{!hideActivity&&<section className="progress-activity"><h3>فعالیت در پلتفرم</h3><p>زمان ثبت‌شده در صفحه درس</p>{selected.daily.length?<div className="progress-bars">{selected.daily.slice(-7).map((d:Row)=>{const max=Math.max(...selected.daily.map((x:Row)=>Number(x.seconds)),1);return <div key={d.day}><strong>{n(Number(d.seconds)/60,0)}</strong><i style={{height:(Number(d.seconds)/max*85+10)+'px'}}/><small>{new Date(d.day).toLocaleDateString('fa-IR',{weekday:'short'})}</small></div>})}</div>:<p className="teacher-empty">فعالیتی در این بازه ثبت نشده است.</p>}{extended&&selected.daily.length>0&&<details className="teacher-activity-history"><summary>تاریخچهٔ روزانهٔ فعالیت</summary><table className="teacher-data-table"><thead><tr><th>روز</th><th>زمان فعالیت</th></tr></thead><tbody>{[...selected.daily].reverse().map(d=><tr key={d.day}><td>{new Date(d.day).toLocaleDateString('fa-IR')}</td><td>{n(Number(d.seconds)/60)} دقیقه</td></tr>)}</tbody></table></details>}</section>}<PerformanceDownloads selected={selected} reportContext={reportContext} loadFull={loadFull}/><small className="progress-definition">{definition}</small></aside>}

const reportingDay=new Intl.DateTimeFormat('fa-IR',{month:'numeric',day:'numeric',timeZone:'Asia/Tehran'});
function PerformanceDownloads({selected,reportContext,loadFull}:{selected:Row;reportContext?:Row;loadFull?:()=>Promise<Row>}){const [exportError,setExportError]=useState('');async function full(kind:'fa'|'en'|'json'|'csv'){setExportError('');try{const data=loadFull?await loadFull():null;const student=data?.selected||selected;const context=data?{course:data.courseTitle,courseId:data.courseId,days:data.days,since:data.since,generatedAt:data.generatedAt}:reportContext||{};if(kind==='json')downloadReport('nova-progress.json',JSON.stringify({schema:'nova-progress-v1',...context,student},null,2),'application/json;charset=utf-8');else if(kind==='csv')downloadCsv('nova-exam-results.csv',examCsvRows(student,context));else downloadReport('nova-progress-'+kind+'.html',progressReport(student,context,kind))}catch(e){setExportError((e as Error).message)}}return <><div className="student-report-actions">{(['fa','en'] as const).map(lang=><button key={lang} className="teacher-outline-button" onClick={()=>void full(lang)}><Download size={16}/>{lang==='fa'?'گزارش فارسی':'English report'}</button>)}<button className="teacher-outline-button" onClick={()=>void full('json')}>JSON داده‌های خام</button><button className="teacher-outline-button" onClick={()=>void full('csv')}><Download size={16}/>CSV نتایج آزمون‌ها</button></div>{exportError&&<p role="alert">{exportError}</p>}</>}
function activeDuration(value:unknown){
 const seconds=Number(value)||0,minutes=seconds/60;
 if(seconds&&seconds<60)return n(seconds,0)+' ثانیه';
 if(minutes<60)return n(minutes,1)+' دقیقه';
 const h=Math.floor(minutes/60),m=Math.floor(minutes%60);
 return n(h,0)+' ساعت'+(m?' و '+n(m,0)+' دقیقه':'');
}
function PersonalActivity({data,onAll}:{data:Row;onAll?:()=>void}){
 const daily:Row[]=data.daily||[],summary=data.recorded||{},recent=daily.slice(-7);
 const max=Math.max(1,...recent.map(d=>Number(d.seconds)||0));
 return <section id="report-activity" className="teacher-white-panel student-activity-summary" aria-label="سابقهٔ فعالیت من">
  <header className="student-report-section-head"><div><span>مطالعه و تمرین</span><h2><Clock3 size={19}/>سابقهٔ فعالیت من</h2></div><strong>{activeDuration(data.activity)}</strong></header>
  {recent.length>0&&<div className="student-report-activity-graph">
   <p>زمان ثبت‌شده در {n(recent.length,0)} روزِ اخیرِ دارای فعالیت</p>
   <ol aria-label="زمان ثبت‌شدهٔ روزانه">{recent.map(d=><li key={d.day} aria-label={reportDate(d.day,'fa',true)+'، '+activeDuration(d.seconds)}>
    <span className="report-bar-track" aria-hidden="true"><i style={{height:Math.max(3,Number(d.seconds)/max*100)+'%'}}/></span>
    <time dateTime={d.day}>{reportingDay.format(new Date(d.day+'T12:00:00Z'))}</time>
   </li>)}</ol>
  </div>}
  <div className="student-activity-totals"><div><span>زمان ثبت‌شده در درس‌ها</span><strong>{activeDuration(data.activity)}</strong></div><div><span>درس‌های تکمیل‌شدهٔ دوره</span><strong>{n(data.completed,0)} از {n(data.lessons,0)}</strong></div>
  {summary.exercises!=null&&<div><span>تمرین‌های ارسالی</span><strong>{n(summary.exercises,0)}</strong></div>}{summary.quizzes!=null&&<div><span>آزمونک‌های انجام‌شده</span><strong>{n(summary.quizzes,0)}</strong></div>}{summary.exams!=null&&<div><span>آزمون‌های ارسال‌شده</span><strong>{n(summary.exams,0)}</strong></div>}</div>
  {daily.length?<details><summary>مشاهدهٔ زمان فعالیت هر روز</summary><table className="teacher-data-table"><thead><tr><th>روز</th><th>زمان ثبت‌شده</th></tr></thead><tbody>{[...daily].reverse().map(d=><tr key={d.day}><td>{reportDate(d.day,'fa',true)}</td><td>{activeDuration(d.seconds)}</td></tr>)}</tbody></table></details>:<p className="teacher-empty">برای این دوره و بازه، زمانی از صفحهٔ درس ثبت نشده است.</p>}
  {!daily.length&&onAll&&<button className="teacher-outline-button" type="button" onClick={onAll}>نمایش همهٔ زمان‌ها</button>}
 </section>;
}
type PersonalWindow=number|'all';
export function StudentPerformance(){
 const [courses,setCourses]=useState<Row[]>([]),[cid,setCid]=useState(''),[days,setDays]=useState<PersonalWindow>(()=>new URLSearchParams(location.search).get('progressDays')==='all'?'all':period());
 const [data,setData]=useState<Row|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[loadedCourses,setLoadedCourses]=useState(false);
 const viewer=useResource(cid===presentationCourse?'/me':'');
 const eligible=viewer.loading||!viewer.data&&!viewer.error?null:viewer.data?.reportPreviewAvailable===true;
 const {preview,pending}=useStudentReportMode(cid,eligible);
 useEffect(()=>{const c=new AbortController();api('/courses',undefined,c.signal).then(r=>{const preferred=new URLSearchParams(location.search).get('course');setCourses(r.courses);setCid(r.courses.some((course:Row)=>course.id===preferred)?preferred!:r.courses[0]?.id||'');setLoadedCourses(true)}).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[]);
 useEffect(()=>{if(!cid||pending)return;const c=new AbortController();setError('');api(studentReportPath(cid,days,preview),undefined,c.signal).then(x=>{if(!c.signal.aborted)setData(x)}).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[cid,days,preview,pending,retry]);
 const updateUrl=(key:string,value:string)=>{const u=new URL(location.href);u.searchParams.set(key,value);history.replaceState(null,'',u)};
 const chooseDays=(next:PersonalWindow)=>{if(next===days)return;setData(null);setDays(next);updateUrl('progressDays',String(next))};
 const current=!pending&&data?.courseId===cid&&data.days===days&&Boolean(data.previewMode)===preview?data:null,selected=current?.selected;
 const title=courses.find(c=>c.id===cid)?.title;
 const recordedMarks=(selected?.results||[]).filter((row:Row)=>row.score!=null);

 const dateLabel=!current?'':reportDate(current.generatedAt,'fa',true);
 const stats=selected?[
  {label:'میانگین آزمون‌های مهم',value:selected.average==null?'—':n(Number(selected.average)/5)+' از ۲۰',icon:Trophy,tone:'violet'},
  {label:'زمان ثبت‌شده در درس‌ها',value:activeDuration(selected.activity),icon:Clock3,tone:'green'},
  {label:'درس‌های تکمیل‌شده',value:n(selected.completed,0)+' از '+n(selected.lessons,0),icon:CheckSquare,tone:'blue'},
  {label:'آزمون‌های ارسال‌شده',value:n(selected.recorded?.exams,0),icon:BookOpen,tone:'amber'},
 ]:[];
 return <section className="teacher-modern-view student-personal-performance student-report-view" dir="rtl">
  <header className="student-report-hero">
   <div><span className="student-report-eyebrow"><BookOpen size={16}/>پیشرفت من</span><h1>گزارش عملکرد</h1>{title&&<p>{title}</p>}</div>
   <div className="student-report-filters">
    <label>دوره<select aria-label="دوره عملکرد شخصی" value={cid} disabled={!courses.length} onChange={e=>{if(e.target.value===cid)return;setData(null);setCid(e.target.value);updateUrl('course',e.target.value)}}>{!courses.length&&<option value="">انتخاب دوره</option>}{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
    <label>بازهٔ گزارش<select aria-label="بازه عملکرد شخصی" value={days} onChange={e=>chooseDays(e.target.value==='all'?'all':Number(e.target.value))}><option value={7}>۷ روز گذشته</option><option value={30}>۳۰ روز گذشته</option><option value={90}>۹۰ روز گذشته</option><option value="all">همهٔ زمان‌ها</option></select></label>
   </div>
  </header>
  {preview?<a className="nhp-original" href={studentReportHref(cid,false)+'&progressDays='+days}>بازگشت به گزارش اصلی</a>:!pending&&cid===presentationCourse&&eligible===true&&<a className="nhp-original" href={studentReportHref(cid,true)}>نمای ارائه</a>}
  {error&&<div className="teacher-error" role="alert">{error}<button className="teacher-outline-button" onClick={()=>setRetry(x=>x+1)}>تلاش دوباره</button></div>}
  {loadedCourses&&!cid&&!error&&<p className="teacher-empty">هنوز در دوره‌ای ثبت‌نام نکرده‌اید.</p>}
  {current&&selected?<><div className="student-report-toolbar">
   <nav aria-label="بخش‌های گزارش"><a href="#report-scores">نمره و لیگ</a><a href="#report-activity">فعالیت</a><a href="#report-exams">کارنامه</a></nav>
   <span>به‌روزرسانی: {dateLabel}</span>
  </div>
  <section className="student-report-kpis" aria-label="خلاصهٔ عملکرد">{stats.map(({label,value,icon:Icon,tone})=><div key={label} className={'report-kpi '+tone}><Icon size={19} aria-hidden="true"/><div><span>{label}</span><strong>{value}</strong></div></div>)}</section>
  <StudentLeagueView key={cid} course={cid} data={current} previewLeague={current.previewMode?current.league:undefined}/>
  {current.comparisonAvailable&&<section className="nleague-card" aria-label="مقایسه نمره‌ها با میانگین کلاس">
   <h2>مقایسه با میانگین کلاس</h2><ScoreChart student showData={false} rows={[...recordedMarks,...(current.ordinaryResults||[])].sort((a,b)=>a.submitted_at.localeCompare(b.submitted_at)).map(row=>({id:row.id,title:row.title,average:row.score,classAverage:row.classAverage}))}/>
  </section>}
  <PersonalActivity data={selected} onAll={days==='all'?undefined:()=>chooseDays('all')}/>
  <section id="report-exams" className="student-report-exams">
   <header className="student-report-section-head"><div><span>نتایج منتشرشده</span><h2>کارنامهٔ دوره</h2></div><a className="nleague-exams-link" aria-label="مشاهدهٔ آزمون‌های این دوره" href={'/exams?course='+encodeURIComponent(cid)}>همهٔ آزمون‌ها <ChevronLeft size={16}/></a></header>
   {recordedMarks.length>0&&<div className="student-report-mark-list" aria-label="نمره‌های ثبت‌شده">
    {recordedMarks.map((row:Row)=><div key={row.id}><span>{row.title}</span><strong>{n(Number(row.score)/5)} <small>از ۲۰</small></strong></div>)}
   </div>}
   {current.comparisonAvailable&&current.ordinaryResults?.length>0&&<div className="student-report-mark-list" aria-label="نتایج آزمون‌های عادی">
    {current.ordinaryResults.map((row:Row)=><div key={row.id}><span>{row.title}</span><strong>{n(Number(row.score)/5)} <small>از ۲۰</small></strong></div>)}
   </div>}
   <div className="nleague"><MarkedExamAnalysis key={cid} course={cid} exams={selected.results||[]} student previewExams={current.previewMode?current.previewExams:undefined}/></div>
  </section>
  {!current.previewMode&&<section className="nleague-card student-report-download" aria-label="دریافت گزارش پیشرفت"><h2><Download size={19}/>دریافت گزارش پیشرفت</h2>
   <PerformanceDownloads reportContext={{course:current.courseTitle,courseId:current.courseId,days:current.days,since:current.since,generatedAt:current.generatedAt}} selected={selected} loadFull={()=>api('/courses/'+encodeURIComponent(cid)+'/my-progress?days='+days)}/>
  </section>}</>:!error&&(!loadedCourses||cid)?<p role="status">در حال دریافت عملکرد شخصی…</p>:null}
 </section>;
}
