import {useEffect,useRef,useState} from 'react';
import {api,type Row} from '../src/live/api';
import './lesson-audio.css';

const MAX_BYTES=6_000_000;
const maxSeconds=120;
const types=['audio/webm','audio/mp4','audio/mpeg','audio/ogg','audio/wav'];
function format(file:Blob){
 const mime=file.type.split(';')[0];
 if(types.includes(mime))return mime;
 if(mime==='audio/x-wav')return 'audio/wav';
 if(file instanceof File)return ({webm:'audio/webm',m4a:'audio/mp4',mp4:'audio/mp4',mp3:'audio/mpeg',ogg:'audio/ogg',opus:'audio/ogg',wav:'audio/wav'} as Record<string,string>)[file.name.split('.').at(-1)?.toLowerCase()||'']||'';
 return '';
}
export default function LessonAudioEditor({course,title,titleId,description,source,disabled,onChange,onActive}:{
 course:string;title:string;titleId:string;description:string;source:string;disabled:boolean;
 onChange:(patch:{title?:string;content?:string;source?:string})=>void;onActive:(active:boolean)=>void;
}){
 const [phase,setPhase]=useState<'idle'|'starting'|'recording'|'preview'|'sending'>('idle');
 const [candidate,setCandidate]=useState<Blob|null>(null),[objectUrl,setObjectUrl]=useState('');
 const [seconds,setSeconds]=useState(0),[message,setMessage]=useState(''),[media,setMedia]=useState<Row>();
 const recorder=useRef<MediaRecorder|undefined>(undefined),stream=useRef<MediaStream|undefined>(undefined),timer=useRef<ReturnType<typeof setInterval>|undefined>(undefined);
 const generation=useRef(0),mounted=useRef(false),active=useRef(false);
 const onActiveRef=useRef(onActive);onActiveRef.current=onActive;
 const refreshRequest=useRef<AbortController|undefined>(undefined);
 function lock(value:boolean){if(active.current!==value){active.current=value;onActiveRef.current(value)}}
 function stopTracks(){clearInterval(timer.current);stream.current?.getTracks().forEach(track=>track.stop());stream.current=undefined}
 function clear(){generation.current++;if(recorder.current?.state==='recording')recorder.current.stop();recorder.current=undefined;stopTracks();setCandidate(null);setPhase('idle');lock(false)}
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;refreshRequest.current?.abort();if(recorder.current?.state==='recording')recorder.current.stop();stopTracks();lock(false)}},[]);
 useEffect(()=>{if(!candidate){setObjectUrl('');return}const url=URL.createObjectURL(candidate);setObjectUrl(url);return()=>URL.revokeObjectURL(url)},[candidate]);
 async function refresh(){
  refreshRequest.current?.abort();
  if(!source)return;
  const controller=new AbortController();refreshRequest.current=controller;
  try{const r=await api('/media',undefined,controller.signal);if(!controller.signal.aborted)setMedia(r.media.find((m:Row)=>'/api/platform/files/'+m.id===source))}
  catch(e){if(!controller.signal.aborted)setMessage(String(e))}
 }
 useEffect(()=>{setMedia(undefined);void refresh();return()=>refreshRequest.current?.abort()},[source]);
 function pick(file:Blob){
  if(!file.size||file.size>MAX_BYTES||!format(file)){setMessage('فایل صوتی معتبر و حداکثر ۶ مگابایت انتخاب کنید.');return false}
  lock(true);setCandidate(file);setPhase('preview');setMessage('پیش‌نمایش صدا. پس از شنیدن، آن را به درس اضافه کنید.');return true;
 }
 async function start(){
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setMessage('ضبط در این مرورگر در دسترس نیست. از بارگذاری فایل استفاده کنید.');return}
  const my=++generation.current;lock(true);setMessage('');setSeconds(0);setPhase('starting');
  try{
   const acquired=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!mounted.current||generation.current!==my){acquired.getTracks().forEach(t=>t.stop());return}
   stream.current=acquired;
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
   const rec=new MediaRecorder(acquired,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:64000});recorder.current=rec;
   const chunks:Blob[]=[];
   rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   rec.onstop=()=>{if(generation.current!==my||!mounted.current)return;recorder.current=undefined;stopTracks();
    const blob=new Blob(chunks,{type:rec.mimeType||chunks[0]?.type||''});
    if(!pick(blob)){setPhase('idle');lock(false)}
   };
   rec.onerror=()=>{if(generation.current!==my)return;clear();setMessage('ضبط ناموفق بود. دوباره تلاش کنید یا فایل بارگذاری کنید.')};
   rec.start(500);setPhase('recording');
   const began=Date.now();timer.current=setInterval(()=>{const elapsed=Math.floor((Date.now()-began)/1000);setSeconds(Math.min(maxSeconds,elapsed));if(elapsed>=maxSeconds&&rec.state==='recording')rec.stop()},250);
  }catch{if(generation.current!==my||!mounted.current)return;clear();setMessage('میکروفون در دسترس نیست یا مجوز داده نشده است. می‌توانید فایل بارگذاری کنید.')}
 }
 async function send(){
  if(!candidate||!title.trim()||!course)return;
  setPhase('sending');setMessage('در حال افزودن فایل به درس…');
  try{
   const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('فایل خوانده نشد.'));reader.readAsDataURL(candidate)});
   const r=await api('/media',{courseId:course,title:title.trim(),mime:format(candidate),content});
   if(!mounted.current)return;
   onChange({source:r.url});clear();setMessage('فایل به بلوک اضافه شد. پیش‌نویس را ذخیره کنید یا درس را منتشر کنید.');
  }catch(e){if(!mounted.current)return;setPhase('preview');setMessage(String(e))}
 }
 return <div className="studio-audio-editor">
  <label>عنوان صوت<input id={titleId} maxLength={200} value={title} onChange={e=>onChange({title:e.target.value})}/></label>
  <label>توضیح یا متن صوت (اختیاری)<textarea rows={2} maxLength={12000} value={description} onChange={e=>onChange({content:e.target.value})}/></label>
  {source&&<><audio controls preload="none" aria-label={'پیش‌نمایش '+title} src={source}/><div className="studio-audio-status"><span>{media?.publication?'منتشرشده در درس «'+media.publication.title+'»':'آمادهٔ انتشار همراه درس'}</span><button type="button" className="studio-button" onClick={()=>void refresh()}>تازه‌سازی</button></div>{media?.reason&&<p className="studio-audio-note"><strong>یادداشت مدیر: </strong>{media.reason}</p>}</>}
  {!course&&<p>ابتدا دورهٔ این درس را انتخاب کنید.</p>}
  {phase==='idle'&&<div className="studio-audio-actions"><button type="button" className="studio-button" disabled={disabled||!course} onClick={()=>void start()}>ضبط صدا</button><label>آپلود فایل صوتی<input type="file" disabled={disabled||!course} accept="audio/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,.mp3,.m4a,.webm,.ogg,.opus,.wav" onChange={e=>{const file=e.target.files?.[0];if(file)pick(file);e.target.value=''}}/></label></div>}
  {phase==='starting'&&<p>در انتظار دسترسی به میکروفون…</p>}
  {phase==='recording'&&<div className="studio-audio-actions"><span role="timer">در حال ضبط: {seconds.toLocaleString('fa-IR')} ثانیه</span><button type="button" className="studio-button" onClick={()=>{if(recorder.current?.state==='recording')recorder.current.stop()}}>پایان ضبط</button></div>}
  {phase==='preview'&&<><audio controls aria-label="پیش‌نمایش صدای جدید" src={objectUrl}/><button type="button" className="studio-button" disabled={!title.trim()} onClick={()=>void send()}>افزودن صدا به درس</button></>}
  {['starting','recording','preview'].includes(phase)&&<button type="button" className="studio-button" onClick={()=>{clear();setMessage('صدای جدید اضافه نشد.')}}>لغو صدای جدید</button>}
  <p role="status">{message}</p><small>ضبط تا ۲ دقیقه · فایل تا ۶ مگابایت · دانش‌آموز پس از انتشار درس به صدا دسترسی دارد</small>
 </div>;
}
