import ContextPicker from './ContextPicker';
import {useTransientNotice} from './useTransientNotice';
import ChatHistoryList,{type ChatThread} from './ChatHistoryList';
import MobileDrawer from './MobileDrawer';
import AiWorking,{aiWorkState} from './AiWorking';
import {aiFailureMessage} from './ai-failure';
import AiMessage from './AiMessage';
import AiEvidence from './AiEvidence';
import AiResponseStatus from './AiResponseStatus';
import {useEffect,useRef,useState} from 'react';
import {Plus,MessageSquare,Sparkles,FileText,Link2,BookOpen,RefreshCw} from 'lucide-react';
import {useSession} from '../src/live/shared';
import {api,ApiError,type Row} from '../src/live/api';
import {createReadScope} from '../src/live/read-queue';
import SourceComposer,{type ComposerMessage} from './SourceComposer';
import {downloadDocument} from './document-attachments';
import {verifiedJobAnswer} from './assistant-job-result';
import './teacher-conversation.css';
export default function TeacherConversation({course,lessonId='',onContextChange}:{course:string;lessonId?:string;onContextChange?:(cid:string,lid:string)=>void}){const [threads,setThreads]=useState<ChatThread[]>([]),[thread,setThread]=useState(''),[messages,setMessages]=useState<Row[]>([]),[jobs,setJobs]=useState<Row[]>([]),[question,setQuestion]=useState(''),[busy,setBusy]=useState(false),[syncing,setSyncing]=useState(false),[refreshVersion,setRefreshVersion]=useState(0),[workStart,setWorkStart]=useState(''),[error,setError]=useTransientNotice(),[online,setOnline]=useState(false),[composerVersion,setComposerVersion]=useState(0);const area=useRef<HTMLDivElement>(null),sentJobs=useRef(new Set<string>()),readError=useRef(''),activeJob=useRef<{id:string;threadId:string;turnKey?:string}|null>(null),skipHistory=useRef('');const {user}=useSession(),selectionKey='nova-teacher-thread:'+user?.id+':'+course;function remember(id:string){setThread(id);try{sessionStorage.setItem(selectionKey,id||'__new__')}catch{}}
 useEffect(()=>{let live=true;setThread('');setMessages([]);setJobs([]);setThreads([]);setSyncing(false);setError('');sentJobs.current.clear();activeJob.current=null;readError.current='';if(course)api('/courses/'+course+'/conversations').then(r=>{if(live){setThreads(r.threads);setOnline(r.online);setThread('')}}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[course]);
 const pending=jobs.some(j=>j.status==='queued'||j.status==='running');
 useEffect(()=>{
  if(!thread){setMessages([]);setJobs([]);setSyncing(false);return}
  let live=true,timer:ReturnType<typeof setTimeout>,inFlight=false;const scope=createReadScope();
  const refresh=async()=>{if(!live||inFlight)return;inFlight=true;let delay=30000;
   try{if(document.visibilityState==='visible'){
    const active=activeJob.current;
    if(active?.threadId===thread){
     const r=await scope.read(signal=>api('/courses/'+course+'/ai/jobs?jobId='+encodeURIComponent(active.id),undefined,signal));if(!live)return;
     const job=r.jobs.find((j:Row)=>j.id===active.id);if(!job)throw Error('وضعیت درخواست هنوز در دسترس نیست.');
     setJobs(previous=>[...previous.filter(j=>j.id!==job.id),job]);setSyncing(false);
     if(['queued','running'].includes(job.status)){delay=Date.now()-Date.parse(job.created_at)<8000?650:1200;}
     else{
      activeJob.current=null;const answer=verifiedJobAnswer(job,job.id,thread);
      if(answer){const turnKey=active.turnKey||JSON.parse(job.input_json||'{}').teacherTurnId;
       setMessages(previous=>previous.some(m=>m.role==='assistant'&&JSON.parse(m.context_json||'{}').turnKey===turnKey&&turnKey)?previous:[...previous,{id:job.id+'-assistant',role:'assistant',body:answer.result.answer,context_json:JSON.stringify({...answer.result,turnKey}),mode:answer.result.mode||'online',created_at:new Date().toISOString()}]);}
      else if(!['blocked','failed'].includes(job.status)){const full=await scope.read(signal=>api('/courses/'+course+'/conversations/'+thread,undefined,signal));if(live){setMessages(full.messages);setJobs(full.jobs);}}
     }
    }else{
     const r=await scope.read(signal=>api('/courses/'+course+'/conversations/'+thread,undefined,signal));if(!live)return;setMessages(r.messages);setJobs(r.jobs);setSyncing(false);
     const job=r.jobs.find((j:Row)=>['queued','running'].includes(j.status));if(job){activeJob.current={id:job.id,threadId:thread,turnKey:JSON.parse(job.input_json||'{}').teacherTurnId};delay=650;}
    }
    if(readError.current)setError('');readError.current='';
   }}catch(e){const message=(e as Error).message;if(live){if(e instanceof ApiError&&[403,404].includes(e.status)){setSyncing(false);setThread('');setMessages([]);setJobs([]);activeJob.current=null}else{setSyncing(true);delay=3000}if(readError.current!==message){readError.current=message;setError(message)}}}
   finally{inFlight=false;if(live)timer=setTimeout(()=>void refresh(),delay)}
  };
  if(skipHistory.current===thread){skipHistory.current='';timer=setTimeout(()=>void refresh(),30000)}else void refresh();return()=>{live=false;scope.close();clearTimeout(timer)};
 },[thread,course,refreshVersion]);
 useEffect(()=>{if(area.current)area.current.scrollTop=area.current.scrollHeight},[messages.length,jobs.map(j=>j.status).join(',')]);
 useEffect(()=>{for(const job of jobs)if(job.status==='blocked'&&sentJobs.current.delete(job.id))setError(aiFailureMessage(JSON.parse(job.result_json||'{}')));else if(job.status==='completed')sentJobs.current.delete(job.id)},[jobs]);
 async function send(payload:ComposerMessage){if(busy||pending||syncing)return;setBusy(true);setWorkStart(new Date().toISOString());setError('');let accepted=false;try{
  let tid=thread;if(!tid){const r=await api('/courses/'+course+'/conversations',{title:'گفت‌وگوی جدید'});tid=r.id}
  const submitted=await api('/courses/'+course+'/conversations/'+tid+'/messages',{...payload,resilient:true,lessonId:lessonId||null});accepted=true;
  setThreads(previous=>previous.some(t=>t.id===tid)?previous:[{id:tid,title:'گفت‌وگوی جدید'},...previous]);
  if(submitted.id){
   sentJobs.current.add(submitted.id);activeJob.current={id:submitted.id,threadId:tid,turnKey:submitted.turnKey};
   setJobs(previous=>[...previous.filter(j=>j.id!==submitted.id),{id:submitted.id,status:'queued',created_at:new Date().toISOString(),input_json:JSON.stringify({...payload,threadId:tid,teacherTurnId:submitted.turnKey})}]);
   if(submitted.message)setMessages(previous=>previous.some(m=>m.id===submitted.message.id)?previous:[...previous,submitted.message]);if(tid!==thread)remember(tid);setRefreshVersion(x=>x+1);
  }else if(Array.isArray(submitted.messages)){setMessages(previous=>[...previous,...submitted.messages.filter((m:Row)=>!previous.some(p=>p.id===m.id))]);skipHistory.current=tid;if(tid!==thread)remember(tid);setRefreshVersion(x=>x+1);}
  else {if(tid!==thread)remember(tid);setSyncing(true);setRefreshVersion(x=>x+1);}
  setQuestion(current=>current.trim()===payload.question.trim()?'':current);
 }catch(e){if(!accepted)throw e;setSyncing(true);setRefreshVersion(x=>x+1);setError('پیام ثبت شده است؛ در حال دریافت دوباره وضعیت آن هستیم.')}finally{setBusy(false)}}
 async function newChat(){if(busy||!course)return;setBusy(true);setError('');try{const r=await api('/courses/'+course+'/conversations',{title:'گفت‌وگوی جدید'});setThreads(list=>[{id:r.id,title:'گفت‌وگوی جدید'},...list]);activeJob.current=null;remember(r.id);setComposerVersion(v=>v+1);setQuestion('');setMessages([]);setJobs([])}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 function selectThread(id:string){if(id===thread)return;setMessages([]);setJobs([]);setSyncing(true);setWorkStart(new Date().toISOString());activeJob.current=null;remember(id);setComposerVersion(v=>v+1);setQuestion('');setError('')}
 async function renameThread(id:string,title:string){const r=await api('/courses/'+course+'/conversations/'+id+'/rename',{title});setThreads(list=>list.map(t=>t.id===id?{...t,title:r.title}:t))}
 return <section className="teacher-conversation" aria-label="گفت‌وگوی چندمنبعی دبیر" dir="rtl"><aside className="tc-sidebar"><button className="tc-new" disabled={busy||syncing||!course} onClick={()=>void newChat()}><Plus size={18}/>گفت‌وگوی جدید</button><h2>گفت‌وگوهای این دوره</h2><ChatHistoryList threads={threads} active={thread} disabled={busy||syncing} onSelect={selectThread} onRename={renameThread}/><p>فایل‌ها و گفتگوها خصوصی‌اند. در هر پیام می‌توانید منابع متفاوتی انتخاب کنید.</p></aside><div className="tc-main"><ContextPicker courseId={course} lessonId={lessonId} onConfirm={(cid,lid)=>onContextChange?.(cid,lid)} disabled={busy||pending||syncing}/><header><MobileDrawer title="گفت‌وگوهای این دوره" triggerLabel="فهرست گفتگو"><button data-close-drawer className="tc-new" disabled={busy||syncing||!course} onClick={()=>void newChat()}><Plus size={18}/>گفت‌وگوی جدید</button><h2>گفت‌وگوهای این دوره</h2><ChatHistoryList threads={threads} active={thread} disabled={busy||syncing} closeOnSelect onSelect={selectThread} onRename={renameThread}/><p>فایل‌ها و گفتگوها خصوصی‌اند. در هر پیام می‌توانید منابع متفاوتی انتخاب کنید.</p></MobileDrawer><Sparkles size={24}/><div><h1>گفت‌وگو با دستیار</h1><small>چند منبع، یک گفت‌وگوی پیوسته</small></div><button className="tc-mobile-new" aria-label="گفت‌وگوی جدید" disabled={busy||syncing||!course} onClick={()=>void newChat()}><Plus size={18}/></button><span className="tc-mode-label">{online?'آمادهٔ پاسخ‌گویی':'آمادهٔ پاسخ‌گویی از منابع'}</span></header><div className="tc-messages" ref={area} aria-live="polite">{!messages.length?<div className="tc-welcome"><Sparkles size={34}/><h2>برای درس بعدی، از کجا شروع کنیم؟</h2><p>فارسی یا انگلیسی سؤال بپرسید، فایل اضافه کنید یا لینک یک صفحه عمومی را بفرستید. افزودن منبع اختیاری است.</p><div>{['این منابع را با هم مقایسه کن','نکات مهم را خلاصه کن','یک مثال آموزشی پیشنهاد بده'].map(text=><button key={text} onClick={()=>setQuestion(text)}>{text}</button>)}</div></div>:messages.map(m=>{const context=JSON.parse(m.context_json||'{}');return <article key={m.id} className={'tc-message '+m.role}>{m.role==='assistant'&&<span className="tc-assistant-mark"><Sparkles size={20}/></span>}<div><small>{m.role==='user'?'شما':'دستیار نووا'}</small>{m.role==='assistant'&&<AiResponseStatus result={context} transportMode={m.mode}/>}<AiMessage text={m.body}/>{context.documents?.length>0&&<div className="tc-attachments">{context.documents.map((d:Row)=><button key={d.id} onClick={()=>downloadDocument(course,d.id).catch(e=>setError(e.message))}><FileText size={23}/><span>{d.name}<small>{d.pages} بخش · {Math.ceil(d.bytes/1024)} KB</small></span></button>)}</div>}{context.links?.map((link:string)=><a className="tc-link-attachment" key={link} href={link} target="_blank" rel="noopener noreferrer"><Link2 size={15}/>{link}</a>)}{m.role==='assistant'&&<AiEvidence sources={context.sources} webStatus={context.webStatus} mode={context.mode||m.mode} verification={context.verification}/>}</div></article>})}{jobs.filter((j,i)=>['blocked','failed'].includes(j.status)&&!jobs.slice(0,i).some(newer=>newer.status==='completed'&&JSON.parse(newer.input_json||'{}').question===JSON.parse(j.input_json||'{}').question)).slice().reverse().map(j=>{const request=JSON.parse(j.input_json||'{}'),result=JSON.parse(j.result_json||'{}');return <div className="ai-retry-card" key={j.id}><strong dir="auto">{request.question}</strong><p>{aiFailureMessage(result)}</p><button type="button" disabled={busy||pending||syncing} onClick={()=>{setQuestion(request.question||'');setError('پیش از ارسال دوباره، زمینه و منابع پیام را بررسی کنید.');document.getElementById('teacher-assistant-message')?.focus()}}>ویرایش و ارسال دوباره</button></div>})}{jobs.filter(j=>j.status==='queued'||j.status==='running').map(j=><AiWorking key={j.id} status={syncing?'reconnecting':aiWorkState(j.status,j.result_json)} createdAt={j.created_at}/>)}{!pending&&(busy||syncing)&&<AiWorking status={syncing?'reconnecting':'sending'} createdAt={workStart}/>}</div>{error&&<div className="composer-error chat-transient-notice" role="status"><span>{error}</span><button aria-label="بستن اعلان گفتگو" onClick={()=>setError('')}>×</button></div>}<SourceComposer key={course+':'+composerVersion} course={course} value={question} onChange={v=>{setQuestion(v);setError('')}} busy={busy||pending||syncing} online={online} automaticMode onSend={send} id="teacher-assistant-message"/></div></section>
}
