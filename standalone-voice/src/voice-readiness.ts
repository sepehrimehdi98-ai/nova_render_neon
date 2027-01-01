import {bounded,linked} from './voice-deadline.ts';
/** Read-only CPU readiness may cold-start. Retry transient readiness, never synthesis. */
export type VoiceReady = boolean | {ready:boolean;code?:string};
export type CheckReady = (signal:AbortSignal)=>Promise<VoiceReady>;
const transient=new Set(['voice_timeout','voice_unavailable','network_error']);
function pause(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new DOMException('Cancelled','AbortError'));return;}
  const cancel=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);reject(new DOMException('Cancelled','AbortError'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
  signal.addEventListener('abort',cancel,{once:true});
 });
}
export async function voiceReadyWithRecovery(check:CheckReady,signal:AbortSignal,delayMs=3200,probeDeadlineMs=4500):Promise<boolean>{
 // A failed readiness result is cached for 3s at Render. Waiting before
 // the single retry prevents a tight loop or a redundant probe.
 for(let i=0;i<2;i++){
  if(signal.aborted)return false;
  let result:VoiceReady;
  const probe=linked(signal);try{result=await bounded(Promise.resolve().then(()=>check(probe.controller.signal)),signal,probeDeadlineMs,'بررسی اتصال صوتی بیش از حد طول کشید.',()=>probe.controller.abort());}catch{if(signal.aborted)return false;result={ready:false,code:'network_error'};}finally{probe.close();}
  if(signal.aborted)return false;
  if(result===true||(typeof result==='object'&&result?.ready===true))return true;
  if(i===1||typeof result!=='object'||!result||!transient.has(result.code||''))return false;
  try{await pause(delayMs,signal);}catch{return false;}
 }
 return false;
}
