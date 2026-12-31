import {loadVoiceEngine} from './voice-runtime';
import {claimMic,freeMic} from './voice-mic-lease';
import {TurnDetector,usableTranscript,resemblesPlayback,unfinishedTranscript} from './voice-turn';
type Rec={push:(samples:Float32Array)=>Promise<{text?:string;partial?:string}>;finish:()=>Promise<{text?:string}>;close:()=>void};
export type CaptureCallbacks={partial:(t:string)=>void;utterance:(t:string)=>void;bargeIn:()=>void;playing:()=>boolean;playbackText:()=>string;error:(m:string)=>void;level?:(level:number)=>void};
export async function beginConversationCapture(cb:CaptureCallbacks,signal:AbortSignal){
  const lease=claimMic();if(!lease)throw Error('میکروفون در جلسه دیگری فعال است.');
  let context:AudioContext|undefined,stream:MediaStream|undefined,node:AudioWorkletNode|undefined,source:MediaStreamAudioSourceNode|undefined,rec:Rec|undefined,closed=false;
  let queue=Promise.resolve(),depth=0,parts:string[]=[],speech=false,interrupted=false,finalizing=false,playbackAtStart='',wasPlaying=false,lastPartial='';
  const detector=new TurnDetector();
  const stop=()=>{if(closed)return;closed=true;signal.removeEventListener('abort',stop);node?.port.close();node?.disconnect();source?.disconnect();stream?.getTracks().forEach(t=>t.stop());if(context)void context.close().catch(()=>{});const r=rec;void queue.finally(()=>r?.close()).catch(()=>{});freeMic(lease);};
  signal.addEventListener('abort',stop,{once:true});
  try{
    if(signal.aborted)throw new DOMException('Cancelled','AbortError');
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode)throw Error('مرورگر از گفت‌وگوی صوتی زنده پشتیبانی نمی‌کند.');
    context=new AudioContext(); // initially resumed from the explicit Start action
    const audio=context;const base=new URL(import.meta.env.BASE_URL,location.origin);
    const [engine]=await Promise.all([loadVoiceEngine(),audio.resume(),audio.audioWorklet.addModule(new URL('nova-voice/capture.js?v=live-1',base).href)]);
    if(closed)throw new DOMException('Cancelled','AbortError');
    const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    if(closed){mic.getTracks().forEach(t=>t.stop());throw new DOMException('Cancelled','AbortError');}stream=mic;
    const create=()=>engine.createVoskSession!(audio.sampleRate);const first=await create();if(closed){first.close();throw new DOMException('Cancelled','AbortError');}rec=first;
    node=new AudioWorkletNode(audio,'nova-voice-capture');source=audio.createMediaStreamSource(stream);source.connect(node);node.connect(audio.destination);
    stream.getAudioTracks().forEach(t=>t.onended=()=>{if(!closed){cb.error('میکروفون قطع شد.');stop();}});
    node.onprocessorerror=()=>{if(!closed){cb.error('دریافت صدا متوقف شد.');stop();}};
    node.port.onmessage=({data})=>{
      if(closed||finalizing||!(data instanceof Float32Array))return;
      if(depth>=24){cb.error('پردازش میکروفون عقب افتاد؛ جلسه را دوباره آغاز کنید.');stop();return;}
      if(!cb.playing()){let power=0;for(const x of data)power+=x*x;cb.level?.(Math.min(1,Math.sqrt(power/data.length)*8));}
      const event=detector.update(data,audio.sampleRate,cb.playing(),unfinishedTranscript(lastPartial));depth++;
      if(event==='speech-start'){parts=[];lastPartial='';speech=true;wasPlaying=cb.playing();playbackAtStart=wasPlaying?cb.playbackText():'';interrupted=false;}
      if(event==='speech-end')finalizing=true;
      queue=queue.then(async()=>{
        if(closed||!rec)return;const result=await rec.push(data);if(closed)return;
        if(result.text?.trim())parts.push(result.text.trim());const partial=[...parts,result.partial?.trim()].filter(Boolean).join(' ');
        if(speech){lastPartial=partial;cb.partial(partial);
          if(wasPlaying&&!interrupted&&usableTranscript(partial)&&!resemblesPlayback(partial,playbackAtStart)){interrupted=true;cb.bargeIn();}}
        if(event==='speech-end'){
          const final=await rec.finish();if(closed)return;if(final.text?.trim())parts.push(final.text.trim());const t=parts.join(' ');const old=rec;rec=undefined;old.close();rec=await create();if(closed){rec.close();return;}
          const accept=speech&&usableTranscript(t)&&(!wasPlaying||!resemblesPlayback(t,playbackAtStart));parts=[];lastPartial='';speech=false;finalizing=false;detector.reset();cb.partial('');
          if(accept){if(wasPlaying&&!interrupted)cb.bargeIn();cb.utterance(t);}
        }
      }).catch(()=>{if(!closed){cb.error('تبدیل صدای فارسی متوقف شد؛ دوباره تلاش کنید.');stop();}}).finally(()=>{depth--;});
    };
    return {stop,audio};
  }catch(e){stop();throw e;}
}
export async function playInContext(context:AudioContext,blob:Blob,signal:AbortSignal,onLevel?:(level:number)=>void){
  if(signal.aborted)return;const decoded=await context.decodeAudioData(await blob.arrayBuffer());if(signal.aborted)return;
  await new Promise<void>((resolve,reject)=>{
    const source=context.createBufferSource(),analyser=context.createAnalyser();source.buffer=decoded;analyser.fftSize=256;source.connect(analyser);analyser.connect(context.destination);
    const samples=new Float32Array(analyser.fftSize);let done=false,frame=0;
    function tick(){if(done)return;analyser.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;onLevel?.(Math.min(1,Math.sqrt(sum/samples.length)*8));frame=requestAnimationFrame(tick);}
    const finish=()=>{if(done)return;done=true;cancelAnimationFrame(frame);signal.removeEventListener('abort',cancel);source.onended=null;source.disconnect();analyser.disconnect();onLevel?.(0);resolve();};
    const cancel=()=>{try{source.stop();}catch{}finish();};source.onended=finish;signal.addEventListener('abort',cancel,{once:true});
    try{if(signal.aborted)cancel();else{source.start();tick();}}catch(e){finish();reject(e);}
  });
}
