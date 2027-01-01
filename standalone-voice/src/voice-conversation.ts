import {usableTranscript,voiceSegments,completedSpeechPrefix} from './voice-turn.ts';
import {voiceReadyWithRecovery,type CheckReady} from './voice-readiness.ts';
export type VoicePhase='idle'|'listening'|'transcribing'|'thinking'|'preparing_audio'|'speaking'|'unavailable'|'stopped';
export type VoiceAnswerPart={text:string;approved:boolean};
export type VoiceDependencies={ready?:CheckReady; readinessRetryDelayMs?:number;answer:(question:string,signal:AbortSignal)=>AsyncIterable<VoiceAnswerPart>;synthesize:(text:string,signal:AbortSignal)=>Promise<Blob>;play:(audio:Blob,signal:AbortSignal)=>Promise<void>;phase:(p:VoicePhase)=>void;onAnswer:(t:string)=>void;onSpoken?:(t:string)=>void;onError:(message:string)=>void;onAudioError?:(message:string)=>void};
const cancelled=(s:AbortSignal)=>{if(s.aborted)throw new DOMException('Cancelled','AbortError');};
/** Playback queue owns a single request/turn. New microphone activity invalidates all stale outputs. */
export class VoiceConversation {
  private active?:AbortController; private generation=0; private enabled=false; private lastAnswer='';
  private synthLease:Promise<void>=Promise.resolve();private playLease:Promise<void>=Promise.resolve();
  constructor(private deps:VoiceDependencies,private readonly audioEnabled=true){}
  start(){this.enabled=true;this.deps.phase('listening');}
  stop(){this.enabled=false;this.generation++;this.active?.abort();this.active=undefined;this.deps.onSpoken?.('');this.deps.phase('stopped');}
  interrupt(){if(!this.enabled)return;this.generation++;this.active?.abort();this.active=undefined;this.deps.onSpoken?.('');this.deps.phase('listening');}
  private async exclusive<T>(kind:'synthLease'|'playLease',signal:AbortSignal,work:()=>Promise<T>):Promise<T>{
    const prior=this[kind];let release!:()=>void;
    const held=new Promise<void>(r=>release=r);
    this[kind]=prior.catch(()=>{}).then(()=>held);
    try{
      await new Promise<void>((resolve,reject)=>{
        let done=false;let timer:ReturnType<typeof setTimeout>;
        const finish=(e?:Error)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);e?reject(e):resolve();};
        const cancel=()=>finish(new DOMException('Cancelled','AbortError'));
        timer=setTimeout(()=>finish(Error('پخش قبلی هنوز آزاد نشده است؛ متن پاسخ حفظ شده است.')),2500);
        signal.addEventListener('abort',cancel,{once:true});prior.then(()=>finish(),()=>finish());
        if(signal.aborted)cancel();
      });
      cancelled(signal);return await work();
    }finally{release();}
  }
  get answerText(){return this.lastAnswer;}
  async submit(question:string){
    if(!this.enabled||!usableTranscript(question))return false;
    this.active?.abort();const id=++this.generation,controller=new AbortController();this.active=controller;
    const signal=controller.signal;const readiness=this.audioEnabled&&this.deps.ready?voiceReadyWithRecovery(this.deps.ready,signal,this.deps.readinessRetryDelayMs):Promise.resolve(this.audioEnabled);this.lastAnswer='';this.deps.onSpoken?.('');this.deps.phase('thinking');
    let full='',buffer='',queued=0,audioFailed=false,playbackFailed=false,playing=false,omitted=false;
    let synthTail:Promise<unknown>=Promise.resolve(),playTail:Promise<void>=Promise.resolve(),olderPlay:Promise<void>=Promise.resolve();
    const audioNotice=(message:string)=>{if(id===this.generation&&!signal.aborted)(this.deps.onAudioError||this.deps.onError)(message);};
    const enqueue=(segment:string)=>{
      if(!this.audioEnabled||!segment.trim()||audioFailed)return;if(queued>=8){omitted=true;return;}queued++;
      const previousPlayback=playTail,backpressure=olderPlay;
      const audio=Promise.all([synthTail,backpressure]).then(async()=>{
        cancelled(signal);if(audioFailed)return undefined;
        if(!await readiness){audioFailed=true;audioNotice('اتصال صوتی فعلاً برقرار نیست؛ پاسخ متنی حفظ شده است.');return undefined;}cancelled(signal);
        if(!playing)this.deps.phase('preparing_audio');
        try{return await this.exclusive('synthLease',signal,()=>this.deps.synthesize(segment,signal));}
        catch(e){if(!signal.aborted){audioFailed=true;audioNotice(e instanceof Error&&e.message?e.message:'پخش صوت در دسترس نیست؛ متن پاسخ حفظ شده است.');}return undefined;}
      }).catch(()=>undefined);
      synthTail=audio;olderPlay=previousPlayback;
      playTail=previousPlayback.then(async()=>{
        const wav=await audio;if(!wav||playbackFailed||signal.aborted||id!==this.generation)return;
        try{await this.exclusive('playLease',signal,async()=>{cancelled(signal);playing=true;this.deps.onSpoken?.(segment);this.deps.phase('speaking');await this.deps.play(wav,signal);});}catch(e){if(!signal.aborted){audioFailed=true;playbackFailed=true;audioNotice(e instanceof Error&&e.message?e.message:'پخش صوت در دسترس نیست؛ متن پاسخ حفظ شده است.');}}
        finally{playing=false;if(id===this.generation&&!signal.aborted){this.deps.onSpoken?.('');this.deps.phase('preparing_audio');}}
      });
    };
    try{
      for await(const part of this.deps.answer(question,signal)){
        cancelled(signal);if(id!==this.generation)return false;
        if(!part.approved||typeof part.text!=='string')continue; // do not voice unverified raw model tokens
        full+=part.text;this.lastAnswer=full;this.deps.onAnswer(full);buffer+=part.text;
        // Only speak completed sentences or explicit safe chunks, not partial words.
        const consumed=completedSpeechPrefix(buffer);
        if(consumed>0){for(const s of voiceSegments(buffer.slice(0,consumed)))enqueue(s);buffer=buffer.slice(consumed);}
      }
      if(!full.trim())throw Error('پاسخ تأییدشده‌ای دریافت نشد.');
      for(const s of voiceSegments(buffer))enqueue(s);await playTail;cancelled(signal);if(this.audioEnabled&&queued===0)audioNotice('خواندن صوتی فارسی برای این پاسخ در دسترس نیست؛ متن پاسخ حفظ شده است.');if(omitted)audioNotice('ادامهٔ پاسخ به صورت متن در دسترس است.');
      if(id===this.generation){this.active=undefined;this.deps.onSpoken?.('');this.deps.phase('listening');}return true;
    }catch(e){if(!signal.aborted&&id===this.generation){controller.abort();this.active=undefined;this.deps.onError(e instanceof Error?e.message:'پاسخ آماده نشد.');this.deps.onSpoken?.('');this.deps.phase('listening');}return false;}
  }
}
