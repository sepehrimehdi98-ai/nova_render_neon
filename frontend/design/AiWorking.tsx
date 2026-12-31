import {useEffect,useState} from 'react';
import {LoaderCircle} from 'lucide-react';
import './ai-evidence.css';
const labels:Record<string,string>={sending:'در حال ثبت درخواست',reading:'در حال دریافت گفتگو',queued:'در صف دریافت پاسخ',running:'در حال پردازش درخواست',reconnecting:'در حال بررسی دوباره وضعیت درخواست',local:'در حال استخراج متن منابع'};
export default function AiWorking({status,createdAt}:{status:string;createdAt?:string}){
 const parsed=Date.parse(createdAt||''),[started]=useState(()=>Number.isFinite(parsed)?parsed:Date.now()),[seconds,setSeconds]=useState(0);
 useEffect(()=>{const start=Number.isFinite(parsed)?parsed:started;const update=()=>setSeconds(Math.max(0,Math.floor((Date.now()-start)/1000)));update();const timer=setInterval(update,1000);return()=>clearInterval(timer)},[parsed,started]);
 return <div className="ai-working" data-state={status}><LoaderCircle size={17} className="ai-working-icon" aria-hidden="true"/><span role="status">{labels[status]||'در حال دریافت وضعیت درخواست'}</span><span aria-hidden="true">{seconds.toLocaleString('fa-IR')} ثانیه</span></div>
}
