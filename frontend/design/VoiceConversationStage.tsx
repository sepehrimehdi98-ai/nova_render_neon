import {useEffect,useState} from 'react';
import {api} from '../src/live/api';
import {useVoiceConversation} from '../src/lib/use-voice-conversation';
import type {Context} from '../src/lib/voice-nova-adapter';
const phases:Record<string,string>={idle:'آماده شروع',loading:'در حال آماده‌سازی مدل و میکروفون',listening:'در حال گوش دادن',transcribing:'در حال تبدیل گفتار به متن',thinking:'در حال بررسی پرسش',preparing_audio:'در حال آماده‌سازی صوت',speaking:'در حال پاسخ صوتی',unavailable:'سرویس صوتی در دسترس نیست',stopped:'گفت‌وگو پایان یافت'};
/** Neutral staging harness only; final visual selection is intentionally not applied. */
export default function VoiceConversationStage({context}:{context:Context}){
 const requested=import.meta.env.VITE_NOVA_VOICE_STAGE==='true';const [configured,setConfigured]=useState(false),[auto,setAuto]=useState(false);const voice=useVoiceConversation(context,requested&&configured);
 useEffect(()=>{if(!requested)return;const c=new AbortController();api('/voice/status',undefined,c.signal).then(r=>{if(!c.signal.aborted)setConfigured(r.configured===true)}).catch(()=>{if(!c.signal.aborted)setConfigured(false)});return()=>c.abort();},[requested,context.role]);
 if(!requested)return null;
 const active=!['idle','stopped','unavailable'].includes(voice.phase);
 return <section dir="rtl" aria-label="آزمایش گفت‌وگوی صوتی" style={{border:'1px solid #d5ded5',padding:16,borderRadius:16,display:'grid',gap:12}}>
 <strong>گفت‌وگوی صوتی · محیط آزمایش</strong><p role="status">{configured?phases[voice.phase]:'سرویس صوتی تنظیم نشده است.'}</p>
 <label><input type="checkbox" checked={auto} disabled={active} onChange={e=>setAuto(e.target.checked)}/> ارسال خودکار پس از پایان صحبت</label>
 {!active?<button type="button" disabled={!configured} onClick={()=>void voice.start(auto)}>شروع گفت‌وگو</button>:<button type="button" onClick={voice.stop}>پایان گفت‌وگو</button>}
 {voice.partial&&<p aria-live="polite">{voice.partial}</p>}
 {voice.draft&&<><textarea aria-label="ویرایش متن گفتار" value={voice.draft} onChange={e=>voice.setDraft(e.target.value)}/><button type="button" onClick={voice.submit}>ارسال</button></>}
 {voice.question&&<p><b>شما: </b>{voice.question}</p>}{voice.answer&&<p><b>نووا: </b>{voice.answer}</p>}
 {voice.phase==='speaking'&&<button type="button" onClick={voice.interrupt}>توقف پاسخ صوتی و ادامه گفت‌وگو</button>}
 {voice.error&&<p role="alert">{voice.error}</p>}
 </section>;
}
