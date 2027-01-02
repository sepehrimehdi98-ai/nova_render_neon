import {usableTranscript,planVoiceSegments,completedSpeechPrefix} from './voice-turn.ts';
import {voiceReadyWithRecovery,type CheckReady} from './voice-readiness.ts';
import {bounded,linked} from './voice-deadline.ts';
export type VoicePhase='idle'|'listening'|'transcribing'|'thinking'|'preparing_audio'|'speaking'|'unavailable'|'stopped';
export type VoiceAnswerPart={text:string;approved:boolean};
export type VoiceDependencies={waitForQuiet?:(signal:AbortSignal)=>Promise<void>;playbackSignalsStart?:boolean;ready?:CheckReady; readinessRetryDelayMs?:number;readinessDeadlineMs?:number;answerIdleDeadlineMs?:number;answerTotalDeadlineMs?:number;speechDeadlineMs?:number;playbackDeadlineMs?:number;firstAudioWaitDeadlineMs?:number;interSegmentWaitDeadlineMs?:number;totalAudioWaitDeadlineMs?:number;answer:(question:string,signal:AbortSignal)=>AsyncIterable<VoiceAnswerPart>;synthesize:(text:string,signal:AbortSignal)=>Promise<Blob>;play:(audio:Blob,signal:AbortSignal,onStarted?:()=>void)=>Promise<void>;phase:(p:VoicePhase)=>void;onAnswer:(t:string)=>void;onSpoken?:(t:string)=>void;onError:(message:string)=>void;onAudioError?:(message:string)=>void};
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
    const signal=controller.signal,audioLifecycle=linked(signal),audioSignal=audioLifecycle.controller.signal;const readiness=this.audioEnabled&&this.deps.ready?voiceReadyWithRecovery(this.deps.ready,audioSignal,this.deps.readinessRetryDelayMs,this.deps.readinessDeadlineMs):Promise.resolve(this.audioEnabled);this.lastAnswer='';this.deps.onSpoken?.('');this.deps.phase('thinking');
    let full='',buffer='',queued=0,audioFailed=false,playbackFailed=false,playing=false,omitted=false,speechPrefixEnded=false,waitSpent=0;
    let synthTail:Promise<unknown>=Promise.resolve(),playTail:Promise<void>=Promise.resolve(),olderPlay:Promise<void>=Promise.resolve();
    const audioNotice=(message:string)=>{if(id===this.generation&&!signal.aborted)(this.deps.onAudioError||this.deps.onError)(message);};
    const enqueue=(segment:string)=>{
      if(!this.audioEnabled||!segment.trim()||audioFailed||speechPrefixEnded)return;if(queued>=8){omitted=true;speechPrefixEnded=true;return;}const ordinal=++queued;
      const previousPlayback=playTail,backpressure=olderPlay;
      const audio=Promise.all([synthTail,backpressure]).then(async()=>{
        cancelled(audioSignal);if(audioFailed)return undefined;
        if(!await readiness){audioFailed=true;audioNotice('اتصال صوتی فعلاً برقرار نیست؛ پاسخ متنی حفظ شده است.');return undefined;}cancelled(audioSignal);
        if(!playing)this.deps.phase('preparing_audio');
        const operation=linked(audioSignal);
        try{
          // Timeout the UI wait, not the underlying exclusive lease. A stalled
          // worker cannot silently overlap a newer generation.
          const pending=this.exclusive('synthLease',operation.controller.signal,async()=>{if(this.deps.waitForQuiet)await this.deps.waitForQuiet(operation.controller.signal);cancelled(operation.controller.signal);return this.deps.synthesize(segment,operation.controller.signal);});
          return await bounded(pending,audioSignal,this.deps.speechDeadlineMs??80000,'آماده‌سازی صدا بیش از حد طول کشید؛ متن پاسخ حفظ شده است.',()=>operation.controller.abort());
        }catch(e){if(!signal.aborted&&!audioSignal.aborted){audioFailed=true;audioNotice(e instanceof Error&&e.message?e.message:'پخش صوت در دسترس نیست؛ متن پاسخ حفظ شده است.');}return undefined;}finally{operation.close();}
      }).catch(()=>undefined);
      synthTail=audio;olderPlay=previousPlayback;
      playTail=previousPlayback.then(async()=>{
        // Measure only silence spent waiting for a verified next WAV, not
        // legitimate audio playback. A gap timeout cancels pending speech,
        // never the text stream or an already active playback.
        if(playbackFailed||audioSignal.aborted||id!==this.generation)return;
        let wav:Blob|undefined;const began=performance.now();
        try{const remaining=(this.deps.totalAudioWaitDeadlineMs??120000)-waitSpent;const gap=ordinal===1?(this.deps.firstAudioWaitDeadlineMs??110000):(this.deps.interSegmentWaitDeadlineMs??25000);
          wav=await bounded(audio,audioSignal,Math.max(1,Math.min(remaining,gap)),'ادامهٔ صوت به‌موقع آماده نشد؛ متن کامل پاسخ حفظ شده است.');
        }catch(e){if(!signal.aborted&&!audioSignal.aborted){audioFailed=true;playbackFailed=true;audioNotice(e instanceof Error?e.message:'ادامهٔ صوت آماده نشد؛ متن پاسخ حفظ شده است.');audioLifecycle.controller.abort();}return;}
        finally{waitSpent+=performance.now()-began;}
        if(!wav||playbackFailed||audioSignal.aborted||id!==this.generation)return;
        const playback=linked(audioSignal);
        try{const pending=this.exclusive('playLease',playback.controller.signal,async()=>{cancelled(playback.controller.signal);const started=()=>{if(playback.controller.signal.aborted||signal.aborted||id!==this.generation||playing)return;playing=true;this.deps.onSpoken?.(segment);this.deps.phase('speaking');};if(!this.deps.playbackSignalsStart)started();await this.deps.play(wav,playback.controller.signal,started);});await bounded(pending,audioSignal,this.deps.playbackDeadlineMs??70000,'پخش صوت متوقف شد؛ متن پاسخ حفظ شده است.',()=>playback.controller.abort());}catch(e){if(!signal.aborted){audioFailed=true;playbackFailed=true;audioNotice(e instanceof Error&&e.message?e.message:'پخش صوت در دسترس نیست؛ متن پاسخ حفظ شده است.');
          // No subsequent audio can play after a failed decoder/output. Stop
          // the one-ahead request now, without canceling the verified text.
          audioLifecycle.controller.abort();}}
        finally{playback.close();playing=false;if(id===this.generation&&!signal.aborted){this.deps.onSpoken?.('');if(!audioFailed)this.deps.phase('preparing_audio');else if(!streamDone)this.deps.phase('thinking');}}
      });
    };
    const queuePlan=(text:string)=>{if(speechPrefixEnded)return;const plan=planVoiceSegments(text);for(const segment of plan.segments)enqueue(segment);if(plan.omitted){omitted=true;speechPrefixEnded=true;}};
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
      queuePlan(buffer);await playTail;cancelled(signal);if(this.audioEnabled&&queued===0)audioNotice('خواندن صوتی فارسی برای این پاسخ در دسترس نیست؛ متن پاسخ حفظ شده است.');else if(this.audioEnabled&&omitted&&!audioFailed)audioNotice('بخشی از پاسخ به صورت صوتی خوانده نشد؛ متن کامل در دسترس است.');
      if(id===this.generation){this.active=undefined;this.deps.onSpoken?.('');this.deps.phase('listening');}return true;
    }catch(e){if(!signal.aborted&&id===this.generation){controller.abort();this.active=undefined;this.deps.onError(e instanceof Error?e.message:'پاسخ آماده نشد.');this.deps.onSpoken?.('');this.deps.phase('listening');}return false;}finally{audioLifecycle.controller.abort();audioLifecycle.close();if(!streamDone&&iterator?.return){try{void Promise.resolve(iterator.return()).catch(()=>{});}catch{}}}
  }
}
