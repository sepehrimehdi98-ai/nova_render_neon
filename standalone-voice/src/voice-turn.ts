/** Local VAD, opt-in conversational auto-submit; no cloud audio. */
export type VadEvent='speech-start'|'speech-end'|'none';
export class TurnDetector {
  private elapsed=0; private loud=0; private quiet=0; private active=false; private noise=0.005;
  constructor(private readonly silenceMs=900,private readonly minSpeechMs=180,private readonly maxTurnMs=60000){}
  reset(){this.elapsed=0;this.loud=0;this.quiet=0;this.active=false;}
  update(samples:Float32Array,rate:number,playing=false,unfinished=false):VadEvent {
    if(!samples.length||!Number.isFinite(rate)||rate<8000)return 'none';
    const ms=samples.length*1000/rate;let sum=0;for(const x of samples)sum+=x*x;
    const rms=Math.sqrt(sum/samples.length); if(!Number.isFinite(rms))return 'none';
    // During playback, require stronger and longer activity to reduce echo-triggered turns.
    const threshold=Math.max(playing?0.035:0.012,this.noise*(playing?5:3));
    const voiced=rms>=threshold;
    if(!this.active){if(!voiced){this.noise=Math.max(.001,Math.min(.03,.97*this.noise+.03*rms));this.loud=0;return 'none';}this.loud+=ms;if(this.loud>=(playing?450:this.minSpeechMs)){this.active=true;this.elapsed=this.loud;this.quiet=0;return 'speech-start';}return 'none';}
    this.elapsed+=ms;this.quiet=voiced?0:this.quiet+ms;
    if(this.quiet>=Math.max(this.silenceMs,unfinished?1550:0)||this.elapsed>=this.maxTurnMs){this.reset();return 'speech-end';}
    return 'none';
  }
}
export function usableTranscript(text:string){const t=text.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[.!؟،؛]/g,'').trim().replace(/\s+/g,' ');return /[آ-ی]/.test(t)&&text.length<=1200&&(t.length>=3||/^(نه|خب|چی)$/.test(t));}
export function unfinishedTranscript(text:string){
 const t=text.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[؟،؛.!]/g,'').trim();
 return /(?:^|\s)(?:و|یا|که|چون|اگر|وقتی|در صورتی که|برای اینکه|به خاطر اینکه|یعنی)\s*$/u.test(t)&&t.length>=2;
}
export function resemblesPlayback(text:string,answer:string){
  const norm=(x:string)=>x.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
  const t=norm(text),a=norm(answer);if(t.length>=5&&a.includes(t))return true;
  const tw=t.split(' '),aw=a.split(' ');if(tw.length<5||aw.length<5||/^(?:ولی|اما|نه|چرا|آیا|ایا|پس|یعنی)\s/u.test(t)||/[؟?]/u.test(text))return false;
  // Permit one mismatched ASR word only inside a near-exact contiguous
  // playback fragment; contrasting or interrogative replies remain live.
  for(let i=0;i+tw.length<=aw.length;i++){let hits=0;for(let j=0;j<tw.length;j++)if(tw[j]===aw[i+j])hits++;if(hits>=tw.length-1)return true;}return false;
}
// Sentence segmentation for approved model text: split at natural breaks if possible;
// preserve decimal points and avoid sending URL/citation/code abuse to TTS.
export function voiceSegments(text:string,max=100):string[]{
  // Drop entire fenced code (including an unfinished final fence); split
  // around URLs, rather than joining separated text into an unauthorized TTS span.
  const parts=text.split(/```/g).filter((_,i)=>i%2===0).flatMap(t=>t.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g,'\n$1\n').split(/https?:\/\/\S+|\n/u));
  const out:string[]=[];for(const part of parts){let chunk='';for(const word of part.replace(/\s+/g,' ').trim().split(' ')){
    if(!word)continue;if(word.length>max){if(chunk)out.push(chunk);chunk='';continue;}
    if(chunk.length+1+word.length>max){out.push(chunk);chunk='';}
    chunk+=(chunk?' ':'')+word;if(/[.!؟؛]$/.test(word)){out.push(chunk);chunk='';}
  }if(chunk)out.push(chunk);}
  const splitLong=(value:string):string[]=>{
    const words=value.split(' ');if(words.length<=10)return [value];
    // Prefer a natural Persian clause boundary. Never remove or rewrite words:
    // the gateway authorizes only a contiguous portion of the approved answer.
    const candidates:number[]=[];
    for(let i=4;i<=Math.min(12,words.length-3);i++){
      if(/[،,؛;:]$/u.test(words[i-1])||/^(?:که|اما|ولی|زیرا|چون|بنابراین|سپس|درنتیجه)$/u.test(words[i])) candidates.push(i);
    }
    const cut=candidates.sort((a,b)=>Math.abs(a-8)-Math.abs(b-8))[0]??(words.length>14?Math.ceil(words.length/2):0);
    if(!cut)return [value];
    return [...splitLong(words.slice(0,cut).join(' ')),...splitLong(words.slice(cut).join(' '))];
  };
  return out.filter(t=>/[آ-ی]/.test(t)).flatMap(splitLong);
}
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
