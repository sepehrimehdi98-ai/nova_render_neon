import {useEffect,useRef,useState} from 'react';
import {Mic,Pause,Play,Square,X} from 'lucide-react';
import './voice-dictation.css';
import {claimMic,freeMic} from '../src/lib/voice-mic-lease';
type Recognition={text?:string;partial?:string};
type Recognizer={push:(samples:Float32Array)=>Promise<Recognition>;finish:()=>Promise<Recognition>;close:()=>void};
type Engine=Window & {prepareVosk?:()=>Promise<unknown>;createVoskSession?:(rate:number)=>Promise<Recognizer>};
const voiceAsset=(name:string)=>new URL(`nova-voice/${name}`,new URL(import.meta.env.BASE_URL,location.origin)).href;
let engine:Promise<Engine>|undefined;
export function loadVoiceEngine(){
 if(!engine)engine=(async()=>{
  const voice=window as Engine;
  for(const name of ['runtime.js','transcribe.js']){
   if(name==='runtime.js'&&(window as Window & {Vosk?:unknown}).Vosk||name==='transcribe.js'&&voice.prepareVosk)continue;
   await new Promise<void>((resolve,reject)=>{const s=document.createElement('script');s.src=voiceAsset(name);s.onload=()=>resolve();s.onerror=()=>{s.remove();reject(Error('بارگیری موتور انجام نشد؛ دوباره تلاش کنید.'))};document.head.append(s)});
  }
  await voice.prepareVosk!();return voice;
 })().catch(e=>{engine=undefined;throw e});
 return engine;
}
type Session={
  audio:AudioContext;
  micLease:symbol;
  stream?:MediaStream;
  source?:MediaStreamAudioSourceNode;
  capture?:AudioWorkletNode;
  recognizer?:Recognizer;
  queue:Promise<void>;
  parts:string[];
  elapsed:number;
  started:number|null;
  timer?:number;
  finishTimer?:number;
  stopping:boolean;
};
let owner:Session|null=null;

function release(s:Session){
  clearInterval(s.timer);
  clearTimeout(s.finishTimer);
  s.capture?.port.close();
  s.capture?.disconnect();
  s.source?.disconnect();
  s.stream?.getTracks().forEach(track=>track.stop());
  void s.audio.close().catch(()=>{});
  if(s.recognizer){
    const recognizer=s.recognizer;
    void s.queue.finally(()=>recognizer.close());
  }
  if(owner===s)owner=null;
  freeMic(s.micLease);
}

