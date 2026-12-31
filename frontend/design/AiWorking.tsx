import {useEffect,useState} from 'react';
import {LoaderCircle,Search,BookOpen,ShieldCheck,FileText,Sparkles,RotateCcw} from 'lucide-react';
import './ai-evidence.css';
const labels:Record<string,string>={
 sending:'در حال ثبت پرسش',reading:'در حال دریافت گفتگو',queued:'در صف دریافت پاسخ',running:'در حال پردازش پرسش',
 context:'در حال تحلیل پرسش و زمینهٔ درس',retrieving:'در حال بازیابی منابع آموزشی',reading_links:'در حال خواندن پیوندهای مرجع',
 searching:'در حال جست‌وجوی وب',generating:'در حال تدوین پاسخ',validating:'در حال بررسی دقت پاسخ',
 retrying:'در حال اصلاح و بازبینی پاسخ',fallback:'در حال استخراج پاسخ از منابع',saving:'در حال ثبت پاسخ',
 reconnecting:'در حال بررسی دوباره وضعیت درخواست',local:'در حال استخراج متن منابع'};
const serverPhases=new Set(['context','retrieving','reading_links','searching','generating','validating','retrying','fallback','saving']);
export function aiWorkState(status:string,result?:unknown):string{
 if(status!=='running')return status;
 try{const parsed=typeof result==='string'?JSON.parse(result):result;const phase=parsed&&typeof parsed==='object'?(parsed as {phase?:unknown}).phase:undefined;return typeof phase==='string'&&serverPhases.has(phase)?phase:status}catch{return status}
}
export default function AiWorking({status,createdAt}:{status:string;createdAt?:string}){
 const parsed=Date.parse(createdAt||''),[started]=useState(()=>Number.isFinite(parsed)?parsed:Date.now()),[seconds,setSeconds]=useState(0);
 useEffect(()=>{const start=Number.isFinite(parsed)?parsed:started;const update=()=>setSeconds(Math.max(0,Math.floor((Date.now()-start)/1000)));update();const timer=setInterval(update,1000);return()=>clearInterval(timer)},[parsed,started]);
 const Icon=status==='searching'?Search:status==='retrieving'||status==='fallback'||status==='local'?BookOpen:status==='validating'?ShieldCheck:status==='generating'||status==='context'?Sparkles:status==='retrying'?RotateCcw:status==='reading_links'||status==='saving'?FileText:LoaderCircle;
 return <div className="ai-working" data-state={status} dir="rtl"><span className="ai-stage-symbol"><Icon size={17} aria-hidden="true"/><span className="ai-stage-pulse" aria-hidden="true"/></span><span className="ai-stage-name" role="status" aria-live="polite">{labels[status]||'در حال دریافت وضعیت درخواست'}</span><span className="ai-stage-time" aria-hidden="true">{seconds.toLocaleString('fa-IR')} ثانیه</span></div>
}
