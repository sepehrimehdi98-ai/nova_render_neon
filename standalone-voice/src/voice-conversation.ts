import {usableTranscript,planVoiceSegments,completedSpeechPrefix} from './voice-turn.ts';
import {voiceReadyWithRecovery,type CheckReady} from './voice-readiness.ts';
import {bounded,linked} from './voice-deadline.ts';
export type VoicePhase='idle'|'listening'|'transcribing'|'thinking'|'preparing_audio'|'speaking'|'unavailable'|'stopped';
export type VoiceAnswerPart={text:string;approved:boolean};
export type VoiceDependencies={sentenceCoalesceMs?:number;ready?:CheckReady; readinessRetryDelayMs?:number;readinessDeadlineMs?:number;answerIdleDeadlineMs?:number;answerTotalDeadlineMs?:number;speechDeadlineMs?:number;playbackDeadlineMs?:number;answer:(question:string,signal:AbortSignal)=>AsyncIterable<VoiceAnswerPart>;synthesize:(text:string,signal:AbortSignal)=>Promise<Blob>;play:(audio:Blob,signal:AbortSignal)=>Promise<void>;phase:(p:VoicePhase)=>void;onAnswer:(t:string)=>void;onSpoken?:(t:string)=>void;onError:(message:string)=>void;onAudioError?:(message:string)=>void};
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
    const signal=controller.signal;const readiness=this.audioEnabled&&this.deps.ready?voiceReadyWithRecovery(this.deps.ready,signal,this.deps.readinessRetryDelayMs,this.deps.readinessDeadlineMs):Promise.resolve(this.audioEnabled);this.lastAnswer='';this.deps.onSpoken?.('');this.deps.phase('thinking');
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
        const operation=linked(signal);
        try{
          // Timeout the UI wait, not the underlying exclusive lease. A stalled
          // worker cannot silently overlap a newer generation.
          const pending=this.exclusive('synthLease',operation.controller.signal,()=>this.deps.synthesize(segment,operation.controller.signal));
          return await bounded(pending,signal,this.deps.speechDeadlineMs??80000,'آماده‌سازی صدا بیش از حد طول کشید؛ متن پاسخ حفظ شده است.',()=>operation.controller.abort());
        }catch(e){if(!signal.aborted){audioFailed=true;audioNotice(e instanceof Error&&e.message?e.message:'پخش صوت در دسترس نیست؛ متن پاسخ حفظ شده است.');}return undefined;}finally{operation.close();}
      }).catch(()=>undefined);
      synthTail=audio;olderPlay=previousPlayback;
      playTail=previousPlayback.then(async()=>{
        const wav=await audio;if(!wav||playbackFailed||signal.aborted||id!==this.generation)return;
        const playback=linked(signal);
        try{const pending=this.exclusive('playLease',playback.controller.signal,async()=>{cancelled(playback.controller.signal);playing=true;this.deps.onSpoken?.(segment);this.deps.phase('speaking');await this.deps.play(wav,playback.controller.signal);});await bounded(pending,signal,this.deps.playbackDeadlineMs??70000,'پخش صوت متوقف شد؛ متن پاسخ حفظ شده است.',()=>playback.controller.abort());}catch(e){if(!signal.aborted){audioFailed=true;playbackFailed=true;audioNotice(e instanceof Error&&e.message?e.message:'پخش صوت در دسترس نیست؛ متن پاسخ حفظ شده است.');}}
        finally{playback.close();playing=false;if(id===this.generation&&!signal.aborted){this.deps.onSpoken?.('');this.deps.phase('preparing_audio');}}
      });
    };
    // The presentation flow may briefly group two adjacent short complete
    // sentences. It keeps the approved source span literal, and never waits
    // indefinitely for the next chunk or changes the scientific wording.
    const coalesceMs=Math.max(0,Math.min(250,this.deps.sentenceCoalesceMs??0));
    let pendingSpeech='',pendingTimer:ReturnType<typeof setTimeout>|undefined;
    const discardPending=()=>{if(pendingTimer!==undefined)clearTimeout(pendingTimer);pendingTimer=undefined;pendingSpeech='';};
    const flushPending=()=>{const text=pendingSpeech;discardPending();if(text&&!signal.aborted&&id===this.generation)enqueue(text);};
    const shortSentence=(s:string)=>s.length<=66&&/[.!؟]$/u.test(s)&&!/[0-9۰-۹٠-٩]|\p{Script=Latin}/u.test(s);
    const queueSegment=(segment:string)=>{
      if(!coalesceMs||!this.audioEnabled||!shortSentence(segment)){flushPending();enqueue(segment);return;}
      if(pendingSpeech){
        const combined=pendingSpeech+' '+segment;
        const authorized=full.replace(/\s+/gu,' ').trim();
        if(combined.length<=120&&authorized.includes(combined)){discardPending();enqueue(combined);return;}
        flushPending();
      }
      pendingSpeech=segment;pendingTimer=setTimeout(flushPending,coalesceMs);
    };
    const queuePlan=(text:string)=>{const plan=planVoiceSegments(text);if(plan.omitted)omitted=true;for(const segment of plan.segments)queueSegment(segment);};
    let iterator:AsyncIterator<VoiceAnswerPart>|undefined;let streamDone=false;
    try{
      iterator=this.deps.answer(question,signal)[Symbol.asyncIterator]();const end=Date.now()+(this.deps.answerTotalDeadlineMs??45000);
      while(true){
        const remaining=end-Date.now();if(remaining<=0)throw Error('پاسخ کامل نشد؛ دوباره سوال بپرسید.');
        const next=await bounded(iterator.next(),signal,Math.min(remaining,this.deps.answerIdleDeadlineMs??18000),'پاسخ به‌موقع دریافت نشد؛ دوباره سؤال بپرسید.');
        if(next.done){streamDone=true;break;}const part=next.value;
        cancelled(signal);if(id!==this.generation)return false;
        if(!part.approved||typeof part.text!=='string')continue; // do not voice unverified raw model tokens
        full+=part.text;this.lastAnswer=full;this.deps.onAnswer(full);buffer+=part.text;
        // Only speak completed sentences or explicit safe chunks, not partial words.
        const consumed=completedSpeechPrefix(buffer);
        if(consumed>0){queuePlan(buffer.slice(0,consumed));buffer=buffer.slice(consumed);}
      }
      if(!full.trim())throw Error('پاسخ تأییدشده‌ای دریافت نشد.');
      queuePlan(buffer);flushPending();await playTail;cancelled(signal);if(this.audioEnabled&&queued===0)audioNotice('خواندن صوتی فارسی برای این پاسخ در دسترس نیست؛ متن پاسخ حفظ شده است.');else if(this.audioEnabled&&omitted)audioNotice('ادامهٔ پاسخ به صورت متن در دسترس است.');
      if(id===this.generation){this.active=undefined;this.deps.onSpoken?.('');this.deps.phase('listening');}return true;
    }catch(e){if(!signal.aborted&&id===this.generation){controller.abort();this.active=undefined;this.deps.onError(e instanceof Error?e.message:'پاسخ آماده نشد.');this.deps.onSpoken?.('');this.deps.phase('listening');}return false;}finally{discardPending();if(!streamDone&&iterator?.return){try{void Promise.resolve(iterator.return()).catch(()=>{});}catch{}}}
  }
}
