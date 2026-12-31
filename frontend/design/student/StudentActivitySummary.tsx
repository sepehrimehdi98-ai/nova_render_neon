import {useEffect,useState} from 'react';
import {Activity,CalendarDays,Clock3,Flame} from 'lucide-react';
import {api,type Row,fa} from '../../src/live/api';
import {SectionHead} from './nova-ui';
import './student-activity-polish.css';
const DAY=86400000;
export default function StudentActivitySummary(){
 const [data,setData]=useState<{days:Map<string,number>,streak:number}|null>(null),[error,setError]=useState(''),[range,setRange]=useState<7|14>(14),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setError('');(async()=>{const [course,profile]=await Promise.all([api('/courses'),api('/profile/account')]);const progress=await Promise.all(course.courses.map((c:Row)=>api('/courses/'+c.id+'/my-progress?days=30')));const days=new Map<string,number>();for(const p of progress)for(const d of p.selected.daily){const sec=Number(d.seconds);if(Number.isFinite(sec)&&sec>0)days.set(d.day,(days.get(d.day)||0)+sec)}if(live)setData({days,streak:profile.learning.streak})})().catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[retry]);
 // The backend buckets by the UTC ISO day; render the corresponding calendar day consistently.
 const today=new Date().toISOString().slice(0,10),last=Date.parse(today+'T00:00:00Z');
 const rows=Array.from({length:range},(_,i)=>{const day=new Date(last-(range-1-i)*DAY).toISOString().slice(0,10);return{day,seconds:data?.days.get(day)||0}}),max=Math.max(1,...rows.map(r=>r.seconds)),total=rows.reduce((sum,r)=>sum+r.seconds,0),active=rows.filter(r=>r.seconds>0).length;
 const fmt=(sec:number)=>{const minutes=Math.round(sec/60);return sec>0&&sec<60?'کمتر از یک دقیقه':minutes>=60?`${fa(Math.floor(minutes/60))} س ${fa(minutes%60)} د`:`${fa(minutes)} دقیقه`};
 const date=(day:string)=>new Date(day+'T00:00:00Z').toLocaleDateString('fa-IR',{month:'numeric',day:'numeric',timeZone:'UTC'});
 return <><SectionHead title="فعالیت ثبت‌شده" link="تحلیل کامل" href="/progress"/><section className="student-activity-panel" aria-label="نمودار فعالیت شخصی">{error?<div role="alert" className="student-activity-error"><p>{error}</p><button type="button" onClick={()=>setRetry(x=>x+1)}>تلاش دوباره</button></div>:!data?<p role="status">در حال دریافت فعالیت شما…</p>:<>
 <header className="student-activity-top"><div><Activity size={18}/><span>زمان مطالعه در صفحه درس</span></div><div className="student-activity-range" role="group" aria-label="بازه زمانی فعالیت">{([7,14] as const).map(n=><button type="button" aria-pressed={range===n} key={n} onClick={()=>setRange(n)}>{fa(n)} روز</button>)}</div></header>
 <div className="student-activity-metrics"><div><Clock3 size={17}/><span>زمان ثبت‌شده</span><strong>{fmt(total)}</strong></div><div><CalendarDays size={17}/><span>روزهای فعال</span><strong>{fa(active)} از {fa(range)}</strong></div><div><Flame size={17}/><span>زنجیره فعلی</span><strong>{fa(data.streak)} روز</strong></div></div>
 <div className="student-activity-day-grid" data-range={range}>{rows.map(r=><div key={r.day} className="student-activity-day" data-active={String(r.seconds>0)} aria-label={`${date(r.day)}: ${fmt(r.seconds)}`}><span className="student-activity-minutes">{fa(Math.round(r.seconds/60))}</span><div className="student-activity-track"><i title={date(r.day)+' · '+fmt(r.seconds)} style={{height:r.seconds?Math.max(3,r.seconds/max*100)+'%':'0%'}}/></div><small>{date(r.day)}</small></div>)}</div>
 <footer><span><i/>دقیقه در روز</span><span>{active?'مبنای محاسبه: فعالیت ثبت‌شده در درس':'در این بازه فعالیتی ثبت نشده است.'}</span></footer>
 </>}</section></>
}
