import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VoiceTurnManager} from './src/voice-turn-manager.ts';
import {TurnDetector, unfinishedTranscript} from './src/voice-turn.ts';
const f=(amplitude,playing=false,playback='')=>({samples:new Float32Array(1600).fill(amplitude),rate:16000,playing,playback});
test('late partial containing conjunction prevents premature dispatch on the exact endpoint frame',async()=>{
 let frames=0,ended=0;let phrase='اگر سرعت جسم مثبت باشد';const submitted=[],errors=[];
 const m=new VoiceTurnManager(async()=>({push:async()=>{frames++;if(frames===16)phrase+=' و';return{partial:phrase}},finish:async()=>{ended++;return{text:phrase}},close(){}}),{partial(){},utterance:t=>submitted.push(t),bargeIn(){},error:e=>errors.push(e)});
 m.push(f(.08));m.push(f(.08));for(let i=0;i<14;i++)m.push(f(0));await m.idle();
 assert.deepEqual(submitted,[]);assert.equal(ended,0);
 phrase+=' شتاب منفی باشد، چه اتفاقی می‌افتد';m.push(f(.08));m.push(f(.08));for(let i=0;i<16;i++)m.push(f(0));await m.idle();
 assert.equal(ended,1);assert.deepEqual(submitted,[phrase]);assert.deepEqual(errors,[]);m.stop();
});
test('common Persian sentence introductions get extended waiting instead of immediate dispatch',()=>{
 for(const t of ['می‌خواستم بدانم','میخوام بدونم','سؤالم اینه','سوال من این است','منظورم اینه','می‌خواستم بپرسم'])assert.equal(unfinishedTranscript(t),true,t);
 for(const t of ['تبخیر چیست','بله','منظورم تبخیر است','این را می‌خواستم بدانم'])assert.equal(unfinishedTranscript(t),false,t);
});
import {createRequire} from 'node:module';
import {VoiceConversation} from './src/voice-conversation.ts';
const require=createRequire(import.meta.url);
const {followKind,contextFor}=require('./server/conversation-context.cjs');
const {localAnswer}=require('./server/local-answer.cjs');
const {retrieve}=require('./server/knowledge.cjs');
const {createServer}=require('./server.cjs');
test('subject-omitting Persian energy followup inherits only the actual prior topic',()=>{
 const h=[{role:'user',content:'اسمز چیست؟'},{role:'assistant',content:'در اسمز، آب از غشای نیمه‌تراوا به سمت پتانسیل آب کمتر حرکت می‌کند.'}];
 for(const q of ['آیا انرژی مصرف می‌کند؟','انرژی لازم دارد؟','پس انرژی مصرف می‌کنه؟','به انرژی نیاز دارد؟']){
  assert.equal(followKind(q),'referential',q);assert.match(localAnswer(q,h,true)?.text||'',/مستقیماً انرژی یا ATP مصرف نمی‌کند/,q);assert.equal(retrieve(q,h)[0]?.id,'osmosis-diffusion');assert.equal(localAnswer(q,[],true),null);
 }
 assert.equal(followKind('آیا آنزیم انرژی مصرف می‌کند؟'),'new');
 assert.equal(localAnswer('آیا انرژی مصرف می‌کند؟',[...h,{role:'user',content:'تبخیر چیست؟'},{role:'assistant',content:'تبدیل مایع به بخار است.'}],true),null);
});
test('hands-free pause to real local HTTP answer and five continuous turns, with one controlled TTS failure',async()=>{
 const code='test-access-code-long';let external=0;
 const app=createServer({env:{NOVA_DEMO_ACCESS_CODE:code},upstreamFetch:async()=>{external++;throw Error('unexpected network call')}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));
 const url='http://127.0.0.1:'+app.address().port;
 const post=(path,data,cookie='')=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json',cookie},body:JSON.stringify(data)});
 const cookie=(await post('/api/unlock',{code})).headers.get('set-cookie').split(';')[0];
 let phrase='',utterances=[],pending=[],answers=[],phases=[],synths=0,notices=[],errors=[],spoken=[];
 const convo=new VoiceConversation({answer:async function*(q){const r=await post('/api/chat',{question:q,topic:'general',voice:true},cookie);assert.equal(r.status,200);const body=await r.text();assert.match(body,/event: done/);for(const block of body.split('\n\n')){if(!block.startsWith('event: delta'))continue;const data=JSON.parse(block.split('\n').find(x=>x.startsWith('data: ')).slice(6));yield{text:data.text,approved:true};}},
 synthesize:async t=>{synths++;if(synths===2)throw Error('controlled pronunciation rejection');return new Blob([t]);},play:async b=>spoken.push(await b.text()),phase:p=>phases.push(p),onAnswer:t=>answers[answers.length-1]=t,onAudioError:e=>notices.push(e),onError:e=>errors.push(e)});
 const m=new VoiceTurnManager(async()=>({push:async()=>({partial:phrase}),finish:async()=>({text:phrase}),close(){}}),{partial(){},utterance:q=>{utterances.push(q);answers.push('');pending.push(convo.submit(q));},bargeIn:()=>convo.interrupt(),error:e=>errors.push(e)});
 convo.start();
 try{
  for(const [q,expected] of [['تبخیر چیست؟',/تبدیل مایع به بخار/],['یه مثال بزن',/لباس/],['یک مثال دیگر و متفاوت بزن. فقط یک جمله کوتاه.',/بشقاب/],['اسمز چیست؟',/پتانسیل آب کمتر/],['آیا انرژی مصرف می‌کند؟',/مستقیماً انرژی یا ATP مصرف نمی‌کند/]]){
   const before=utterances.length;phrase=q;for(let i=0;i<5;i++)m.push(f(.08));for(let i=0;i<12;i++)m.push(f(0));await m.idle();assert.equal(utterances.length,before,'mid-thought pause must not submit');
   for(let i=0;i<4;i++)m.push(f(.08));for(let i=0;i<26;i++)m.push(f(0));await m.idle();assert.equal(utterances.length,before+1);assert.equal(await pending.at(-1),true);assert.match(answers.at(-1),expected,q);assert.equal(phases.at(-1),'listening');
  }
  assert.equal(utterances.length,5);assert.equal(external,0);assert.equal(notices.length,1);assert.equal(errors.length,0);assert.equal(spoken.length,4);
 }finally{m.stop();convo.stop();app.closeAllConnections();await new Promise(r=>app.close(r));}
});
