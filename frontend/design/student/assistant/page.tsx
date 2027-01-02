import ContextPicker from '../../ContextPicker';
import {useTransientNotice} from '../../useTransientNotice';
import {useAutosizeTextarea} from '../../useAutosizeTextarea';
import AiGuide from '../../AiGuide';
import ChatHistoryList,{type ChatThread} from '../../ChatHistoryList';
import {useChatViewport} from '../../useChatViewport';
import {Paperclip,X,BookOpen,ChevronDown} from 'lucide-react';
import AiMessage from '../../AiMessage';
import AiWorking,{aiWorkState} from '../../AiWorking';
import AiEvidence from '../../AiEvidence';
import AiResponseStatus from '../../AiResponseStatus';
import {Copy,RotateCcw} from 'lucide-react';
import './assistant-polish.css';
import ChatPurpose from '../../ChatPurpose';
import {api,ApiError,type Row} from '../../../src/live/api';
import {createReadScope} from '../../../src/live/read-queue';
import {formatConsultResult} from '../../consult';
import {verifiedJobAnswer,mergePolledAnswer} from '../../assistant-job-result';
import {aiFailureMessage} from '../../ai-failure';
'use client'

import Link from '../navigation'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../nova-ui'

type Message = {
  role: 'user' | 'bot'
  jobId?: string
  text: string
  code?: string
  lesson?: boolean
  error?: boolean
  context?: string
  retry?: boolean
  result?: Row
  retryContext?: Row
  failedReason?: string
  fallback?: boolean
}

const fallbackCodes=new Set(['AI_RATE_LIMITED','AI_DAILY_LIMIT','AI_CREDITS_REQUIRED','AI_TIMEOUT','AI_PROVIDER_UNAVAILABLE','AI_MODEL_UNAVAILABLE','AI_NOT_CONFIGURED','AI_AUTHENTICATION_FAILED','EMBEDDING_UNAVAILABLE']);
const genericStarters = [
  { icon: 'book' as const, title: 'توضیح یک مفهوم', text: 'این مفهوم را با یک مثال ساده توضیح بده: ' },
  { icon: 'quiz' as const, title: 'ساخت تمرین', text: 'برای تمرین این موضوع، یک سؤال با راهنمای حل بساز: ' },
  { icon: 'spark' as const, title: 'رفع اشکال', text: 'برای فهمیدن این موضوع کمکم کن: ' },
  { icon: 'book' as const, title: 'مرور درس', text: 'نکات کلیدی این موضوع را خلاصه کن: ' },
];


