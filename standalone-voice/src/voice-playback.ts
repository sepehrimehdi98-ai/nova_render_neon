// AudioContext can be paused by mobile OS/browser policies. Bound all waits
// and distinguish actual playback errors from intentional interruption.
function waitAudio<T>(work:Promise<T>,signal:AbortSignal,ms:number,message:string):Promise<T>{
  return new Promise((resolve,reject)=>{
    let settled=false;let timer:ReturnType<typeof setTimeout>;
    const complete=(error:unknown,value?:T)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);if(error)reject(error);else resolve(value as T);};
    const cancel=()=>complete(new DOMException('Cancelled','AbortError'));
    timer=setTimeout(()=>complete(Error(message)),ms);signal.addEventListener('abort',cancel,{once:true});
    work.then(v=>complete(null,v),()=>complete(Error(message)));if(signal.aborted)cancel();
  });
}
export async function playInContext(context:AudioContext,blob:Blob,signal:AbortSignal,onLevel?:(level:number)=>void,onStarted?:()=>void,beforeStart?:(signal:AbortSignal)=>Promise<void>){
  if(signal.aborted)return;
  if(context.state!=='running')await waitAudio(context.resume(),signal,2500,'پخش صوت در مرورگر فعال نشد؛ متن پاسخ حفظ شده است.');
  if(signal.aborted)return;
  const decoded=await waitAudio(blob.arrayBuffer().then(b=>context.decodeAudioData(b)),signal,5000,'فایل صوتی قابل پخش نیست؛ متن پاسخ حفظ شده است.');
  if(signal.aborted)return;
  if(!Number.isFinite(decoded.duration)||decoded.duration<=0||decoded.duration>60.1)throw Error('فایل صوتی قابل پخش نیست؛ متن پاسخ حفظ شده است.');
  if(beforeStart)await beforeStart(signal);
  if(signal.aborted)return;
  await new Promise<void>((resolve,reject)=>{
    const source=context.createBufferSource(),analyser=context.createAnalyser();source.buffer=decoded;analyser.fftSize=256;source.connect(analyser);analyser.connect(context.destination);
    const samples=new Float32Array(analyser.fftSize);let done=false,frame=0;let watchdog:ReturnType<typeof setTimeout>;
    function tick(){if(done)return;analyser.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;onLevel?.(Math.min(1,Math.sqrt(sum/samples.length)*8));frame=requestAnimationFrame(tick);}
    const finish=(error?:Error)=>{if(done)return;done=true;clearTimeout(watchdog);cancelAnimationFrame(frame);signal.removeEventListener('abort',cancel);source.onended=null;source.disconnect();analyser.disconnect();onLevel?.(0);if(error)reject(error);else resolve();};
    const cancel=()=>{try{source.stop();}catch{}finish();};source.onended=()=>finish();signal.addEventListener('abort',cancel,{once:true});
    watchdog=setTimeout(()=>{source.onended=null;try{source.stop();}catch{}finish(Error('پخش صوت کامل نشد؛ متن پاسخ حفظ شده است.'));},Math.ceil(decoded.duration*1000)+2500);
    try{if(signal.aborted)cancel();else{source.start();onStarted?.();tick();}}catch{finish(Error('پخش صوت در مرورگر ممکن نشد؛ متن پاسخ حفظ شده است.'));}
  });
}
