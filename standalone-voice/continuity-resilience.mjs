import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {VoiceConversation} from './src/voice-conversation.ts';
import {VoiceTurnManager} from './src/voice-turn-manager.ts';
const require=createRequire(import.meta.url);
const {localAnswer}=require('./server/local-answer.cjs'),{followKind}=require('./server/conversation-context.cjs'),{retrieve}=require('./server/knowledge.cjs'),{createServer,MODEL}=require('./server.cjs');
const q1='تبخیر چیست؟ فقط یک جمله ساده و کوتاه بگو.';
const q2='پس چرا لباس خیس خشک می‌شود؟ فقط یک جمله کوتاه بگو.';
const q3='اگر هوا گرم‌تر باشد، تبخیر آب چه تغییری می‌کند؟ فقط یک جمله کوتاه بگو.';
const q4='اگر دما پایین‌تر برود چی؟';
const q5='یه مثال بزن، فقط یک جمله ساده و کوتاه بگو.';
const history=[{role:'user',content:q1},{role:'assistant',content:'تبخیر، تبدیل مایع به بخار از سطح آن است.'}];
test('exact three live demo questions remain answerable without the remote provider',()=>{
 let h=[],answers=[];
 for(const q of [q1,q2,q3,q4,q5]){const a=localAnswer(q,h,true);assert.ok(a,q);assert.equal(a.reference.id,'phase-change');h.push({role:'user',content:q},{role:'assistant',content:a.text});answers.push(a.text);}
 assert.match(answers[1],/آب.*لباس|لباس.*آب/);assert.match(answers[2],/معمولاً سریع‌تر/);assert.match(answers[3],/معمولاً کندتر/);assert.match(answers[4],/بشقاب|ظرف/);
});
test('new explicit topic, unsupported comparative factors and ambiguous temperature cannot invent a local answer',()=>{
 assert.equal(localAnswer('اگر دما بالاتر برود چی؟',[],true),null);
 assert.equal(localAnswer('اگر دما بالا برود و رطوبت هم بالا برود، تبخیر چه تغییری می‌کند؟',history,true),null);
 assert.equal(localAnswer('اگر هوا گرم‌تر باشد، نقطه جوش چه تغییری می‌کند؟',history,true),null);
 const other=[...history,{role:'user',content:'قانون اهم چیست؟'},{role:'assistant',content:'ولتاژ حاصل ضرب جریان و مقاومت است.'}];
 assert.equal(localAnswer('اگر دما بالاتر برود چی؟',other,true),null);
 assert.equal(followKind('یه مثال بزن، فقط یک جمله ساده و کوتاه بگو.'),'bare');
 assert.equal(followKind('اگر دما بالاتر برود چی؟'),'referential');
 assert.equal(followKind('اگر هوا گرم‌تر باشد، تبخیر آب چه تغییری می‌کند؟'),'new');
});
test('wet-clothes question is a precise phase-change anchor and keeps its topic for following contextual questions',()=>{
 const h=[{role:'user',content:q2},{role:'assistant',content:'آب لباس خیس در هوا تبخیر می‌شود و لباس خشک می‌شود.'}];
 assert.equal(retrieve(q2)[0]?.id,'phase-change');assert.equal(retrieve(q4,h)[0]?.id,'phase-change');assert.match(localAnswer(q4,h,true)?.text||'',/کندتر/);
 assert.equal(retrieve('آیا لباس به من می‌آید؟').length,0);
});
test('full hands-free loop through real server routes: provider 429, five related turns, two voice errors, then a different topic; no extra provider calls',async()=>{
 let external=0;
 const env={NOVA_DEMO_ACCESS_CODE:'local-only-test-code-1234',OPENROUTER_API_KEY:'synthetic-fixture-key-123456',OPENROUTER_MODEL:MODEL,NOVA_LOCAL_FALLBACK_ENABLED:'true',NOVA_CHAT_SESSION_TURNS:'20'};
 const app=createServer({env,upstreamFetch:async()=>{external++;return new Response('rate limited',{status:429,headers:{'retry-after':'60'}})}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 const post=(path,data,cookie='',signal)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json',cookie},body:JSON.stringify(data),signal});
 const cookie=(await post('/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE})).headers.get('set-cookie').split(';')[0];
 let phase='',text='',utterances=[],pending,phrase='',synths=0,notices=[],errors=[],modes=[],playCount=0,captureErrors=[];
 const c=new VoiceConversation({answer:async function*(q,s){const r=await post('/api/chat',{question:q,topic:'general',voice:true},cookie,s);assert.equal(r.status,200,q);for(const block of (await r.text()).split('\n\n')){let e=block.match(/^event: (.+)$/m)?.[1],d=block.match(/^data: (.+)$/m)?.[1];if(!d)continue;let o=JSON.parse(d);if(e==='delta')yield{text:o.text,approved:true};else if(e==='done')modes.push(o.mode);else if(e==='error')throw Error(o.error);}},synthesize:async t=>{synths++;if(synths===2||synths===4)throw Error('controlled voice rejection');return new Blob([t]);},play:async()=>{playCount++;},phase:p=>phase=p,onAnswer:t=>text=t,onAudioError:e=>notices.push(e),onError:e=>errors.push(e)});
 const frame=(a)=>({samples:new Float32Array(1600).fill(a),rate:16000,playing:false,playback:''});
 const m=new VoiceTurnManager(async()=>({push:async()=>({partial:phrase}),finish:async()=>({text:phrase}),close(){}}),{partial(){},utterance:q=>{utterances.push(q);pending=c.submit(q)},bargeIn:()=>c.interrupt(),error:e=>captureErrors.push(e)});c.start();
 try{
  for(const [q,expect] of [[q1,/تبدیل.*بخار/],[q2,/لباس/],[q3,/سریع‌تر/],[q4,/کندتر/],[q5,/بشقاب|ظرف/],['اسمز چیست؟',/پتانسیل آب کمتر/]]){
   const count=utterances.length;phrase=q;for(let i=0;i<5;i++)m.push(frame(.08));for(let i=0;i<11;i++)m.push(frame(0));await m.idle();assert.equal(utterances.length,count);
   for(let i=0;i<4;i++)m.push(frame(.08));for(let i=0;i<26;i++)m.push(frame(0));await m.idle();assert.equal(utterances.length,count+1);assert.equal(await pending,true,q);assert.match(text,expect,q);assert.equal(phase,'listening');
  }
  assert.equal(utterances.length,6);assert.deepEqual(modes,Array(6).fill('local'));assert.equal(external,1);assert.equal(notices.length,2);assert.equal(playCount,4);assert.deepEqual(errors,[]);assert.deepEqual(captureErrors,[]);
 }finally{m.stop();c.stop();app.closeAllConnections();await new Promise(r=>app.close(r))}
});
