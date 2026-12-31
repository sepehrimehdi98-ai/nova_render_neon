import {useEffect,useMemo,useState} from 'react';
import {Archive,CalendarDays,Clock3,ListChecks,Search,Trophy,FilePenLine,ChartNoAxesColumn,Send,X} from 'lucide-react';
import {date,fa,type Row} from '../src/live/api';
import {Empty,Modal} from '../src/live/shared';
import './staff-exam-organizer.css';
const filters=[['all','همه'],['active','در حال برگزاری'],['upcoming','پیش‌رو'],['ended','پایان‌یافته'],['draft','پیش‌نویس'],['archived','بایگانی']] as const;
type Filter=(typeof filters)[number][0];
type Phase=Exclude<Filter,'all'>|'unknown';
const names:Record<Phase,string>={active:'در حال برگزاری',upcoming:'پیش‌رو',ended:'پایان‌یافته',draft:'پیش‌نویس',archived:'بایگانی',unknown:'زمان نامشخص'};
const normalized=(value:unknown)=>String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ').trim();
function phase(exam:Row,now:number):Phase{
 if(exam.status==='draft'||exam.status==='archived')return exam.status;
 if(exam.status!=='published')return 'unknown';
 const opens=Date.parse(exam.opens_at),closes=Date.parse(exam.closes_at);
 if(!Number.isFinite(opens)||!Number.isFinite(closes)||opens>=closes)return 'unknown';
 return closes<=now?'ended':opens>now?'upcoming':'active';
}
function staffDate(value:unknown){return Number.isFinite(Date.parse(String(value)))?date(value as string):'—'}
export default function StaffExamOrganizer({exams,serverNow,onEdit,onResults,onStatus}:{exams:Row[];serverNow?:string;onEdit:(exam:Row)=>void;onResults:(id:string)=>void;onStatus:(id:string,status:'published'|'archived')=>Promise<void>}){
 const [filter,setFilter]=useState<Filter>('all'),[query,setQuery]=useState(''),[now,setNow]=useState(()=>Date.now()),[confirmExam,setConfirmExam]=useState<Row|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const parsed=Date.parse(serverNow||''),offset=Number.isFinite(parsed)?parsed-Date.now():0;const tick=()=>setNow(Date.now()+offset);tick();const id=window.setInterval(tick,1000);window.addEventListener('focus',tick);return()=>{window.clearInterval(id);window.removeEventListener('focus',tick)}},[serverNow]);
 const totalWeight=exams.filter(e=>e.important&&e.status==='published').reduce((n,e)=>n+Math.max(0,Number(e.leagueWeight)||0),0);
 const categorized=useMemo(()=>exams.map(e=>({exam:e,phase:phase(e,now)})),[exams,now]);
 const counts:Record<Filter,number>={all:exams.length,active:0,upcoming:0,ended:0,draft:0,archived:0};
 categorized.forEach(e=>{if(e.phase!=='unknown')counts[e.phase]++});
 const shown=categorized.filter(({exam,phase})=>(filter==='all'||filter===phase)&&normalized(exam.title).includes(normalized(query)));
 async function confirm(){if(!confirmExam||busy)return;setBusy(true);setError('');try{await onStatus(confirmExam.id,confirmExam.status==='published'?'archived':'published');setConfirmExam(null)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="staff-exam-organizer" aria-label="فهرست مدیریت آزمون‌های دوره"><div className="staff-exam-toolbar"><div className="staff-exam-filters" role="group" aria-label="وضعیت آزمون‌ها">{filters.map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}<span aria-hidden="true">{fa(counts[id])}</span></button>)}</div><label className="staff-exam-search"><Search size={18}/><input type="search" aria-label="جست‌وجوی عنوان آزمون" placeholder="جست‌وجوی عنوان آزمون…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="پاک کردن جست‌وجوی آزمون" onClick={()=>setQuery('')}><X size={17}/></button>}</label></div>
 <p className="staff-exam-count" role="status">نمایش {fa(shown.length)} از {fa(exams.length)} آزمون این دوره{filter!=='all'||query.trim()?<button type="button" onClick={()=>{setFilter('all');setQuery('')}}>نمایش همهٔ آزمون‌ها</button>:null}</p>
 <div className="nl-exam-cards staff-exam-cards">{shown.map(({exam:e,phase:status})=><article key={e.id} className="staff-exam-card" data-phase={status}><span className="staff-exam-symbol" aria-hidden="true"><ListChecks size={25}/></span><div className="staff-exam-content"><header><h2>{e.title}</h2><span className={'staff-exam-phase '+status}><i aria-hidden="true"/>{names[status]}</span></header><dl className="staff-exam-dates"><div><dt><CalendarDays size={15}/>شروع</dt><dd>{staffDate(e.opens_at)}</dd></div><div><dt><Clock3 size={15}/>پایان</dt><dd>{staffDate(e.closes_at)}</dd></div></dl><div className="staff-exam-meta"><span>{fa(Number(e.questionCount))} سؤال</span><span>{fa(Number(e.duration_minutes))} دقیقه</span><span>{fa(Number(e.totalPoints))} نمره</span>{e.important&&<span className="staff-important"><Trophy size={15}/>آزمون مهم{e.status==='published'&&totalWeight>0?` · تأثیر در لیگ: ${(Number(e.leagueWeight)*100/totalWeight).toLocaleString('fa-IR',{maximumFractionDigits:1})}٪`:e.status==='draft'?' · پس از انتشار':' · خارج از لیگ فعلی'}</span>}</div></div><div className="staff-exam-actions"><button className="nl-button" type="button" onClick={()=>onEdit(e)}><FilePenLine size={17}/>ویرایش</button><button className="nl-button" type="button" onClick={()=>onResults(e.id)}><ChartNoAxesColumn size={17}/>نتایج</button><button className="nl-button" type="button" onClick={()=>{setError('');setConfirmExam(e)}}>{e.status==='published'?<><Archive size={16}/>بایگانی</>:<><Send size={16}/>انتشار</>}</button></div></article>)}</div>
 {!shown.length&&<Empty>{!exams.length?'هنوز آزمونی در این دوره نیست.':'آزمونی مطابق این دسته‌بندی یا جست‌وجو پیدا نشد.'}</Empty>}
 {confirmExam&&<Modal title={confirmExam.status==='published'?'بایگانی آزمون':'انتشار آزمون'} onClose={()=>{if(!busy)setConfirmExam(null)}}><div className="staff-exam-confirm"><h3>{confirmExam.title}</h3><p>{confirmExam.status==='published'?'آزمون از فهرست آزمون‌های منتشرشده خارج می‌شود. سوابق ثبت‌شده حذف نمی‌شوند.':'آزمون برای اعضای مجاز دوره در زمان تعیین‌شده نمایش داده می‌شود.'}</p>{confirmExam.important&&<p className="staff-exam-confirm-warning">این آزمون مهم است؛ تغییر وضعیت آن می‌تواند محاسبه و رتبه‌بندی لیگ دوره را تغییر دهد.</p>}{error&&<p className="nl-error" role="alert">{error}</p>}<div><button className="nl-button" type="button" disabled={busy} onClick={()=>setConfirmExam(null)}>انصراف</button><button className="nl-primary" type="button" disabled={busy} onClick={()=>void confirm()}>{busy?'در حال ثبت…':confirmExam.status==='published'?'تأیید بایگانی':'تأیید انتشار'}</button></div></div></Modal>}
 </section>
}
