import {useEffect,useState} from 'react';
import {Mic,Square,AudioLines,Send,Globe2,VolumeX,Settings2} from 'lucide-react';
import './nova-voice.css';
export type Language='fa'|'en';
const copy={fa:{title:'نوا',subtitle:'Nova · گفت‌وگوی صوتی',idle:'گفت‌وگو با نوا',loading:'آماده‌سازی میکروفون و مدل فارسی',listening:'در حال گوش دادن',transcribing:'در حال تبدیل گفتار به متن',thinking:'در حال بررسی پرسش',preparing_audio:'در حال آماده‌سازی صوت',speaking:'در حال پاسخ صوتی',unavailable:'سرویس صوتی در دسترس نیست',stopped:'گفت‌وگو پایان یافت',notReady:'صوت هنوز تنظیم نشده است.',start:'شروع گفت‌وگوی صوتی',stop:'پایان گفت‌وگو',interrupt:'توقف پاسخ صوتی',auto:'ارسال خودکار پس از مکث',manual:'پیش از ارسال، متن را بررسی کنید.',hint:'صدای فارسی؛ هنگام مکث، پرسش ارسال می‌شود. در هر زمان می‌توانید صحبت را قطع کنید.',draft:'بازبینی گفتار',send:'ارسال پرسش',example:'نمونه پرسش',language:'English',safe:'میکروفون فقط در این جلسه فعال است.',current:'در حال خواندن',settings:'تنظیمات صوت'},en:{title:'نوا',subtitle:'Nova · Voice conversation',idle:'Talk with Nova',loading:'Preparing Persian voice recognition',listening:'Listening',transcribing:'Transcribing speech',thinking:'Reviewing your question',preparing_audio:'Preparing audio',speaking:'Speaking',unavailable:'Voice temporarily unavailable',stopped:'Conversation ended',notReady:'Voice service is not configured yet.',start:'Start voice conversation',stop:'End conversation',interrupt:'Interrupt response',auto:'Send automatically after a pause',manual:'Review the transcript before sending.',hint:'Persian speech recognition. Pause to send your question; speak again to interrupt.',draft:'Review transcript',send:'Send question',example:'Example question',language:'فارسی',safe:'Microphone active only in this session.',current:'Reading aloud',settings:'Voice settings'}} as const;
const heights=[.22,.42,.68,.38,.82,.52,1,.65,.34,.70,.9,.42,.58,.84,.38,.62,.26];
export function NovaVoiceWave({level=0,phase}:{level:number;phase:string}){
 const live=phase==='listening'||phase==='speaking';const energy=live?Math.max(0,Math.min(1,level)):0;
 return <span className="nvoice-wave" aria-hidden="true" data-live={live}>{heights.map((height,i)=><i key={i} style={{height:`${Math.round(4+height*25*energy)}px`,opacity:live?.35+height*.65:.24}}/>)}</span>;
}
export function voiceExample(course:string,lang:Language){if(/زیست|biology|science/i.test(course))return lang==='en'?'Why does oxygen move from the lungs into the blood?':'چرا اکسیژن از کیسه‌های هوایی وارد خون می‌شود؟';if(/فیزیک|physics/i.test(course))return lang==='en'?'Why does a moving object slow down?':'چرا سرعت یک جسم متحرک کم می‌شود؟';if(/زبان|english|language/i.test(course))return lang==='en'?'When do we use the simple past tense?':'چه زمانی از گذشتهٔ ساده استفاده می‌کنیم؟';return lang==='en'?'Explain this topic with a simple example.':'این مبحث را با یک مثال ساده توضیح بده.';}
type PanelProps={hideLanguage?:boolean;lang:Language;setLang:(l:Language)=>void;configured:boolean;disabled?:boolean;phase:string;level:number;partial:string;draft:string;spoken:string;error:string;auto:boolean;setAuto:(v:boolean)=>void;courseLabel?:string;setDraft:(v:string)=>void;start:()=>void;stop:()=>void;interrupt:()=>void;submit:()=>void;onExample?:(text:string)=>void;};
export function NovaVoiceControls(p:PanelProps){
 const l=copy[p.lang],active=!['idle','stopped','unavailable'].includes(p.phase),[details,setDetails]=useState(false);const current=(l as Record<string,string>)[p.phase]||l.idle;
 useEffect(()=>{if(active)setDetails(false)},[active]);
 return <section className="nvoice" dir={p.lang==='fa'?'rtl':'ltr'} lang={p.lang} data-phase={p.phase} aria-label={l.subtitle}>
  <div className="nvoice-row">
   <div className="nvoice-ident"><span className="nvoice-mark" aria-hidden="true"><AudioLines size={18}/></span><div><strong role="status" aria-live="polite">{active?current:l.idle}</strong>{!active&&<small>{l.title} · Nova</small>}</div></div>
   {active&&<NovaVoiceWave level={p.level} phase={p.phase}/>}
   <div className="nvoice-buttons">{!active&&!p.hideLanguage&&<button type="button" className="nvoice-icon nvoice-lang" onClick={()=>p.setLang(p.lang==='fa'?'en':'fa')} aria-label={l.language}><Globe2 size={16}/><span>{l.language}</span></button>}
   {!active?<button type="button" className="nvoice-start" disabled={!p.configured||p.disabled} onClick={p.start} aria-label={l.start}><Mic size={18}/><span>{l.start}</span></button>:<><button type="button" className="nvoice-icon" disabled={p.phase!=='speaking'&&p.phase!=='preparing_audio'&&p.phase!=='thinking'} onClick={p.interrupt} aria-label={l.interrupt}><VolumeX size={18}/></button><button type="button" className="nvoice-stop" onClick={p.stop} aria-label={l.stop}><Square size={15} fill="currentColor"/></button></>}</div>
  </div>
  {!p.configured&&<div aria-live="polite" className="nvoice-status">{l.notReady}</div>}
  {active&&p.partial&&<p className="nvoice-transcript" dir="auto" aria-label={l.draft}>{p.partial}</p>}
  {active&&p.spoken&&<div className="nvoice-spoken" dir="auto" aria-label={l.current}><p>{p.spoken}</p></div>}
  {active&&p.draft&&<div className="nvoice-draft"><textarea aria-label={l.draft} dir="auto" rows={2} value={p.draft} onChange={e=>p.setDraft(e.target.value)}/><button type="button" onClick={p.submit} disabled={!p.draft.trim()} aria-label={l.send}><Send size={18}/></button></div>}
  {!active&&p.configured&&<div className="nvoice-settings"><label><input type="checkbox" checked={p.auto} onChange={e=>p.setAuto(e.target.checked)}/>{l.auto}</label><button type="button" className="nvoice-toggle" onClick={()=>setDetails(!details)} aria-expanded={details} aria-label={l.settings}><Settings2 size={16}/></button></div>}
  {(details||active&&p.phase==='loading')&&<p className="nvoice-hint">{p.auto?l.hint:l.manual} {l.safe}</p>}
  {!active&&details&&p.onExample&&<button type="button" className="nvoice-example" onClick={()=>p.onExample?.(voiceExample(p.courseLabel||'',p.lang))}><small>{l.example}</small><span>{voiceExample(p.courseLabel||'',p.lang)}</span></button>}
  {p.error&&<p role="alert" className="nvoice-error">{p.lang==='en'?'Voice issue: the written answer remains available. ':''}{p.error}</p>}
 </section>;
}
