import {useEffect,useRef,useState} from 'react';
import {Mic,Pause,Play,Square,X} from 'lucide-react';
import './voice-dictation.css';
type Engine=Window & {prepareVosk?:()=>Promise<unknown>;transcribeWithVosk?:(blob:Blob,progress:(s:string)=>void)=>Promise<string>};
let engine:Promise<Engine>|undefined;
export function loadVoiceEngine(){
 if(!engine)engine=(async()=>{
  const voice=window as Engine;
  for(const name of ['runtime.js','transcribe.js']){
   if(name==='runtime.js'&&(window as Window & {Vosk?:unknown}).Vosk||name==='transcribe.js'&&voice.prepareVosk)continue;
   await new Promise<void>((resolve,reject)=>{const s=document.createElement('script');s.src=new URL(`nova-voice/${name}`,new URL(import.meta.env.BASE_URL,location.origin)).href;s.onload=()=>resolve();s.onerror=()=>{s.remove();reject(Error('بارگیری موتور انجام نشد؛ دوباره تلاش کنید.'))};document.head.append(s)});
  }
  await voice.prepareVosk!();return voice;
 })().catch(e=>{engine=undefined;throw e});
 return engine;
}
type Session={stream?:MediaStream;recorder?:MediaRecorder;timer?:number;started:number;elapsed:number;chunks:Blob[]};
let owner:Session|null=null;
export default function VoiceDictation({disabled,onText,onActive,onStart}:{disabled?:boolean;onText:(text:string)=>void;onActive:(active:boolean)=>void;onStart:()=>void}){
 const current=useRef<Session|null>(null),callbacks=useRef({onText,onActive,onStart});callbacks.current={onText,onActive,onStart};
 const [phase,setPhase]=useState<'idle'|'loading'|'permission'|'recording'|'paused'|'processing'>('idle'),[seconds,setSeconds]=useState(0),[status,setStatus]=useState(''),[progress,setProgress]=useState<number|null>(null);
 function release(s:Session){clearInterval(s.timer);s.stream?.getTracks().forEach(t=>t.stop());if(owner===s)owner=null;}
 function complete(s:Session,message:string){release(s);if(current.current!==s)return;current.current=null;setPhase('idle');setStatus(message);callbacks.current.onActive(false)}
 function cancel(){const s=current.current;if(!s)return;current.current=null;release(s);if(s.recorder&&s.recorder.state!=='inactive')s.recorder.stop();setPhase('idle');setStatus('تایپ صوتی لغو شد؛ متن قبلی حفظ شد.');callbacks.current.onActive(false)}
 useEffect(()=>()=>{const s=current.current;current.current=null;if(s){release(s);if(s.recorder&&s.recorder.state!=='inactive')s.recorder.stop()}callbacks.current.onActive(false)},[]);
 useEffect(()=>{const listener=(event:Event)=>{const d=(event as CustomEvent).detail;if(current.current&&d&&Number.isFinite(d.loaded)&&d.size>0)setProgress(Math.min(100,Math.round(d.loaded/d.size*100)))};window.addEventListener('vosk-progress',listener);return()=>window.removeEventListener('vosk-progress',listener)},[]);
 async function start(){
  if(disabled||current.current)return;
  if(owner){setStatus('ابتدا تایپ صوتی بلوک دیگر را پایان دهید.');return}
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){setStatus('میکروفون در این مرورگر در دسترس نیست؛ از HTTPS و مرورگر به‌روز استفاده کنید.');return}
  const s:Session={started:0,elapsed:0,chunks:[]};current.current=s;owner=s;callbacks.current.onStart();callbacks.current.onActive(true);setSeconds(0);setProgress(null);setPhase('loading');setStatus('آماده‌سازی مدل فارسی؛ بار اول حدود ۶۰ مگابایت دریافت می‌شود. هنوز صحبت نکنید.');
  try{
   const voice=await loadVoiceEngine();if(current.current!==s)return;
   setPhase('permission');setStatus('در انتظار اجازه میکروفون؛ هنوز صحبت نکنید.');
   s.stream=await navigator.mediaDevices.getUserMedia({audio:true});if(current.current!==s){release(s);return}
   const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
   const r=new MediaRecorder(s.stream,mime?{mimeType:mime}:undefined);s.recorder=r;
   s.stream.getAudioTracks().forEach(track=>{track.onended=()=>{if(current.current===s&&r.state!=='inactive')r.stop()}});
   r.ondataavailable=e=>{if(e.data.size)s.chunks.push(e.data)};
   r.onerror=()=>complete(s,'دریافت صدا ناموفق بود؛ دوباره تلاش کنید.');
   r.onstop=async()=>{
    release(s);if(current.current!==s)return;
    // Keep ownership through conversion, to prevent simultaneous model work.
    owner=s;setPhase('processing');setStatus('در حال تبدیل صدا به متن؛ کمی صبر کنید…');
    try{const text=(await voice.transcribeWithVosk!(new Blob(s.chunks,{type:r.mimeType}),()=>{})).trim();if(current.current!==s)return;if(!text)throw Error('گفتار قابل تشخیص پیدا نشد؛ نزدیک‌تر به میکروفون صحبت کنید.');callbacks.current.onText(text);complete(s,'متن در بلوک درج شد؛ آن را بررسی و سپس درس را ذخیره کنید.')}
    catch(e){complete(s,e instanceof Error?e.message:'تبدیل صدا انجام نشد.')}
   };
   r.start(250);s.started=performance.now();setPhase('recording');setStatus('در حال دریافت صدا؛ متن پس از پایان درج می‌شود.');
   s.timer=window.setInterval(()=>{if(current.current!==s)return;const ms=s.elapsed+(r.state==='recording'?performance.now()-s.started:0);setSeconds(Math.floor(ms/1000));if(ms>=60000&&r.state!=='inactive'){s.elapsed=ms;clearInterval(s.timer);r.stop()}},100);
  }catch(e){complete(s,e instanceof DOMException&&e.name==='NotAllowedError'?'دسترسی به میکروفون رد شد؛ اجازه را در تنظیمات مرورگر فعال کنید.':e instanceof DOMException&&e.name==='NotFoundError'?'میکروفونی پیدا نشد.':e instanceof Error?e.message:'شروع تایپ صوتی ناموفق بود.')}
 }
 function pause(){const s=current.current,r=s?.recorder;if(!s||!r)return;if(r.state==='recording'){s.elapsed+=performance.now()-s.started;r.pause();setPhase('paused');setStatus('مکث؛ ضبط و زمان‌سنج متوقف‌اند.')}else if(r.state==='paused'){r.resume();s.started=performance.now();setPhase('recording');setStatus('دریافت صدا ادامه دارد؛ متن پس از پایان درج می‌شود.')}}
 function stop(){const s=current.current,r=s?.recorder;if(!s||!r||r.state==='inactive')return;if(r.state==='recording')s.elapsed+=performance.now()-s.started;setSeconds(Math.floor(s.elapsed/1000));clearInterval(s.timer);r.stop()}
 const recording=phase==='recording'||phase==='paused',active=phase!=='idle';
 return <div className="studio-voice" data-phase={phase}>
  <div className="studio-voice-controls">{!active?<button type="button" className="studio-button" disabled={disabled} onClick={()=>void start()}><Mic size={17}/>تایپ صوتی</button>:<><span className={'voice-dot '+(phase==='recording'?'live':'')}/><span className="voice-phase">{phase==='loading'?'آماده‌سازی مدل':phase==='permission'?'اجازه میکروفون':phase==='processing'?'تبدیل به متن':phase==='paused'?'مکث':'در حال دریافت صدا'}</span><time dir="ltr" aria-label="مدت دریافت صدا">{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</time>{recording&&<><button type="button" className="studio-button" onClick={pause}>{phase==='paused'?<Play size={16}/>:<Pause size={16}/ >}{phase==='paused'?'ادامه':'مکث'}</button><button type="button" className="studio-button voice-stop" onClick={stop}><Square size={14}/>پایان</button></>}<button type="button" className="studio-icon-button" aria-label="لغو تایپ صوتی" onClick={cancel}><X size={18}/></button></>}{!active&&seconds>0&&<time dir="ltr" aria-label="مدت نهایی دریافت صدا">{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</time>}</div>
  {status&&<p role="status" aria-live="polite">{status}{phase==='loading'&&progress!==null?` (${progress}٪)`:''}</p>}
  {!status&&<small>فارسی · حداکثر ۶۰ ثانیه · تبدیل محلی صدا پس از پایان</small>}
 </div>
}
