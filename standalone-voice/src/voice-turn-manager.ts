import {TurnDetector,endpointHint,usableTranscript,resemblesPlayback} from './voice-turn.ts';
import {bounded} from './voice-deadline.ts';
export type Rec={push:(samples:Float32Array)=>Promise<{text?:string;partial?:string}>;finish:()=>Promise<{text?:string}>;close:()=>void};
export type Frame={samples:Float32Array;rate:number;playing:boolean;playback:string};
export type TurnCallbacks={activity?:(active:boolean)=>void;partial:(t:string)=>void;utterance:(t:string)=>void;bargeIn:()=>void;error:(m:string)=>void};
/** Serial audio-time processing: no frame is discarded during final result/recreation.
 * Capture candidates are never allowed to interrupt playback before final ASR confirmation. */
export class VoiceTurnManager{
 private detector=new TurnDetector();private queue=Promise.resolve();private rec?:Rec;
 private closed=false;private lifecycle=new AbortController();private backlog=0;private ring:Frame[]=[];private ringMs=0;
 private parts:string[]=[];private partialText='';private stableMs=0;private speaking=false;
 private echoText:string[]=[];private overlapped=false;private tailText='';private tailMs=0;
 constructor(private create:()=>Promise<Rec>,private cb:TurnCallbacks,private maxBacklogMs=5000,private recognitionDeadlineMs=5000){}
 push(frame:Frame){
  if(this.closed||!frame.samples.length||!Number.isFinite(frame.rate)||frame.rate<8000||frame.rate>192000)return;
  const ms=frame.samples.length*1000/frame.rate;
  if(ms>1000)return;
  if(this.backlog+ms>this.maxBacklogMs){this.fail('پردازش میکروفون عقب افتاد؛ برای جلوگیری از حذف کلمات جلسه را دوباره آغاز کنید.');return;}
  this.backlog+=ms;
  this.queue=this.queue.then(()=>this.process(frame,ms)).catch(()=>this.fail('تبدیل صدای فارسی متوقف شد؛ دوباره تلاش کنید.')).finally(()=>{this.backlog-=ms;});
 }
 private fail(message:string){if(this.closed)return;this.stop();this.cb.error(message);}
 private remember(frame:Frame,ms:number){this.ring.push(frame);this.ringMs+=ms;while(this.ring.length>1&&this.ringMs>650){const old=this.ring.shift()!;this.ringMs-=old.samples.length*1000/old.rate;}}
 private addEcho(text:string){if(text&&!this.echoText.includes(text)){this.echoText.push(text);if(this.echoText.length>12)this.echoText.shift();}}
 private async recognize(frame:Frame){
  if(this.closed||!this.rec)return;
  const out=await bounded(this.rec.push(frame.samples),this.lifecycle.signal,this.recognitionDeadlineMs,'تشخیص گفتار متوقف شد.');if(this.closed)return;
  if(out.text?.trim())this.parts.push(out.text.trim());
  const next=[...this.parts,out.partial?.trim()].filter(Boolean).join(' ');
  this.stableMs=next===this.partialText?this.stableMs+frame.samples.length*1000/frame.rate:0;
  if(next!==this.partialText){this.partialText=next;this.cb.partial(next);}
 }
 private async process(frame:Frame,ms:number){
  if(this.closed)return;
  if(frame.playing&&frame.playback){this.tailText=frame.playback;this.tailMs=650;}
  else this.tailMs=Math.max(0,this.tailMs-ms);
  // The endpoint decision must use the current frame's recognition result,
  // not the previous partial: a late conjunction or unfinished word on the
  // final quiet frame otherwise submits a sentence the learner is still saying.
  if(this.speaking){await this.recognize(frame);if(this.closed)return;}
  const event=this.detector.update(frame.samples,frame.rate,frame.playing||this.tailMs>0,endpointHint(this.partialText,this.stableMs));
  if(!this.speaking){
    this.remember(frame,ms);
    if(event!=='speech-start')return;
    this.speaking=true;this.cb.activity?.(true);this.parts=[];this.partialText='';this.stableMs=0;this.echoText=[];this.overlapped=false;
    for(const f of this.ring){if(f.playing){this.overlapped=true;this.addEcho(f.playback);}}
    if(this.tailMs>0){this.overlapped=true;this.addEcho(this.tailText);}
    const rec=await bounded(this.create().then(r=>{if(this.closed||this.lifecycle.signal.aborted){r.close();throw new DOMException('Cancelled','AbortError');}return r;}),this.lifecycle.signal,this.recognitionDeadlineMs,'تشخیص‌دهنده آماده نشد.');if(this.closed){rec.close();return;}this.rec=rec;
    const pre=this.ring;this.ring=[];this.ringMs=0;
    for(const f of pre)await this.recognize(f);
    return;
  }
  if(frame.playing){this.overlapped=true;this.addEcho(frame.playback);}
  if(event!=='speech-end'||this.closed||!this.rec)return;
  const rec=this.rec;this.rec=undefined;
  let final:{text?:string};try{final=await bounded(rec.finish(),this.lifecycle.signal,this.recognitionDeadlineMs,'پایان گفتار تشخیص داده نشد.');}finally{rec.close();}
  if(this.closed)return;
  if(final.text?.trim())this.parts.push(final.text.trim());
  const text=this.parts.join(' ').trim();
  const echo=this.overlapped&&this.echoText.some(t=>resemblesPlayback(text,t));
  // Clear all per-turn state before dispatching. Buffered next-turn frames remain intact.
  const interrupted=this.overlapped&&!echo;this.parts=[];this.partialText='';this.stableMs=0;this.speaking=false;this.echoText=[];this.overlapped=false;this.ring=[];this.ringMs=0;
  this.cb.partial('');
  try{if(usableTranscript(text)&&!echo){if(interrupted)this.cb.bargeIn();this.cb.utterance(text);}}finally{this.cb.activity?.(false);}
 }
 stop(){if(this.closed)return;this.closed=true;if(this.speaking){this.speaking=false;this.cb.activity?.(false);}this.lifecycle.abort();this.detector.reset();this.ring=[];this.ringMs=0;const r=this.rec;this.rec=undefined;void this.queue.finally(()=>r?.close()).catch(()=>{});}
 async idle(){await this.queue;}
}


// A failed utterance must never be replayed as if it were recognized. Recreate
// only the local recognizer pipeline; keep the microphone and conversation alive.
// Bounded lifetime budget prevents repeated crashes from spinning indefinitely.
export class RecoveringVoiceTurnManager{
 private manager:VoiceTurnManager;private stopped=false;private recoveries=0;
 constructor(private create:()=>Promise<Rec>,private cb:TurnCallbacks&{recovered:(message:string)=>void},private maxRecoveries=2,private backlogMs=5000,private deadlineMs=5000){this.manager=this.make();}
 private make():VoiceTurnManager{
  let instance:VoiceTurnManager;
  instance=new VoiceTurnManager(this.create,{...this.cb,error:message=>{
   if(this.stopped||this.manager!==instance)return;
   if(this.recoveries>=this.maxRecoveries){this.stop();this.cb.error(message);return;}
   this.recoveries++;this.manager=this.make();this.cb.partial('');
   this.cb.recovered('تشخیص گفتار دوباره آماده شد؛ لطفاً جملهٔ آخر را تکرار کنید.');
  }},this.backlogMs,this.deadlineMs);
  return instance;
 }
 push(frame:Frame){if(!this.stopped)this.manager.push(frame);}
 async idle(){const current=this.manager;await current.idle();}
 stop(){if(this.stopped)return;this.stopped=true;this.manager.stop();}
}
