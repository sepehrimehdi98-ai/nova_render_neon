import type {VoiceAnswerPart} from './voice-conversation.ts';
export type Context={role:'student'|'teacher';courseId:string;lessonId?:string;threadId?:string;documentIds?:string[];links?:string[];purpose?:string;webSearch?:boolean;onThread?:(id:string)=>void};
type Request=(path:string,data?:unknown,signal?:AbortSignal)=>Promise<Record<string,any>>;
const check=(signal:AbortSignal)=>{if(signal.aborted)throw new DOMException('Cancelled','AbortError');};
function delay(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{const finish=()=>{signal.removeEventListener('abort',cancel);resolve();};const timeout=setTimeout(finish,ms);const cancel=()=>{clearTimeout(timeout);signal.removeEventListener('abort',cancel);reject(new DOMException('Cancelled','AbortError'));};signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();});}
const uuid=(v:string)=>/^[a-f0-9-]{36}$/i.test(v);
/** Same role, course, lesson, sources and conversation IDs as the existing Nova assistant.
 * Current backend returns verified whole answers, not SSE. A pending turn is never duplicated.
 */
export function createNovaAnswerAdapter(context:Context,api:Request){
  if(!['student','teacher'].includes(context.role)||!uuid(context.courseId)||context.lessonId&&!uuid(context.lessonId)||context.threadId&&!uuid(context.threadId))throw Error('زمینه گفتگو معتبر نیست.');
  let thread=context.threadId||'',pending='',uncertain=false,posting:Promise<void>|undefined;
  const base='/courses/'+context.courseId,threadRoot=base+(context.role==='student'?'/student-chats':'/conversations'),jobs=base+'/ai/jobs';
  const getJob=async(id:string,signal:AbortSignal)=>{
    const deadline=Date.now()+120000;
    while(Date.now()<deadline){check(signal);const r=await api(jobs+'?jobId='+encodeURIComponent(id),undefined,signal);const job=r.jobs?.find((j:any)=>j.id===id);
      if(!job)throw Error('درخواست قبلی در تاریخچه بررسی شود.');
      if(!['queued','running'].includes(job.status)){if(pending===id)pending='';return job;}
      await delay(1100,signal);
    }throw Error('پاسخ هنوز در حال پردازش است؛ تاریخچه گفتگو را بررسی کنید.');
  };
  return async function* answer(question:string,signal:AbortSignal):AsyncIterable<VoiceAnswerPart>{
    check(signal);if(posting)await posting;check(signal);if(uncertain)throw Error('ارسال قبلی نامشخص است؛ تاریخچه گفتگو را بررسی کنید.');
    if(pending){await getJob(pending,signal);check(signal);} // previous interrupted server job may still be running; serialize turns
    let postAttempted=false;
    const operation=(async()=>{
      try{
        if(!thread){const t=await api(threadRoot,{title:'گفت‌وگوی صوتی'},AbortSignal.timeout(12000));if(!uuid(t.id))throw Error('شناسه گفتگو معتبر نیست.');thread=t.id;context.onThread?.(thread);}
        check(signal);
        const payload={question,voiceMode:true,lessonId:context.lessonId||null,purpose:context.purpose||'auto',documentIds:context.documentIds||[]};
        // Bounded POST independent of local abort: preserve returned job ID if remote accepts it.
        postAttempted=true;
        const result=context.role==='student'?await api(jobs,{...payload,threadId:thread,contextMode:context.lessonId?'lesson':'general',publicTopic:context.webSearch?question.slice(0,200):''},AbortSignal.timeout(12000)):
          await api(threadRoot+'/'+thread+'/messages',{...payload,mode:'online',links:context.links||[],webSearch:context.webSearch===true},AbortSignal.timeout(12000));
        if(!uuid(result.id))throw Error('شناسه درخواست معتبر نیست.');pending=result.id;
      }catch(e){if(postAttempted)uncertain=true;throw e;}
    })();posting=operation;try{await operation;}finally{if(posting===operation)posting=undefined;}
    check(signal);const job=await getJob(pending,signal);const data=JSON.parse(job.result_json||'{}');
    if(job.status!=='completed'||data.verification==='withheld'||typeof data.answer!=='string'||!data.answer.trim())throw Error('پاسخ تأییدشده آماده نشد؛ متن یا منابع را بررسی کنید.');
    yield {text:data.answer,approved:true};
  };
}
export function createNovaTts(role:'student'|'teacher',fetcher:typeof fetch=fetch){
  return async(text:string,signal:AbortSignal)=>{
    if(!['student','teacher'].includes(role))throw Error('دسترسی مجاز نیست.');
    const r=await fetcher('/api/platform/portal/'+role+'/voice/synthesize',{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),signal});
    if(!r.ok||r.headers.get('Content-Type')?.split(';')[0]!=='audio/wav')throw Error('سرویس صوتی در دسترس نیست.');const b=await r.blob();if(!b.size||b.size>2880044)throw Error('صوت معتبر نیست.');return b;
  };
}
