import {loadVoiceEngine} from './voice-runtime';
import {claimMic,freeMic} from './voice-mic-lease';
import {RecoveringVoiceTurnManager} from './voice-turn-manager';
import {bounded} from './voice-deadline.ts';
export type CaptureCallbacks={activity?:(active:boolean)=>void;partial:(t:string)=>void;utterance:(t:string)=>void;bargeIn:()=>void;playing:()=>boolean;playbackText:()=>string;error:(m:string)=>void;recovered?:(m:string)=>void;level?:(level:number)=>void};
export async function beginConversationCapture(cb:CaptureCallbacks,signal:AbortSignal){
  const lease=claimMic();if(!lease)throw Error('میکروفون در جلسه دیگری فعال است.');
  let context:AudioContext|undefined,stream:MediaStream|undefined,node:AudioWorkletNode|undefined,source:MediaStreamAudioSourceNode|undefined,manager:RecoveringVoiceTurnManager|undefined,closed=false;
  const stop=()=>{if(closed)return;closed=true;signal.removeEventListener('abort',stop);node?.port.close();node?.disconnect();source?.disconnect();stream?.getTracks().forEach(t=>t.stop());if(context)void context.close().catch(()=>{});manager?.stop();freeMic(lease);};
  signal.addEventListener('abort',stop,{once:true});
  try{
    if(signal.aborted)throw new DOMException('Cancelled','AbortError');
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode)throw Error('مرورگر از گفت‌وگوی صوتی زنده پشتیبانی نمی‌کند.');
    context=new AudioContext(); // initially resumed from the explicit Start action
    const audio=context;const base=new URL(import.meta.env.BASE_URL,location.origin);
    const [engine]=await bounded(Promise.all([loadVoiceEngine(),bounded(audio.resume(),signal,5000,'مرورگر اجازهٔ شروع صوت را نداد.'),bounded(audio.audioWorklet.addModule(new URL('nova-voice/capture.js?v=live-1',base).href),signal,15000,'موتور دریافت صدا آماده نشد.')]),signal,120000,'بارگیری مدل فارسی بیش از حد طول کشید؛ دوباره تلاش کنید.');
    if(closed)throw new DOMException('Cancelled','AbortError');
    const pendingMic=navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).then(m=>{if(closed||signal.aborted){m.getTracks().forEach(t=>t.stop());throw new DOMException('Cancelled','AbortError');}return m;});
    const mic=await bounded(pendingMic,signal,45000,'دسترسی به میکروفون به‌موقع تأیید نشد.');
    if(closed){mic.getTracks().forEach(t=>t.stop());throw new DOMException('Cancelled','AbortError');}stream=mic;
    const create=()=>engine.createVoskSession!(audio.sampleRate);const first=await bounded(create().then(r=>{if(closed||signal.aborted){r.close();throw new DOMException('Cancelled','AbortError');}return r;}),signal,10000,'تشخیص‌دهندهٔ فارسی آماده نشد.');if(closed){first.close();throw new DOMException('Cancelled','AbortError');}first.close();
    manager=new RecoveringVoiceTurnManager(create,{activity:cb.activity,partial:cb.partial,utterance:cb.utterance,bargeIn:cb.bargeIn,recovered:m=>{if(!closed)cb.recovered?.(m);},error:m=>{if(!closed){cb.error(m);stop();}}});
    node=new AudioWorkletNode(audio,'nova-voice-capture');source=audio.createMediaStreamSource(stream);source.connect(node);node.connect(audio.destination);
    stream.getAudioTracks().forEach(t=>t.onended=()=>{if(!closed){cb.error('میکروفون قطع شد.');stop();}});
    node.onprocessorerror=()=>{if(!closed){cb.error('دریافت صدا متوقف شد.');stop();}};
    node.port.onmessage=({data})=>{
      if(closed||!(data instanceof Float32Array))return;
      if(!cb.playing()){let power=0;for(const x of data)power+=x*x;cb.level?.(Math.min(1,Math.sqrt(power/data.length)*8));}
      manager?.push({samples:data,rate:audio.sampleRate,playing:cb.playing(),playback:cb.playbackText()});
    };
    return {stop,audio};
  }catch(e){stop();throw e;}
}
export {playInContext} from './voice-playback';
