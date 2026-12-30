import {useEffect,useRef,useState} from 'react';
import {VoiceConversation,type VoicePhase} from './voice-conversation';
import {beginConversationCapture,playInContext} from './voice-capture';
import {createNovaAnswerAdapter,createNovaTts,type Context} from './voice-nova-adapter';
import {api} from '../live/api';
import {usableTranscript} from './voice-turn';
type Session={stop:AbortController;conversation:VoiceConversation;audio?:AudioContext;auto:boolean};
export function useVoiceConversation(context:Context,enabled:boolean,onHistory?:()=>void){
  const live=useRef<Session|null>(null),latest=useRef(context),history=useRef(onHistory);latest.current=context;history.current=onHistory;
  const [phase,setPhase]=useState<VoicePhase|'loading'>('idle'),[partial,setPartial]=useState(''),[draft,setDraft]=useState(''),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[spoken,setSpoken]=useState(''),[level,setLevel]=useState(0),[error,setError]=useState('');
  const phaseRef=useRef<VoicePhase|'loading'>('idle');
  function update(p:VoicePhase|'loading'){phaseRef.current=p;setPhase(p);if(p!=='speaking'&&p!=='listening')setLevel(0);}
  function release(){const s=live.current;if(s){live.current=null;s.stop.abort();s.conversation.stop();}setPartial('');setSpoken('');setLevel(0);}
  function stop(){release();update('stopped');history.current?.();}
  // Treat role/course/lesson changes and unmount as a hard session boundary.
  useEffect(()=>{update('idle');setPartial('');setDraft('');setQuestion('');setAnswer('');setSpoken('');setError('');return()=>{const s=live.current;if(s){live.current=null;s.stop.abort();s.conversation.stop();}};},[context.role,context.courseId,context.lessonId,enabled]);
  async function start(autoSubmit:boolean){
    if(!enabled||live.current)return;setError('');setQuestion('');setAnswer('');setPartial('');setDraft('');setSpoken('');update('loading');
    const snapshot={...latest.current,documentIds:[...(latest.current.documentIds||[])],links:[...(latest.current.links||[])]};
    const controller=new AbortController();let s:Session;
    try{
      const modelAnswer=createNovaAnswerAdapter(snapshot,(path,data,signal)=>api(path,data,signal));
      const convo=new VoiceConversation({answer:modelAnswer,synthesize:createNovaTts(snapshot.role),play:async(b,signal)=>{if(!s.audio)throw Error('پخش کننده آماده نیست.');await playInContext(s.audio,b,signal,v=>{if(live.current===s)setLevel(v);});},phase:p=>{if(live.current!==s)return;if(p==='unavailable'){release();history.current?.();}update(p);},onAnswer:t=>{if(live.current===s){setAnswer(t);history.current?.();}},onSpoken:t=>{if(live.current===s)setSpoken(t);},onError:t=>{if(live.current===s)setError(t);}});
      s={stop:controller,conversation:convo,auto:autoSubmit};live.current=s;
      const capture=await beginConversationCapture({partial:t=>{if(live.current===s)setPartial(t);},utterance:t=>{if(live.current!==s)return;setDraft(t);if(s.auto){setError('');setQuestion(t);setAnswer('');setDraft('');void convo.submit(t);}},bargeIn:()=>{if(live.current===s)convo.interrupt();},playing:()=>phaseRef.current==='speaking',playbackText:()=>convo.answerText,level:v=>{if(live.current===s&&phaseRef.current==='listening')setLevel(v);},error:m=>{if(live.current===s){setError(m);stop();}}},controller.signal);
      if(live.current!==s){capture.stop();return;}s.audio=capture.audio;convo.start();
    }catch(e){if(!controller.signal.aborted){live.current=null;controller.abort();setError(e instanceof Error?e.message:'راه‌اندازی گفت‌وگو ناموفق بود.');update('unavailable');}}
  }
  function submit(){const s=live.current;if(!s||!usableTranscript(draft))return;setError('');setQuestion(draft);setAnswer('');setDraft('');void s.conversation.submit(draft);}
  return {phase,partial,draft,setDraft,question,answer,spoken,level,error,start,stop,submit,interrupt:()=>live.current?.conversation.interrupt()};
}