export default function VoiceDictation({disabled,onText,onActive,onStart}:{
  disabled?:boolean;
  onText:(text:string,final:boolean)=>void;
  onActive:(active:boolean)=>void;
  onStart:()=>void;
}){
  const current=useRef<Session|null>(null);
  const callbacks=useRef({onText,onActive,onStart});
  callbacks.current={onText,onActive,onStart};
  const [phase,setPhase]=useState<'idle'|'loading'|'permission'|'recording'|'paused'|'processing'>('idle');
  const [seconds,setSeconds]=useState(0);
  const [status,setStatus]=useState('');
  const [progress,setProgress]=useState<number|null>(null);

  function complete(s:Session,message=''){
    if(current.current!==s)return;
    current.current=null;
    release(s);
    callbacks.current.onActive(false);
    setPhase('idle');
    setStatus(message);
  }

  useEffect(()=>()=>{
    const s=current.current;
    if(!s)return;
    current.current=null;
    release(s);
    callbacks.current.onActive(false);
  },[]);

  useEffect(()=>{
    function update(event:Event){
      const d=(event as CustomEvent).detail;
      if(current.current&&Number.isFinite(d?.loaded)&&d.size>0){
        setProgress(Math.max(0,Math.min(100,Math.round(d.loaded/d.size*100))));
      }
    }
    window.addEventListener('vosk-progress',update);
    return()=>window.removeEventListener('vosk-progress',update);
  },[]);

  async function finalize(s:Session,recognizer:Recognizer){
    clearTimeout(s.finishTimer);
    await s.queue;
    if(current.current!==s)return;
    try{
      const result=await recognizer.finish();
      if(current.current!==s)return;
      if(result.text?.trim())s.parts.push(result.text.trim());
      const text=s.parts.join(' ');
      if(text)callbacks.current.onText(text,true);
      complete(s,text?'':'گفتار قابل تشخیص پیدا نشد؛ نزدیک‌تر به میکروفون صحبت کنید.');
    }catch{
      complete(s,'تبدیل صدا انجام نشد؛ دوباره تلاش کنید.');
    }
  }

  function stop(s:Session){
    if(current.current!==s||s.stopping||!s.capture)return;
    s.stopping=true;
    if(s.started!==null)s.elapsed+=performance.now()-s.started;
    setSeconds(Math.min(60,Math.floor(s.elapsed/1000)));
    clearInterval(s.timer);
    setPhase('processing');
    s.capture.port.postMessage('finish');
    s.stream?.getTracks().forEach(track=>track.stop());
    s.finishTimer=window.setTimeout(()=>complete(s,'پایان دریافت صدا ناموفق بود؛ دوباره تلاش کنید.'),3000);
  }

  async function start(){
    if(disabled||current.current)return;
    if(owner){setStatus('ابتدا تایپ صوتی بلوک دیگر را پایان دهید.');return;}
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode){
      setStatus('تایپ صوتی زنده به یک مرورگر به‌روز و دسترسی میکروفون نیاز دارد.');
      return;
    }
    const micLease=claimMic();if(!micLease){setStatus('ابتدا جلسه صوتی دیگر را پایان دهید.');return;}
    let audio:AudioContext;
    try{audio=new AudioContext();}
    catch{freeMic(micLease);setStatus('راه‌اندازی دریافت صدا ناموفق بود.');return;}
    const s:Session={audio,micLease,queue:Promise.resolve(),parts:[],elapsed:0,started:null,stopping:false};
    current.current=s;
    owner=s;
    callbacks.current.onStart();
    callbacks.current.onActive(true);
    setSeconds(0);
    setProgress(null);
    setPhase('loading');
    setStatus('');
    try{
      const [voice]=await Promise.all([loadVoiceEngine(),audio.resume(),audio.audioWorklet.addModule(voiceAsset('capture.js?v=live-1'))]);
      if(current.current!==s)return;
      setPhase('permission');
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}});
      if(current.current!==s){stream.getTracks().forEach(track=>track.stop());return;}
      s.stream=stream;
      const recognizer=await voice.createVoskSession!(audio.sampleRate);
      if(current.current!==s){recognizer.close();return;}
      s.recognizer=recognizer;
      const capture=new AudioWorkletNode(audio,'nova-voice-capture');
      s.capture=capture;
      s.source=audio.createMediaStreamSource(stream);
      capture.onprocessorerror=()=>complete(s,'دریافت صدا ناموفق بود؛ دوباره تلاش کنید.');
      capture.port.onmessage=({data})=>{
        if(current.current!==s)return;
        if(data==='finished'){void finalize(s,recognizer);return;}
        s.queue=s.queue.then(async()=>{
          if(current.current!==s)return;
          const result=await recognizer.push(data);
          if(current.current!==s)return;
          if(result.text?.trim())s.parts.push(result.text.trim());
          callbacks.current.onText([...s.parts,result.partial?.trim()].filter(Boolean).join(' '),false);
        }).catch(()=>complete(s,'تبدیل صدا انجام نشد؛ دوباره تلاش کنید.'));
      };
      s.source.connect(capture);
      capture.connect(audio.destination);
      stream.getAudioTracks().forEach(track=>{
        track.onended=()=>stop(s);
        if(track.readyState==='ended')stop(s);
      });
      if(s.stopping)return;
      s.started=performance.now();
      setPhase('recording');
      s.timer=window.setInterval(()=>{
        const elapsed=s.elapsed+(s.started===null?0:performance.now()-s.started);
        setSeconds(Math.min(60,Math.floor(elapsed/1000)));
        if(elapsed>=60000)stop(s);
      },100);
    }catch(error){
      complete(s,error instanceof DOMException&&error.name==='NotAllowedError'
        ?'دسترسی به میکروفون رد شد؛ اجازه را در تنظیمات مرورگر فعال کنید.'
        :error instanceof DOMException&&error.name==='NotFoundError'?'میکروفونی پیدا نشد.'
        :error instanceof Error?error.message:'شروع تایپ صوتی ناموفق بود.');
    }
  }

  function pause(){
    const s=current.current;
    if(!s?.capture||s.stopping)return;
    if(s.started===null){
      s.started=performance.now();
      s.capture.port.postMessage('resume');
      setPhase('recording');
    }else{
      s.elapsed+=performance.now()-s.started;
      s.started=null;
      s.capture.port.postMessage('pause');
      setPhase('paused');
    }
  }

  const recording=phase==='recording'||phase==='paused';
  const elapsedLabel=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  return <div className="studio-voice" data-phase={phase}>
    <div className="studio-voice-controls">
      {phase==='idle'?<button type="button" className="studio-button" disabled={disabled} onClick={()=>void start()}><Mic size={17}/>تایپ صوتی</button>:<>
        {phase==='loading'?<>
          <svg className="voice-progress" viewBox="0 0 24 24" role="progressbar" aria-label="بارگیری مدل فارسی" aria-valuenow={progress??undefined} data-spinning={progress===null||progress===100}>
            <circle className="voice-progress-track" cx="12" cy="12" r="9"/>
            <circle cx="12" cy="12" r="9" pathLength="100" strokeDasharray={progress===null||progress===100?'25 100':`${progress} 100`}/>
          </svg>
          <span className="voice-phase">{progress===100?'در حال آماده‌سازی مدل':`بارگیری مدل فارسی${progress===null?'':` · ${progress.toLocaleString('fa-IR')}٪`}`}</span>
        </>:<span className="voice-phase" role="status">{phase==='permission'?'اجازه میکروفون':phase==='processing'?'تبدیل به متن':phase==='paused'?'مکث':'در حال دریافت صدا'}</span>}
        {recording&&<>
          <time dir="ltr" aria-label="مدت دریافت صدا">{elapsedLabel}</time>
          <button type="button" className="studio-button" onClick={pause}>{phase==='paused'?<Play size={16}/>:<Pause size={16}/>}{phase==='paused'?'ادامه':'مکث'}</button>
          <button type="button" className="studio-button voice-stop" onClick={()=>{if(current.current)stop(current.current);}}><Square size={14}/>پایان</button>
        </>}
        <button type="button" className="studio-icon-button" aria-label="لغو تایپ صوتی" onClick={()=>{if(current.current)complete(current.current);}}><X size={18}/></button>
      </>}
      {phase==='idle'&&seconds>0&&<time dir="ltr" aria-label="مدت نهایی دریافت صدا">{elapsedLabel}</time>}
    </div>
    {status&&<p role="status">{status}</p>}
  </div>;
}
