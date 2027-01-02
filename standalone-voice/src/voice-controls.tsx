import {Mic,Square,AudioLines,Globe2,VolumeX} from 'lucide-react';
import {useLayoutEffect,useRef,useState} from 'react';
import {AuraField} from './vendor/voiceorbs/orbe/aura-field/aura-field';
import {mapAuraPhase,auraLevel,auraSize} from './aura-bridge';
import './nova-voice.css';
export type Language='fa'|'en';
const copy={fa:{title:'نوا',subtitle:'Nova · گفت‌وگوی صوتی',idle:'گفت‌وگو با نوا',loading:'آماده‌سازی میکروفون و مدل فارسی',listening:'در حال گوش دادن',transcribing:'در حال تبدیل گفتار به متن',thinking:'در حال بررسی پرسش',preparing_audio:'در حال آماده‌سازی صوت',speaking:'در حال پاسخ صوتی',unavailable:'سرویس صوتی در دسترس نیست',stopped:'گفت‌وگو پایان یافت',notReady:'پس از ورود، میکروفون فعال می‌شود.',textOnly:'ورودی صوتی فارسی در دسترس است؛ پاسخ‌ها فعلاً متنی هستند.',start:'شروع گفت‌وگوی صوتی',stop:'پایان گفت‌وگو',interrupt:'توقف پاسخ صوتی',auto:'ارسال خودکار پس از مکث',manual:'پیش از ارسال، متن را بررسی کنید.',hint:'مکث کوتاه باعث ارسال نمی‌شود؛ پرسش پس از پایان گفتار ارسال خواهد شد. اگر پرسش تازه‌ای بپرسید، نوا پس از تشخیص کامل آن نوبت را تغییر می‌دهد.',draft:'بازبینی گفتار',send:'ارسال پرسش',example:'نمونه پرسش',language:'English',safe:'میکروفون فقط در این جلسه فعال است.',current:'در حال خواندن',settings:'تنظیمات صوت'},en:{title:'نوا',subtitle:'Nova · Voice conversation',idle:'Talk with Nova',loading:'Preparing Persian voice recognition',listening:'Listening',transcribing:'Transcribing speech',thinking:'Reviewing your question',preparing_audio:'Preparing audio',speaking:'Speaking',unavailable:'Voice temporarily unavailable',stopped:'Conversation ended',notReady:'Unlock the demo to use your microphone.',textOnly:'Persian voice input is available; replies are currently written.',start:'Start voice conversation',stop:'End conversation',interrupt:'Interrupt response',auto:'Send automatically after a pause',manual:'Review the transcript before sending.',hint:'Short thinking pauses are preserved. A new complete utterance changes the turn, without interruption from partial words.',draft:'Review transcript',send:'Send question',example:'Example question',language:'فارسی',safe:'Microphone active only in this session.',current:'Reading aloud',settings:'Voice settings'}} as const;
const heights=[.22,.42,.68,.38,.82,.52,1,.65,.34,.70,.9,.42,.58,.84,.38,.62,.26];
export function NovaVoiceWave({level=0,phase}:{level:number;phase:string}){
 const live=phase==='listening'||phase==='speaking';const energy=live?Math.max(0,Math.min(1,level)):0;
 return <span className="nvoice-wave" aria-hidden="true" data-live={live}>{heights.map((height,i)=><i key={i} style={{height:`${Math.round(4+height*25*energy)}px`,opacity:live?.35+height*.65:.24}}/>)}</span>;
}
export function NovaParticleWave({level,phase}:{level:number;phase:string}){
 const host=useRef<HTMLDivElement>(null),levelRef=useRef(0),[size,setSize]=useState(52);
 const state=mapAuraPhase(phase),speed=phase==='idle'||phase==='stopped'?0:.82;
 useLayoutEffect(()=>{levelRef.current=auraLevel(phase,level);},[phase,level]);
 useLayoutEffect(()=>{const el=host.current;if(!el)return;const measure=()=>{const r=el.getBoundingClientRect();setSize(auraSize(r.width,r.height,window.innerWidth,window.innerHeight));};measure();const ro=new ResizeObserver(measure);ro.observe(el);window.addEventListener('resize',measure);return()=>{ro.disconnect();window.removeEventListener('resize',measure);};},[]);
 return <div ref={host} className="nvoice-particle-field" data-motion-phase={phase} data-renderer="voiceorbs-aura-field" aria-hidden="true"><AuraField state={state} size={size} speed={speed} colorFrom="#078579" colorTo="#6772cd" levelRef={levelRef} label="Aura Field"/></div>;
}
export function voiceExample(course:string,lang:Language){if(/زیست|biology|science/i.test(course))return lang==='en'?'Why does oxygen move from the lungs into the blood?':'چرا اکسیژن از کیسه‌های هوایی وارد خون می‌شود؟';if(/فیزیک|physics/i.test(course))return lang==='en'?'Why does a moving object slow down?':'چرا سرعت یک جسم متحرک کم می‌شود؟';if(/زبان|english|language/i.test(course))return lang==='en'?'When do we use the simple past tense?':'چه زمانی از گذشتهٔ ساده استفاده می‌کنیم؟';return lang==='en'?'Explain this topic with a simple example.':'این مبحث را با یک مثال ساده توضیح بده.';}
type PanelProps={hideLanguage?:boolean;lang:Language;setLang:(l:Language)=>void;configured:boolean;audioConfigured:boolean;disabled?:boolean;phase:string;progress?:number|null;modelDownloaded?:boolean;level:number;partial:string;spoken:string;error:string;start:()=>void;stop:()=>void;interrupt:()=>void;};
export function NovaVoiceControls(p:PanelProps){
 const l=copy[p.lang],active=!['idle','stopped','unavailable'].includes(p.phase);const current=(l as Record<string,string>)[p.phase]||l.idle;
 return <section className={active?"nvoice nvoice-active":"nvoice"} dir={p.lang==='fa'?'rtl':'ltr'} lang={p.lang} data-phase={p.phase} aria-label={l.subtitle}>
  <NovaParticleWave level={p.level} phase={p.phase}/>
  <div className="nvoice-row">
   <div className="nvoice-ident"><span className="nvoice-mark" aria-hidden="true"><AudioLines size={18}/></span><div><strong role="status" aria-live="polite">{active||p.phase==='stopped'||p.phase==='unavailable'?current:l.idle}</strong>{!active&&<small>{l.title} · Nova</small>}</div></div>
   <div className="nvoice-buttons">{!active&&!p.hideLanguage&&<button type="button" className="nvoice-icon nvoice-lang" onClick={()=>p.setLang(p.lang==='fa'?'en':'fa')} aria-label={l.language}><Globe2 size={16}/><span>{l.language}</span></button>}
   {!active?<button type="button" className="nvoice-start" disabled={!p.configured||p.disabled} onClick={p.start} aria-label={l.start}><Mic size={18}/><span>{l.start}</span></button>:<>{p.audioConfigured&&<button type="button" className="nvoice-icon" disabled={p.phase!=='speaking'&&p.phase!=='preparing_audio'&&p.phase!=='thinking'} onClick={p.interrupt} aria-label={l.interrupt}><VolumeX size={18}/></button>}<button type="button" className="nvoice-stop" onClick={p.stop} aria-label={l.stop}><Square size={15} fill="currentColor"/></button></>}</div>
  </div>
  {!p.configured?<div aria-live="polite" className="nvoice-status">{l.notReady}</div>:!p.audioConfigured?<div className="nvoice-status">{l.textOnly}</div>:null}
  {active&&p.partial&&<p className="nvoice-transcript" dir="auto" aria-label={l.draft}>{p.partial}</p>}
  {active&&p.spoken&&<div className="nvoice-spoken" dir="auto" aria-label={l.current}><p>{p.spoken}</p></div>}
  {p.configured&&!active&&<p className="nvoice-hint">{l.auto}. {l.safe}</p>}
  {active&&p.phase==='loading'&&<div className="nvoice-loading" aria-live="polite">
    <span>{p.modelDownloaded?(p.lang==='fa'?'در حال راه‌اندازی مدل فارسی…':'Starting Persian recognition…'):(p.lang==='fa'?'آماده‌سازی مدل فارسی؛ دریافت اولیه ۵۳ مگابایت':'Preparing Persian recognition; first download 53 MB')}</span>
    {p.progress!=null&&<progress value={p.progress} max={100} aria-label={p.lang==='fa'?'پیشرفت بارگیری':'Download progress'}/>}
    {p.progress!=null&&!p.modelDownloaded&&<small>{p.lang==='fa'?p.progress.toLocaleString('fa-IR'):p.progress}%</small>}
  </div>}
  {active&&p.phase==='loading'&&<p className="nvoice-hint">{l.hint} {l.safe}</p>}
  {p.error&&<p role="alert" className="nvoice-error">{p.lang==='en'?'Voice issue: the written answer remains available. ':''}{p.error}</p>}
 </section>;
}
