import {useEffect,useRef,useState} from 'react';
import {VoiceConversation,type VoicePhase} from './voice-conversation';
import {beginConversationCapture,playInContext} from './voice-capture';
import {createNovaAnswerAdapter,createNovaTts,type Context} from './voice-nova-adapter';
import {api} from '../live/api';
import {usableTranscript} from './voice-turn';
type Session={stop:AbortController;conversation:VoiceConversation;audio?:AudioContext;auto:boolean};
/** Adapter for the eventual chosen design. No always-on microphone or automatic startup. */
export function useVoiceConversation(context:Context,enabled:boolean){
  const live=useRef<Session|null>(null),latest=useRef(context);latest.current=context;
  const [phase,setPhase]=useState<VoicePhase|'loading'>('idle'),[partial,setPartial]=useState(''),[draft,setDraft]=useState(''),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[error,setError]=useState('');
  const phaseRef=useRef<VoicePhase|'loading'>('idle');
  function update(p:VoicePhase|'loading'){phaseRef.current=p;setPhase(p);}
  function stop(){const s=live.current;if(s){live.current=null;s.stop.abort();s.conversation.stop();}setPartial('');update('stopped');}
  // Treat role/course/lesson changes and unmount as a hard session boundary.
  useEffect(()=>()=>{const s=live.current;if(s){live.current=null;s.stop.abort();s.conversation.stop();}},[context.role,context.courseId,context.lessonId,enabled]);
  async function start(autoSubmit:boolean){
    if(!enabled||live.current)return;setError('');setQuestion('');setAnswer('');setPartial('');setDraft('');update('loading');
    const snapshot={...latest.current,documentIds:[...(latest.current.documentIds||[])]};
    const controller=new AbortController();let s:Session;
    try{
      const modelAnswer=createNovaAnswerAdapter(snapshot,(path,data,signal)=>api(path,data,signal));
      const convo=new VoiceConversation({answer:modelAnswer,synthesize:createNovaTts(snapshot.role),play:async(b,signal)=>{if(!s.audio)throw Error('پخش کننده آماده نیست.');await playInContext(s.audio,b,signal);},phase:p=>{if(live.current===s)update(p);},onAnswer:t=>{if(live.current===s)setAnswer(t);},onError:t=>{if(live.current===s)setError(t);}});
      s={stop:controller,conversation:convo,auto:autoSubmit};live.current=s;
      const capture=await beginConversationCapture({partial:t=>{if(live.current===s)setPartial(t);},utterance:t=>{if(live.current!==s)return;setDraft(t);if(s.auto){setQuestion(t);setAnswer('');setDraft('');void convo.submit(t);}},bargeIn:()=>{if(live.current===s)convo.interrupt();},playing:()=>phaseRef.current==='speaking',playbackText:()=>convo.answerText,error:m=>{if(live.current===s){setError(m);stop();}}},controller.signal);
      if(live.current!==s){capture.stop();return;}s.audio=capture.audio;convo.start();
    }catch(e){if(!controller.signal.aborted){live.current=null;controller.abort();setError(e instanceof Error?e.message:'راه‌اندازی گفت‌وگو ناموفق بود.');update('unavailable');}}
  }
  function submit(){const s=live.current;if(!s||!usableTranscript(draft))return;setQuestion(draft);setAnswer('');setDraft('');void s.conversation.submit(draft);}
  return {phase,partial,draft,setDraft,question,answer,error,start,stop,submit,interrupt:()=>live.current?.conversation.interrupt()};
}
