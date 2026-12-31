import {BookOpen,FileText,Globe2,ExternalLink,Info,ShieldCheck,ChevronDown,Calculator} from 'lucide-react';
import type {Row} from '../src/live/api';
import './ai-evidence.css';
function publicUrl(value:unknown){try{const u=new URL(String(value));return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}}
const persian=(value:unknown)=>String(value??'').replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
export default function AiEvidence({sources=[],webStatus,linkNotices=[],mode,verification}:{sources?:Row[];webStatus?:string;linkNotices?:string[];mode?:string;verification?:string}){
 const evidence=Array.isArray(sources)?sources.filter(s=>s&&typeof s==='object'):[],notices=Array.isArray(linkNotices)?linkNotices.filter(n=>typeof n==='string'):[];
 const unavailable=webStatus==='unavailable'||webStatus==='no_verified_sources';
 const codeExecuted=verification==='model-reviewed; fenced examples executed',codeNotExecuted=verification==='model-reviewed; code-not-executed';
 if(!evidence.length&&!unavailable&&!notices.length&&!codeExecuted&&!codeNotExecuted)return null;
 const sectionTitle=verification==='deterministic-calculation'?'منبع فرمول':mode==='local-grounded'&&verification==='model-selected-extractive'?'گزیده‌های منبع': ['local','local-excerpts','source-quick','web-excerpts','local-grounded'].includes(String(mode))?'گزیده‌های منبع':'منابع استنادشده';
 return <section className="ai-evidence" aria-label="منابع و وضعیت پاسخ" dir="rtl">
 {webStatus==='retrieved'&&evidence.some(s=>publicUrl(s.url))&&<p className="ai-evidence-web"><Globe2 size={15} aria-hidden="true"/>منابع وب بازیابی شد</p>}
 {evidence.length>0&&<details className="ai-evidence-list"><summary>{verification==='deterministic-calculation'?<Calculator size={17} aria-hidden="true"/>:<BookOpen size={17} aria-hidden="true"/>}<span>{sectionTitle}</span><strong>{evidence.length.toLocaleString('fa-IR')}</strong><ChevronDown className="ai-evidence-chevron" size={17} aria-hidden="true"/></summary><div className="ai-evidence-cards">{evidence.map((source,i)=>{
 const url=publicUrl(source.url),title=String(source.title||'منبع'),excerpt=typeof source.excerpt==='string'?source.excerpt:typeof source.text==='string'?source.text:'',location=source.page!=null?(source.unit==='page'?'صفحه ':'بخش ')+persian(source.page):'',kind=url?'مرجع وب':source.documentId?'فایل پیوست':source.lessonId?'محتوای درس':source.sourceId?'منبع دوره':'منبع',Symbol=url?Globe2:source.documentId?FileText:BookOpen;
 return <article key={String(source.id||source.sourceId||source.documentId||i)+':'+i}><span className="ai-evidence-icon"><Symbol size={17} aria-hidden="true"/></span><div><h4 dir="auto">{title}</h4><div className="ai-evidence-source-meta"><small>{kind}</small>{location&&<small>{location}</small>}{url&&<small dir="ltr">{new URL(url).hostname}</small>}</div>{excerpt&&<details className="ai-evidence-excerpt" open={evidence.length===1}><summary>نمایش گزیدهٔ منبع<ChevronDown size={15} aria-hidden="true"/></summary><p dir="auto">{excerpt}</p></details>}{url&&<a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true"/>باز کردن مرجع</a>}</div></article>})}</div></details>}
 {codeExecuted&&<p className="ai-evidence-runtime"><ShieldCheck size={16} aria-hidden="true"/>نمونهٔ کد در محیط اجرای ایزوله آزمایش شد.</p>}
 {codeNotExecuted&&<p className="ai-evidence-notice"><Info size={15} aria-hidden="true"/>نمونهٔ کد بررسی شد، اما در محیط اجرا آزمایش نشده است.</p>}
 {unavailable&&<p className="ai-evidence-notice"><Info size={17} aria-hidden="true"/><span>{webStatus==='unavailable'?'جست‌وجوی وب در دسترس نبود؛ این پاسخ بر پایه جست‌وجوی وب نیست.':'منبع عمومی مرتبطی پیدا نشد؛ این پاسخ بر پایه جست‌وجوی وب نیست.'}</span></p>}
 {notices.map((notice,i)=><p key={i} className="ai-evidence-notice"><Info size={17} aria-hidden="true"/><span dir="auto">{notice}</span></p>)}
 </section>
}