export default function AssistantPage() {
  const chatHeight=useChatViewport();
  const [input, setInput] = useState('')
  const [purpose,setPurpose]=useState('auto')
  const [webAvailable,setWebAvailable]=useState(false),[fastAnswer,setFastAnswer]=useState(true);
  const [webSearch,setWebSearch]=useState(false),[threads,setThreads]=useState<ChatThread[]>([]),[threadId,setThreadId]=useState(''),[threadRefresh,setThreadRefresh]=useState(0),[userId,setUserId]=useState('');const sentJobs=useRef(new Set<string>()),readError=useRef(''),optionsRef=useRef<HTMLDetailsElement>(null);const posting=useRef(false),chatContext=useRef({courseId:'',threadId:''}),submittedJob=useRef<{courseId:string;threadId:string;jobId:string}|null>(null),inlineThread=useRef<{courseId:string;threadId:string}|null>(null),messageRevision=useRef(0);
  const [documents,setDocuments]=useState<Row[]>([]),[uploading,setUploading]=useState(false),[uploadError,setUploadError]=useState('');const fileInput=useRef<HTMLInputElement>(null);

  const [messages, setMessages] = useState<Message[]>([])
  const [typing, setTyping] = useState(false)
  const [work,setWork]=useState<{status:string;createdAt?:string}|null>(null);
  const [sidebar, setSidebar] = useState(false)
  const [mobile,setMobile]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(max-width:1023px)').matches)
  useEffect(()=>{const media=window.matchMedia('(max-width:1023px)');const change=()=>setMobile(media.matches);media.addEventListener('change',change);const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setSidebar(false)};window.addEventListener('keydown',escape);return()=>{media.removeEventListener('change',change);window.removeEventListener('keydown',escape)}},[])
  const [userName,setUserName]=useState(''),[service,setService]=useState('loading'),[notice,setNotice]=useTransientNotice()
  const pickedLesson=useRef('');
  const [courses,setCourses]=useState<Row[]>([]),[courseId,setCourseId]=useState(''),[lessons,setLessons]=useState<Row[]>([]),[lockedLessons,setLockedLessons]=useState<string[]>([]),[lessonId,setLessonId]=useState(''),[contextLoading,setContextLoading]=useState(true),[contextError,setContextError]=useState(''),[contextAttempt,setContextAttempt]=useState(0)
  useEffect(()=>{const c=new AbortController();api('/courses',undefined,c.signal).then(r=>{setCourses(r.courses);setCourseId(previous=>{const preferred=previous||new URLSearchParams(location.search).get('course');return r.courses.some((x:Row)=>x.id===preferred)?preferred:r.courses[0]?.id||''});if(!r.courses.length)setContextLoading(false)}).catch(e=>{if(!c.signal.aborted){setContextError(e.message);setContextLoading(false)}});return()=>c.abort()},[contextAttempt])
  useEffect(()=>{setLessons([]);setLockedLessons([]);setLessonId('');if(!courseId)return;const c=new AbortController();setContextLoading(true);setContextError('');Promise.all([api('/courses/'+courseId,undefined,c.signal),api('/courses/'+courseId+'/structure',undefined,c.signal)]).then(([r,structure])=>{if(!c.signal.aborted){setLessons(r.lessons);setLockedLessons(structure.locked||[]);setLessonId(r.lessons.some((l:Row)=>l.id===pickedLesson.current&&!structure.locked?.includes(l.id))?pickedLesson.current:'');pickedLesson.current='';setContextLoading(false)}}).catch(e=>{if(!c.signal.aborted){setContextError(e.message);setContextLoading(false)}});return()=>c.abort()},[courseId,contextAttempt])
  useEffect(()=>{setDocuments([]);setUploadError('')},[courseId]);
  const inputRef=useAutosizeTextarea(input)
  useEffect(()=>{const c=new AbortController();api('/me',undefined,c.signal).then(r=>{setUserName(r.user.name);setUserId(r.user.id)}).catch(()=>{});api('/capabilities',undefined,c.signal).then(r=>{setService(r.ai?'online':'local');setWebAvailable(Boolean(r.webSearch))}).catch(()=>{if(!c.signal.aborted)setService('unknown')});return()=>c.abort()},[])
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest' })
  }, [messages, typing])

  chatContext.current={courseId,threadId};
  function refreshThreads(cid=courseId){return api('/courses/'+cid+'/student-chats').then(r=>{if(chatContext.current.courseId===cid)setThreads(r.threads)})}
  useEffect(()=>{setMessages([]);setThreads([]);setThreadId('');setWork(null);setTyping(false);if(!courseId||!userId)return;let live=true;api('/courses/'+courseId+'/student-chats').then(r=>{if(live){setThreads(r.threads);setThreadId('');setDocuments([]);setNotice('');}}).catch(e=>{if(live)setNotice(e.message)});return()=>{live=false}},[courseId,userId]);
  useEffect(()=>{
    if(!courseId||!threadId)return;
    try{sessionStorage.setItem('nova-student-thread:'+userId+':'+courseId,threadId)}catch{}
    let live=true,initial=true,timer:ReturnType<typeof setTimeout>;const scope=createReadScope();
    const reconnect=(e:unknown,again:()=>void)=>{if(!live)return;const message=(e as Error).message;if(readError.current!==message){readError.current=message;setNotice(message)}if(e instanceof ApiError&&[403,404].includes(e.status)){setTyping(false);setWork(null);setThreadId('');setMessages([]);return}setTyping(true);setWork(previous=>({status:'reconnecting',createdAt:previous?.createdAt}));timer=setTimeout(again,3000)};
    async function read(){try{
      const observed=messageRevision.current;const r=await scope.read(signal=>api('/courses/'+courseId+'/student-chats/'+threadId,undefined,signal));if(!live||observed!==messageRevision.current)return;if(readError.current)setNotice('');readError.current='';
      if(initial){const last=r.turns.at(-1);setDocuments((last?.context.documents||[]).map((d:Row)=>({...d,courseId})));if(last&&last.status!=='blocked')setLessonId(last.context.lessonId||'');initial=false}
      const next:Message[]=[];
      for(const [turnIndex,turn] of r.turns.entries()){
        const failed=['blocked','failed'].includes(turn.status)||turn.result?.verification==='withheld';
        if(failed&&r.turns.slice(turnIndex+1).some((later:Row)=>later.question===turn.question&&later.status==='completed'&&later.result?.verification!=='withheld'))continue;
        const reason=failed?(turn.status==='blocked'||turn.status==='failed'?aiFailureMessage(turn.result||{}):'پاسخ قابل تأیید نبود؛ پرسش را دقیق‌تر کنید یا از دبیر کمک بگیرید.'):undefined;
        next.push({role:'user',jobId:turn.jobId,text:turn.question,retry:failed,retryContext:turn.context,failedReason:reason,fallback:failed&&(fallbackCodes.has(turn.result?.error)||turn.result?.verification==='withheld'),context:[turn.context.lessonTitle,...(turn.context.documents||[]).map((d:Row)=>d.name)].filter(Boolean).join(' · ')});
        if(turn.status==='completed'&&turn.result?.verification!=='withheld'){sentJobs.current.delete(turn.jobId);next.push({role:'bot',jobId:turn.jobId,text:formatConsultResult(turn.result||{},turn.question),result:turn.result||{}})}
        else if(failed)sentJobs.current.delete(turn.jobId);
      }
      setMessages(next);const pending=r.turns.find((t:Row)=>t.status==='queued'||t.status==='running');setTyping(Boolean(pending)||posting.current);
      if(pending){setWork({status:aiWorkState(pending.status,pending.result),createdAt:pending.createdAt});timer=setTimeout(()=>poll(pending.jobId),900)}else if(!posting.current)setWork(null);
    }catch(e){reconnect(e,()=>void read())}}
    async function poll(jobId:string){if(!live)return;try{
      const r=await scope.read(signal=>api('/courses/'+courseId+'/ai/jobs?jobId='+encodeURIComponent(jobId),undefined,signal));if(!live)return;if(readError.current)setNotice('');readError.current='';const j=r.jobs.find((row:Row)=>row.id===jobId);
      if(j&&['queued','running'].includes(j.status)){setWork({status:aiWorkState(j.status,j.result_json),createdAt:j.created_at});timer=setTimeout(()=>poll(jobId),Date.now()-Date.parse(j.created_at)<8000?650:1200);return;}
      const ownSubmission=submittedJob.current?.jobId===jobId&&submittedJob.current.threadId===threadId&&submittedJob.current.courseId===courseId;
      if(ownSubmission)submittedJob.current=null;
      const verified=verifiedJobAnswer(j,jobId,threadId);
      if(verified){
        sentJobs.current.delete(jobId);
        setMessages(previous=>mergePolledAnswer(previous,jobId,verified.question,verified.result,formatConsultResult));
        setTyping(posting.current);setWork(null);
        // The job endpoint already checked account, course, lesson and source access.
        // A newly submitted turn is already in this thread. Do not fetch the complete
        // history after every answer; rehydrate on thread selection or reconnect.
        if(!ownSubmission){void read();void refreshThreads().catch(()=>{});}return;
      }
      await read();void refreshThreads().catch(()=>{});
    }catch(e){reconnect(e,()=>void poll(jobId))}}
    const submitted=submittedJob.current;
    if(submitted?.courseId===courseId&&submitted.threadId===threadId){initial=false;void poll(submitted.jobId)}else if(inlineThread.current?.courseId===courseId&&inlineThread.current.threadId===threadId){inlineThread.current=null;initial=false;}else void read();
    return()=>{live=false;scope.close();clearTimeout(timer)}
  },[courseId,threadId,threadRefresh]);
  async function newChat(){if(typing||!courseId)return;setTyping(true);setWork({status:'reading',createdAt:new Date().toISOString()});try{const t=await api('/courses/'+courseId+'/student-chats',{});setMessages([]);setThreadId(t.id);setInput('');setSidebar(false);setNotice('');await refreshThreads();inputRef.current?.focus()}catch(e){setNotice((e as Error).message)}finally{setTyping(false);setWork(null)}}
  function restoreRetry(message:Message){
    const context=message.retryContext||{};setInput(message.text);setNotice('');
    const canRestoreLesson=lessons.some(l=>l.id===context.lessonId)&&!lockedLessons.includes(context.lessonId);setLessonId(canRestoreLesson?context.lessonId:'');if(context.lessonId&&!canRestoreLesson)setNotice('درس قبلی دیگر در دسترس نیست؛ پیش از ارسال دوباره، زمینهٔ مجاز را انتخاب کنید.');
    setDocuments((context.documents||[]).map((d:Row)=>({...d,courseId})));inputRef.current?.focus();
  }
  async function localFallback(message:Message){if(!message.fallback||!threadId||!courseId||typing||posting.current)return;let inline=false;messageRevision.current++;posting.current=true;setTyping(true);setWork({status:'local',createdAt:new Date().toISOString()});setNotice('');const context=message.retryContext||{};try{
    const local=await api('/courses/'+courseId+'/student-chats/'+threadId+'/local',{threadId,question:message.text,lessonId:context.lessonId||null,contextMode:context.lessonId?'lesson':'general',documentIds:(context.documents||[]).map((d:Row)=>d.id)});
    setInput(current=>current.trim()===message.text.trim()?'':current);
    if(local.result){inline=true;setMessages(previous=>[...previous.filter(m=>!message.jobId||m.jobId!==message.jobId),{role:'user',jobId:local.turnId,text:message.text},{role:'bot',jobId:local.turnId,text:formatConsultResult(local.result,message.text),result:local.result}]);setTyping(false);setWork(null);}else setThreadRefresh(n=>n+1);
  }catch(e){setNotice((e as Error).message);setTyping(false);setWork(null)}finally{posting.current=false;if(!inline)setThreadRefresh(n=>n+1)}}

  async function attach(file:File){if(!courseId)return;setUploadError('');if(file.size>1500000||!file.size){setUploadError('فایل باید بین ۱ بایت و ۱٫۵ مگابایت باشد.');return}if(!/\.(pdf|docx|txt|md)$/i.test(file.name)){setUploadError('فقط PDF متنی، DOCX، TXT و Markdown پذیرفته می‌شود.');return}if(documents.length>=6){setUploadError('حداکثر شش فایل برای هر پیام انتخاب کنید.');return}setUploading(true);const captured=courseId;try{const base64=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('خواندن فایل ممکن نشد.'));r.readAsDataURL(file)});const doc=await api('/courses/'+captured+'/documents',{file:{name:file.name,base64}});setDocuments(d=>[...d,{...doc,courseId:captured}])}catch(e){setUploadError((e as Error).message)}finally{setUploading(false)}}
  async function send(text = input) {
    if(!text.trim()||typing||posting.current||uploading||contextLoading||!courseId)return;
    let completedInline=false;messageRevision.current++;posting.current=true;setWork({status:'sending',createdAt:new Date().toISOString()});if(optionsRef.current)optionsRef.current.open=false;readError.current='';setTyping(true);setNotice('');const documentIds=documents.filter(d=>d.courseId===courseId).map(d=>d.id);
    try{let tid=threadId;const cap=['online','local'].includes(service)?{ai:service==='online'}:await api('/capabilities');setService(cap.ai?'online':'local');if('webSearch' in cap)setWebAvailable(Boolean(cap.webSearch));
      if(!cap.ai){setWork(previous=>({status:'local',createdAt:previous?.createdAt}));if(!tid){const t=await api('/courses/'+courseId+'/student-chats',{title:'گفت‌وگوی جدید'});tid=t.id}}const submitted=await api(cap.ai?'/courses/'+courseId+'/ai/jobs':'/courses/'+courseId+'/student-chats/'+tid+'/local',{threadId:tid||undefined,createThread:cap.ai&&!tid,fastAnswer:cap.ai&&fastAnswer&&!webSearch,resilient:cap.ai,lessonId:lessonId||null,contextMode:lessonId?'lesson':'general',question:text.trim(),purpose,documentIds,publicTopic:webSearch?text.trim().slice(0,200):''});
      if(submitted.threadId)tid=submitted.threadId;
      if(tid)setThreads(previous=>[{id:tid,title:previous.find(t=>t.id===tid)?.title||'گفت‌وگوی جدید'},...previous.filter(t=>t.id!==tid)]);
      if(submitted.result&&(submitted.status==='completed'||submitted.saved===true)){
        completedInline=true;const completedId=submitted.id||submitted.turnId;
        if(tid!==threadId&&tid){inlineThread.current={courseId,threadId:tid};setThreadId(tid)}
        setMessages(previous=>completedId&&previous.some(m=>m.jobId===completedId)?previous:[...previous,{role:'user',jobId:completedId,text:text.trim()},{role:'bot',jobId:completedId,text:formatConsultResult(submitted.result,text),result:submitted.result}]);setTyping(false);setWork(null)
      }
      else if(cap.ai&&submitted.id&&tid){
        sentJobs.current.add(submitted.id);submittedJob.current={courseId,threadId:tid,jobId:submitted.id};if(tid!==threadId)setThreadId(tid);
        setMessages(previous=>previous.some(m=>m.jobId===submitted.id)?previous:[...previous,{role:'user',jobId:submitted.id,text:text.trim(),context:[lessonId?lessons.find(l=>l.id===lessonId)?.title:'پرسش عمومی',...documents.filter(d=>d.courseId===courseId).map(d=>d.name)].filter(Boolean).join(' · ')}]);
        setWork(previous=>({status:'queued',createdAt:previous?.createdAt}))
      }if(!completedInline&&tid&&tid!==threadId)setThreadId(tid);setInput(current=>current.trim()===text.trim()?'':current);if(!cap.ai&&!submitted.result)void refreshThreads().catch(()=>{});if(submitted.status!=='completed'&&!submitted.result)setThreadRefresh(n=>n+1);
    }catch(e){setNotice(e instanceof Error?e.message:'ارسال انجام نشد؛ متن درخواست حفظ شده است.');setInput(current=>current.trim()?current:text);setTyping(false);setWork(null)}finally{posting.current=false;if(!completedInline)setThreadRefresh(n=>n+1)}
  }

  return (
    <div className="student-conversation-layout flex h-dvh overflow-hidden bg-white text-[#233e2e]" style={chatHeight?{height:chatHeight}:undefined} dir="rtl" data-compact={chatHeight!==undefined&&chatHeight<420}>
      {sidebar && (
        <button
          aria-label="بستن منو"
          onClick={() => setSidebar(false)}
          className="fixed inset-0 z-40 bg-[#233e2e]/30 lg:hidden"
        />
      )}
      <aside
        id="student-ai-sidebar"
        aria-label="فهرست گفت‌وگو"
        aria-hidden={mobile&&!sidebar}
        inert={mobile&&!sidebar?true:undefined}
        className={`fixed inset-y-0 right-0 z-50 flex w-[280px] flex-col bg-[#f5f3f0] p-3 transition-transform lg:static lg:translate-x-0 ${sidebar ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex h-14 items-center justify-between px-2">
          <h2 className="student-chat-menu-title">گفت‌وگوهای شما</h2>
          <button
            onClick={() => setSidebar(false)}
            aria-label="بستن فهرست گفت‌وگو"
            className="grid size-9 place-items-center rounded-xl text-[#827b89] hover:bg-white lg:hidden"
          >
            <Icon name="close" className="size-5" />
          </button>
        </div>
        <button
          onClick={newChat}
          disabled={typing}
          className="mt-4 flex items-center gap-3 rounded-2xl border border-[#ded9d3] bg-white px-4 py-3.5 text-xs font-bold shadow-sm transition hover:border-[#6e9c76]"
        >
          <span className="grid size-7 place-items-center rounded-lg bg-[#1d704b] text-lg font-light text-white">
            +
          </span>
          گفت‌وگوی جدید

        </button>
        <div className="mt-5 flex-1 overflow-y-auto px-1">
          <h2 className="student-ai-history-heading">گفت‌وگوهای ذخیره‌شده</h2>
          <ChatHistoryList threads={threads} active={threadId} disabled={typing} onSelect={id=>{setTyping(true);setWork({status:'reading',createdAt:new Date().toISOString()});setThreadId(id);setThreadRefresh(n=>n+1);setSidebar(false);setNotice('')}} onRename={async(id,title)=>{await api('/courses/'+courseId+'/student-chats/'+id+'/rename',{title});await refreshThreads()}}/>
          {!threads.length&&<p className="student-ai-history-empty">برای شروع یک گفت‌وگوی مستقل، پیام بفرستید یا گفت‌وگوی جدید بسازید.</p>}
          <p className="student-ai-history-empty">گفت‌وگوها برای همین حساب و دوره ذخیره می‌شوند و پس از ورود دوباره قابل مشاهده‌اند.</p>
        </div>
        <div className="border-t border-[#e2ddd7] pt-3">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-[#e4eedb] text-lg">
              <Icon name="user" className="size-5"/>
            </span>
            <span>
              <b className="block text-[10px]">{userName||'حساب من'}</b>
              <small className="text-[8px] text-[#99929e]">بازگشت به داشبورد</small>
            </span>
            <Icon name="arrow" className="mr-auto size-3 rotate-180 text-[#89818e]" />
          </Link>
        </div>
      </aside>

      <section className="student-assistant-chat relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-[68px] shrink-0 items-center border-b border-[#eeeae5] px-4 md:px-6">
          <button
            onClick={() => setSidebar(true)}
            aria-label="باز کردن فهرست گفت‌وگو"
            aria-expanded={sidebar}
            aria-controls="student-ai-sidebar"
            className="ml-3 grid size-10 place-items-center rounded-xl hover:bg-[#f5f2ef] lg:hidden"
          >
            <Icon name="menu" className="size-5" />
          </button>
          <div className="flex items-center gap-2 rounded-xl px-2 py-2 text-sm font-black">
            دستیار نووا

          </div>
          <AiGuide scope=".student-assistant-chat" sections={[{selector:'[aria-label="باز کردن فهرست گفت‌وگو"]',title:'گفتگوی دلخواه شما',body:'در فهرست گفتگوها، مداد کنار نام را بزنید و عنوان دلخواه بنویسید؛ نام اختیاری است و پیام اول آن را عوض نمی‌کند. هر گفتگو مستقل و مخصوص همین حساب و دوره است.'},{selector:'textarea',title:'پرسش، فایل و جستجو',body:'فارسی یا انگلیسی بنویسید، لینک عمومی را در پیام بگذارید و با گیره فایل PDF متنی، DOCX، TXT یا MD تا ۱٫۵ مگابایت پیوست کنید. جستجوی عمومی وب اختیاری است. پاسخ و منابع را بررسی کنید.'},{selector:'.student-ai-context',title:'درس و هدف پاسخ',body:'دوره، درس و هدف پاسخ را مشخص کنید تا راهنمایی مرتبط بگیرید. از فهرست گفتگوها برای ادامه جلسه‌های قبلی استفاده کنید.'}]} label="راهنمای دستیار"/><div className="mr-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-[9px] text-[#918a96] sm:flex">
              <i className={"size-1.5 rounded-full "+(service==='online'?'bg-[#5ac277]':service==='local'?'bg-[#c89f4c]':'bg-[#a9a9a9]')} aria-hidden="true"/>
              {typing?'درخواست در حال پیگیری':service==='online'||service==='local'?'آمادهٔ پاسخ‌گویی':service==='unknown'?'وضعیت اتصال نامشخص':'بررسی سرویس…'}
            </span>
            <Link
              href="/"
              className="grid size-9 place-items-center rounded-xl border border-[#e7e2dd] text-[#77707e] hover:bg-[#f7f5f2]"
              aria-label="داشبورد"
            >
              <Icon name="close" className="size-4" />
            </Link>
          </div>
        </header>

        <ContextPicker courseId={courseId} lessonId={lessonId} disabled={typing||uploading} onConfirm={(cid,lid)=>{const url=new URL(location.href);url.searchParams.set('course',cid);history.replaceState(null,'',url);window.dispatchEvent(new Event('nova:navigation'));if(cid!==courseId){pickedLesson.current=lid;setCourseId(cid)}else setLessonId(lid)}}/>

        {contextError&&<p className="student-ai-context-error" role="alert">{contextError}<button type="button" disabled={typing} onClick={()=>setContextAttempt(x=>x+1)}>تلاش دوباره</button></p>}
        {!contextLoading&&!contextError&&!lessonId&&<p className="student-context-help">می‌توانید هر پرسشی بپرسید؛ انتخاب دوره و درس، فقط زمینهٔ اختیاری پاسخ است.</p>}
        <div className="flex-1 overflow-y-auto">
          {messages.length === 0 && !typing ? (
            <div className="student-ai-welcome mx-auto flex min-h-full max-w-[780px] flex-col justify-center px-5 py-16">
              <div className="student-ai-welcome-intro mb-9 text-center">
                <span className="relative mx-auto grid size-16 place-items-center rounded-[22px] bg-[#1d704b] text-white shadow-[0_12px_35px_rgba(81,45,168,.22)]">
                  <Icon name="spark" className="size-8" />
                  <i className="absolute -left-1 -top-1 size-4 rounded-full border-4 border-white bg-[#b7f536]" />
                </span>
                <h1 className="mt-6 text-[24px] font-black md:text-[30px]">
                  سلام {userName?userName.split(' ')[0]:'دوست من'}، امروز چی یاد بگیریم؟
                </h1>
                <p className="mx-auto mt-2 max-w-md text-[11px] leading-6 text-[#8e8793]">
                  درباره هر موضوع درسی سؤال بپرس، فایل یا منبع اضافه کن یا برای تمرین و مرور درس کمک بگیر.
                </p>
              </div>
              <div className="student-ai-starter-grid grid gap-3 sm:grid-cols-2">
                {genericStarters.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => {setInput(lessonId?item.text+String(lessons.find(l=>l.id===lessonId)?.title||'درس انتخاب‌شده'):item.text);inputRef.current?.focus()}}
                    disabled={typing||contextLoading||!courseId}
                    className="student-ai-starter group rounded-[20px] border border-[#e7e2dd] bg-white p-4 text-right transition hover:-translate-y-0.5 hover:border-[#83aa86] hover:shadow-[0_10px_30px_rgba(49,37,69,.07)]"
                  >
                    <span className="mb-4 grid size-9 place-items-center rounded-xl bg-[#eaf2e4] text-[#30764c] transition group-hover:bg-[#1d704b] group-hover:text-white">
                      <Icon name={item.icon} className="size-4" />
                    </span>
                    <b className="block text-[11px]">{item.title}</b>
                    <span className="mt-1 block text-[9px] text-[#99929e]">{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[820px] px-4 py-8 md:px-8">
              {messages.map((message, index) => (
                <div key={index} id={'student-ai-message-'+index} role={message.error?'alert':undefined} className={'student-ai-message mb-8 flex gap-3 md:gap-4 '+message.role+(message.error?' is-error':'')}>
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-[11px] ${message.role === 'bot' ? 'bg-[#1d704b] text-white' : 'bg-[#e4eedb] text-lg'}`}
                  >
                    {message.role === 'bot' ? <Icon name="spark" className="size-4" /> : <Icon name="user" className="size-4"/>}
                  </span>
                  <div className="min-w-0 flex-1 pt-1">
                    <b className="mb-2 block text-[10px]">
                      {message.role === 'bot' ? 'دستیار نووا' : 'شما'}
                    </b>
                    {message.context&&<small className="student-ai-message-context">{message.context}</small>}
                    {message.result&&<AiResponseStatus result={message.result}/>}<AiMessage text={message.result?String(message.result.answer||''):message.text}/>{message.result&&<AiEvidence sources={message.result.sources} webStatus={message.result.webStatus} linkNotices={message.result.linkNotices} mode={message.result.mode} verification={message.result.verification}/>} {message.retry&&<div className="ai-retry-card"><p>{message.failedReason}</p><div className="student-ai-retry-actions"><button type="button" disabled={typing} onClick={()=>restoreRetry(message)}><RotateCcw size={15}/>ویرایش و ارسال دوباره</button>{message.fallback&&<button type="button" disabled={typing} onClick={()=>void localFallback(message)}><BookOpen size={15}/>استخراج از منابع دوره</button>}</div></div>}
                    {message.role==='bot'&&<div className="student-ai-response-actions"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(message.text);setNotice('پاسخ کپی شد.')}catch{setNotice('کپی خودکار ممکن نیست؛ متن پاسخ را انتخاب کنید.')}}}><Copy size={14}/>کپی پاسخ</button>{message.error&&<button type="button" disabled={typing} onClick={()=>{setInput([...messages.slice(0,index)].reverse().find(m=>m.role==='user')?.text||'');inputRef.current?.focus()}}><RotateCcw size={14}/>ویرایش و ارسال دوباره</button>}</div>}
                  </div>
                </div>
              ))}
              {typing && <div className="student-ai-pending mb-8 flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-[11px] bg-[#1d704b] text-white"><Icon name="spark" className="size-4"/></span><div className="min-w-0 flex-1"><AiWorking status={work?.status||'reading'} createdAt={work?.createdAt}/></div></div>}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <div className="student-chat-composer shrink-0 bg-gradient-to-t from-white via-white to-white/0 px-4 pb-4 pt-4">
          <div className="mx-auto max-w-[780px]">
            <div className="student-input-surface rounded-[18px] border border-[#dcdfe4] bg-white p-2">
              <div className="student-ai-files">{documents.filter(d=>d.courseId===courseId).map(d=><span key={d.id}>{d.name}<button type="button" aria-label={'حذف پیوست '+d.name} disabled={typing} onClick={()=>setDocuments(items=>items.filter(x=>x.id!==d.id))}><X size={13}/></button></span>)}</div>{uploadError&&<p role="alert">{uploadError}</p>}<input hidden ref={fileInput} type="file" accept=".pdf,.docx,.txt,.md" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void attach(file)}}/>

              <textarea
                ref={inputRef}
                aria-label="پیام دستیار"
                maxLength={4000}
                value={input}
                onChange={(event) => {setInput(event.target.value);setNotice('')}}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    send()
                  }
                }}
                rows={1}
                placeholder="پیام یا لینک مرجع را اینجا بنویس…"
                className="max-h-32 w-full resize-none bg-transparent px-3 py-2 text-xs leading-6 outline-none"
              />
              <div className="flex items-center justify-between px-1">
                <button type="button" className="student-attach" disabled={typing||uploading||contextLoading||!courseId} onClick={()=>fileInput.current?.click()}><Paperclip size={17}/>{uploading?'در حال بارگذاری…':'افزودن فایل'}</button><details ref={optionsRef} className="student-composer-tools"><summary>{webSearch?'وب فعال':'ابزارها'}</summary><div><label className="student-web-toggle"><input type="checkbox" checked={fastAnswer} disabled={typing||webSearch||service!=='online'} onChange={e=>setFastAnswer(e.target.checked)}/>پاسخ سریع از منابع تأییدشده</label><label className="student-web-toggle"><input type="checkbox" checked={webSearch} disabled={typing||service!=='online'||!webAvailable} onChange={e=>setWebSearch(e.target.checked)}/>جست‌وجوی منابع عمومی وب</label><ChatPurpose value={purpose} onChange={setPurpose} text={input} disabled={typing}/></div></details>
                <button
                  aria-label="ارسال پیام دستیار"
                  onClick={() => send()}
                  disabled={!input.trim() || typing || uploading || contextLoading || !courseId}
                  className="grid size-9 place-items-center rounded-[12px] bg-[#1d704b] text-white transition disabled:bg-[#ddd8e2]"
                >
                  <Icon name="send" className="size-4" />
                </button>
              </div>
            </div>
            {notice&&<div className="student-ai-action-notice chat-transient-notice" role="status"><span>{notice}</span><button type="button" aria-label="بستن اعلان گفتگو" onClick={()=>setNotice('')}>×</button></div>}
            <p className="mt-2 text-center text-[8px] text-[#aaa4ae]">
              دستیار نووا ممکن است اشتباه کند؛ پاسخ‌های مهم را با محتوای درس بررسی کن.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
