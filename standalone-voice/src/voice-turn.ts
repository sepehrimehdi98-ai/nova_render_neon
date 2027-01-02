/** Local, adaptive endpoint detection; silence is measured in audio time rather than JS timer time. */
export type VadEvent='speech-start'|'speech-end'|'none';
export type EndpointHint={unfinished?:boolean;short?:boolean;unrecognized?:boolean;unstable?:boolean};
export class TurnDetector {
  private elapsed=0; private loud=0; private quiet=0; private active=false; private noise=0.005;
  constructor(private readonly silenceMs=1400,private readonly minSpeechMs=180,private readonly maxTurnMs=60000){}
  reset(){this.elapsed=0;this.loud=0;this.quiet=0;this.active=false;}
  get speaking(){return this.active;}
  update(samples:Float32Array,rate:number,playing=false,hint:EndpointHint|boolean=false):VadEvent {
    if(!samples.length||!Number.isFinite(rate)||rate<8000||rate>192000)return 'none';
    const ms=samples.length*1000/rate;if(ms>1000)return 'none';
    let sum=0;for(const x of samples)sum+=x*x;
    const rms=Math.sqrt(sum/samples.length); if(!Number.isFinite(rms))return 'none';
    const threshold=Math.max(playing?0.035:0.012,this.noise*(playing?5:3));
    // Hysteresis prevents a quiet syllable from being treated as silence.
    const voiced=rms>=threshold*(this.active ? 0.72 : 1);
    if(!this.active){
      if(!voiced){if(!playing)this.noise=Math.max(.001,Math.min(.03,.97*this.noise+.03*rms));this.loud=0;return 'none';}
      this.loud+=ms;if(this.loud>=(playing?450:this.minSpeechMs)){this.active=true;this.elapsed=this.loud;this.quiet=0;return 'speech-start';}return 'none';
    }
    this.elapsed+=ms;this.quiet=voiced?0:this.quiet+ms;
    const h=typeof hint==='boolean'?{unfinished:hint}:hint;
    const needed=h.unfinished?Math.max(this.silenceMs,2450):h.unrecognized?Math.max(this.silenceMs,1800):h.short?Math.min(this.silenceMs,1000):this.silenceMs;
    // A changing partial transcript is not a finalized thought.
    if((this.quiet>=needed&&!h.unstable)||this.elapsed>=this.maxTurnMs){this.reset();return 'speech-end';}
    return 'none';
  }
}
export function usableTranscript(text:string){const t=text.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[.!؟،؛]/g,'').trim().replace(/\s+/g,' ');return /[آ-ی]/.test(t)&&text.length<=1200&&(t.length>=3||/^(نه|خب|چی)$/.test(t));}
export function unfinishedTranscript(text:string){
 const t=text.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[؟،؛.!]/g,'').trim();
 // Recognize a full introductory phrase, not an ordinary completed
 // sentence that merely ends with the same verb.
 if(/^(?:[\s‌]*)(?:می[\s‌]*(?:خواستم|خوام|خواهم)\s+(?:بدونم|بدانم|بپرسم)|(?:س[ؤو]ال(?:م| من)|منظورم)\s+(?:این(?:ه| است)|اینه))$/u.test(t))return true;
 return /(?:^|\s)(?:و|یا|که|چون|اگر|وقتی|در صورتی که|برای اینکه|به خاطر اینکه|یعنی|مثلا|مثلاً|مثال|بعد|بعدش|همچنین|اما|ولی|از|به|در|با|برای|بین|تا|به عنوان|می‌خواستم|میخواستم)\s*$/u.test(t)&&t.length>=2;
}
export function endpointHint(text:string,stableMs:number):EndpointHint{
 const t=text.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[.!؟،؛]/g,'').trim();
 return {unfinished:unfinishedTranscript(t),short:/^(?:نه|بله|آره|خب|چی|باشه|درسته|حتما|حتماً|ممنون)$/.test(t),unrecognized:!usableTranscript(t),unstable:stableMs<350};
}
export function resemblesPlayback(text:string,answer:string){
  const norm=(x:string)=>x.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
  const t=norm(text),a=norm(answer);if(!t||!a)return false;if(t===a)return true;
  // A question or explicit request to pause is not swallowed merely because
  // the speaker happened to repeat a phrase already present in Nova's answer.
  if(/[؟?]/u.test(text)||/^(?:صبر کن|وایسا|بذار بگم|توقف کن|اجازه بده)(?:\s|$)/u.test(t))return false;
  const exact=(' '+a+' ').includes(' '+t+' ');if(exact)return true;
  const tw=t.split(' '),aw=a.split(' ');if(tw.length<5||aw.length<5||/^(?:ولی|اما|نه|چرا|آیا|ایا|پس|یعنی)\s/u.test(t)||/[؟?]/u.test(text))return false;
  // Permit one mismatched ASR word only inside a near-exact contiguous
  // playback fragment; contrasting or interrogative replies remain live.
  for(let i=0;i+tw.length<=aw.length;i++){let hits=0;for(let j=0;j<tw.length;j++)if(tw[j]===aw[i+j])hits++;if(hits>=tw.length-1)return true;}return false;
}
// Sentence segmentation for approved model text: split at natural breaks if possible;
// preserve decimal points and avoid sending URL/citation/code abuse to TTS.
export function planVoiceSegments(text:string,max=130):{segments:string[];omitted:boolean}{
  let omitted=false,oversized=false;
  // Preserve complete spoken sentences and contiguous source spans. A hard
  // character cap remains below the gateway limit; do not sever units or
  // prepositional phrases merely to hit a fixed word count.
  const parts=text.split(/```/g).filter((_,i)=>i%2===0).flatMap(t=>t.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g,'\n$1\n').split(/https?:\/\/\S+|\n/u));
  const sentences:string[]=[];
  collect:for(const part of parts){let words:string[]=[];for(const word of part.replace(/\s+/g,' ').trim().split(' ')){
    if(!word)continue;const terminal=/[.!؟؛!?]$/u.test(word);
    if(word.length>max){oversized=true;break collect;}
    words.push(word);if(terminal){sentences.push(words.join(' '));words=[];}
  }if(words.length)sentences.push(words.join(' '));}
  const clean=(w:string)=>w.replace(/[،,؛;:.!?؟]/gu,'');
  const weakEnd=/^(?:از|به|در|با|برای|بر|تا|و|یا|که|اگر|وقتی|بین|هر|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|بیست|سی|چهل|پنجاه|شصت|هفتاد|هشتاد|نود|صد|هزار|میلیون|ممیز|متر|کیلو|میلی)$/u;
  const weakStart=/^(?:است|هست|بود|شد|شود|می‌شود|می‌کند|کند|باشد|ثانیه|ولت|نیوتن|نیوتون|ژول|وات|گرم|مول|آمپر|اهم|درصد|متر|سانتی‌متر|کیلوگرم)$/u;
  const split=(value:string):string[]=>{
    if(value.length<=max)return [value];
    const words=value.split(' ');let best=0,bestScore=-Infinity;
    for(let i=1;i<words.length;i++){
      const n=words.slice(0,i).join(' ').length;if(n>max)break;
      if(i<4||words.length-i<3)continue;
      const left=words[i-1],right=words[i];
      if(weakEnd.test(clean(left))||weakStart.test(clean(right))||/^[0-9۰-۹٠-٩]+(?:[.,٫][0-9۰-۹٠-٩]+)?$/u.test(left))continue;
      const boundary=/[،,؛;:]$/u.test(left)?100:/^(?:اما|ولی|زیرا|چون|بنابراین|سپس|درنتیجه)$/u.test(right)?75:0;if(!boundary)continue;const score=boundary+n/max*20;
      if(score>bestScore){best=i;bestScore=score;}
    }
    if(!best||best===words.length){omitted=true;return [];}
    const rest=split(words.slice(best).join(' '));
    // Never speak just a misleading first half of an unsplittable sentence.
    if(!rest.length){omitted=true;return [];}
    return [words.slice(0,best).join(' '),...rest];
  };
  const segments:string[]=[];
  for(const sentence of sentences){if(!/[آ-ی]/.test(sentence))continue;const planned=split(sentence);if(omitted||!planned.length)break;segments.push(...planned);}
  // Only the verified contiguous speakable prefix survives an unsafe sentence.
  return {segments,omitted:omitted||oversized};
}
export function voiceSegments(text:string,max=130):string[]{return planVoiceSegments(text,max).segments;}
// Incremental boundary scanner. An open code fence is never consumed until
// closed, even if a model streams punctuation or line breaks inside code.
export function completedSpeechPrefix(text:string):number{
 let inCode=false,consumed=0;
 for(let i=0;i<text.length;i++){
  if(text.startsWith('```',i)){inCode=!inCode;i+=2;if(!inCode)consumed=i+1;continue;}
  if(!inCode&&/[.!؟؛!?]/u.test(text[i])&&/\s/u.test(text[i+1]||''))consumed=i+1;
 }
 return consumed;
}

