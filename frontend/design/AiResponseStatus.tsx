import {BookOpen,Calculator,Cloud,Globe2,Info,Sparkles} from 'lucide-react';
import type {Row} from '../src/live/api';
import './ai-evidence.css';
const localModes=new Set(['local','local-excerpts','source-quick','local-grounded','web-excerpts']);
const localVerified=new Set(['extractive-not-generative','approved-source-excerpt','deterministic-calculation','model-selected-extractive','reviewed-public-reference']);
const sourceList=(value:unknown)=>Array.isArray(value)?value.filter(s=>s&&typeof s==='object'):[];
// Provenance is derived from explicit server fields, not guessed from the answer text.
export function responseKind(result:Row={},transportMode?:string){
 const mode=result.mode||transportMode,verification=result.verification,hasSources=sourceList(result.sources).length>0;
 if(verification==='withheld'||verification==='insufficient-evidence'||result.basis==='no_matching_source')return 'insufficient';
 if(verification==='deterministic-greeting; no generated facts'&&result.routing?.servedModel==='local-greeting'&&result.routing?.providerCalls===0)return 'greeting';
 if(localModes.has(mode)||!mode&&localVerified.has(verification)&&result.routing?.providerCalls===0){
  if(result.needsTeacher===true&&!hasSources)return 'insufficient';
  if(!hasSources)return 'local-unconfirmed';
  if(verification==='deterministic-calculation')return 'calculation';
  if(mode==='local-grounded'&&verification==='model-selected-extractive'&&result.routing?.servedModel==='qwen3-embedding-0.6b-local'&&result.routing?.providerCalls===0)return 'local-model';
  if(mode==='web-excerpts')return 'web-excerpts';
  if(mode==='local-excerpts'||mode==='local')return 'local-excerpts';
  return 'local-source';
 }
 if(mode==='online'||transportMode==='online'||typeof verification==='string'&&(/^(?:model-reviewed|provider-generated)/.test(verification))||Number(result.routing?.providerCalls)>0)return 'online';
 return 'unknown';
}
const descriptions:Record<string,{title:string;description:string;Icon:typeof BookOpen}>= {
 'local-source':{title:'پاسخ محلی مستند',description:'پاسخ مستند از منابع آموزشی؛ بدون تولید آزاد مدل',Icon:BookOpen},
 calculation:{title:'محاسبهٔ محلی',description:'با فرمول منبع؛ بدون مدل آنلاین',Icon:Calculator},
 'local-model':{title:'بازیابی هوشمند محلی',description:'متن منبع تأییدشده؛ بدون تولید آزاد پاسخ',Icon:BookOpen},
 'local-excerpts':{title:'استخراج مستقیم منابع',description:'پاسخ تولیدشده با AI نیست',Icon:BookOpen},
 'web-excerpts':{title:'گزیدهٔ مستقیم وب',description:'بدون تولید آزاد پاسخ',Icon:Globe2},
 insufficient:{title:'پاسخ نیاز به بررسی دارد',description:'مسیرهای پاسخ‌گویی به نتیجهٔ قابل اتکا نرسیدند',Icon:Info},
 'local-unconfirmed':{title:'پاسخ محلی',description:'منبعی برای این پاسخ ثبت نشده است',Icon:Info},
 online:{title:'پاسخ مدل آنلاین',description:'پاسخ را با منبع و درس بررسی کنید',Icon:Cloud},
 greeting:{title:'پاسخ کوتاه محلی',description:'بدون تولید مدل',Icon:Sparkles},
};
export default function AiResponseStatus({result,transportMode}:{result?:Row;transportMode?:string}){
 const kind=responseKind(result,transportMode),item=descriptions[kind];if(!item)return null;
 const {title,description,Icon}=item;
 return <details className="ai-response-provenance" data-response-kind={kind} dir="rtl"><summary>جزئیات پاسخ</summary><div className="ai-response-status" aria-label="روش تهیه پاسخ"><span className="ai-response-status-icon"><Icon size={16} aria-hidden="true"/></span><div><strong>{title}</strong><small>{description}</small>{result?.fallbackReason&&kind!=='online'&&<small>{result.fallbackReason==='LOCAL_RESPONSE_DEADLINE'?'برای کاهش انتظار، پاسخ بررسی‌شده از منابع محلی ارائه شد.':'پاسخ از مسیر جایگزینِ مستند آماده شد.'}</small>}{kind==='online'&&result?.routing?.usedFreeFallback&&<small>از مسیر رایگان جایگزین استفاده شد.</small>}</div></div></details>;
}
