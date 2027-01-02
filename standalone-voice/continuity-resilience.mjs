import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {VoiceConversation} from './src/voice-conversation.ts';
import {VoiceTurnManager,RecoveringVoiceTurnManager} from './src/voice-turn-manager.ts';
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

test('local recognition failure drops only damaged turn and resumes hands-free, with bounded recovery',async()=>{
 const notices=[],errors=[],utterances=[];let session=0,mode='push-failure',closed=0;
 const frame=a=>({samples:new Float32Array(1600).fill(a),rate:16000,playing:false,playback:''});
 const m=new RecoveringVoiceTurnManager(async()=>{
  session++;const active=mode;
  if(active==='create-failure')throw Error('controlled initialization failure');
  return {push:async()=>{if(active==='push-failure')throw Error('controlled push failure');return {partial:'تبخیر چیست'};},
  finish:async()=>{if(active==='finish-failure')throw Error('controlled finish failure');return {text:'تبخیر چیست'};},close(){closed++;}};
 },{partial(){},utterance:t=>utterances.push(t),bargeIn(){},error:e=>errors.push(e),recovered:e=>notices.push(e)},2);
 const speak=async()=>{for(let i=0;i<5;i++)m.push(frame(.08));for(let i=0;i<27;i++)m.push(frame(0));await m.idle();};
 await speak();assert.equal(notices.length,1);assert.deepEqual(utterances,[]);assert.deepEqual(errors,[]);
 mode='ok';await speak();assert.deepEqual(utterances,['تبخیر چیست']);
 mode='finish-failure';await speak();assert.equal(notices.length,2);assert.equal(utterances.length,1);
 mode='ok';await speak();assert.equal(utterances.length,2);
 mode='create-failure';await speak();assert.equal(errors.length,1);
 const n=session;mode='ok';await speak();assert.equal(session,n);assert.equal(utterances.length,2);m.stop();assert.ok(closed>=3);
});
test('stopping after recoverable recognition failure cannot resurrect capture',async()=>{
 let created=0,notices=0;
 const m=new RecoveringVoiceTurnManager(async()=>{created++;throw Error('failed');},{partial(){},utterance(){assert.fail('unexpected utterance');},bargeIn(){},error(){},recovered(){notices++;}});
 const f={samples:new Float32Array(1600).fill(.08),rate:16000,playing:false,playback:''};
 for(let i=0;i<5;i++)m.push(f);await m.idle();assert.equal(notices,1);m.stop();
 for(let i=0;i<5;i++)m.push(f);await m.idle();assert.equal(created,1);
});

test('integrated automatic voice session: real HTTP routes, ASR recovery, provider fallback, pronunciation and WAV failures, subsequent speech',async()=>{
 const events=[],errors=[],audioErrors=[],recoveries=[],modes=[],questions=[],played=[],synthesized=[],upstreamRequests=[];
 let health=0,remoteAnswers=0,phase='',answer='',pending,phrase='',asrMode='ok',activePlay=0,maxPlay=0;
 const env={NOVA_DEMO_ACCESS_CODE:'combined-fixture-code-1234',OPENROUTER_API_KEY:'synthetic-fixture-key-123456',OPENROUTER_MODEL:MODEL,NOVA_LOCAL_FALLBACK_ENABLED:'true',NOVA_CHAT_SESSION_TURNS:'20',NOVA_VOICE_ENABLED:'true',NOVA_VOICE_PROVIDER:'modal-stage',NOVA_VOICE_ORIGIN:'https://fixture.modal.run',NOVA_VOICE_SHARED_SECRET:'x'.repeat(48),NOVA_MODAL_PROXY_KEY:'fixture-proxy-key',NOVA_MODAL_PROXY_SECRET:'fixture-proxy-secret-1234'};
 function wav(){const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);b.writeInt16LE(4096,44);return b;}
 const provider=async(url,opt)=>{
  upstreamRequests.push(url);
  if(url.includes('openrouter')){
   remoteAnswers++;
   if(remoteAnswers===1)return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'تبخیر تبدیل مایع به بخار از سطح آن است.'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
   return new Response('rate limited',{status:429,headers:{'retry-after':'60'}});
  }
  assert.equal(opt.redirect,'error');assert.equal(opt.headers['Modal-Key'],env.NOVA_MODAL_PROXY_KEY);assert.equal(opt.headers['Modal-Secret'],env.NOVA_MODAL_PROXY_SECRET);assert.equal(opt.headers.authorization,'Bearer '+env.NOVA_VOICE_SHARED_SECRET);
  if(url.endsWith('/healthz')){health++;return new Response(JSON.stringify({ready:true,voice:'chatterbox-persian'}),{headers:{'content-type':'application/json'}});}
  assert.equal(url,env.NOVA_VOICE_ORIGIN+'/synthesize');const t=JSON.parse(opt.body).text;synthesized.push(t);events.push('synthesis');
  if(synthesized.length===2)return new Response(JSON.stringify({error:'pronunciation_unverified'}),{status:503,headers:{'content-type':'application/json'}});
  if(synthesized.length===3)return new Response(Buffer.from('invalid WAV'),{headers:{'content-type':'audio/wav'}});
  return new Response(wav(),{headers:{'content-type':'audio/wav'}});
 };
 const app=createServer({env,upstreamFetch:provider});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 const post=(path,data,cookie='',signal)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json',cookie},body:JSON.stringify(data),signal});
 const denied=await post('/api/synthesize',{text:'سلام'});assert.equal(denied.status,401);assert.equal(upstreamRequests.length,0);
 const cookie=(await post('/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE})).headers.get('set-cookie').split(';')[0];
 const c=new VoiceConversation({
  ready:async signal=>{const r=await fetch(url+'/api/voice/ready',{headers:{cookie},signal});return r.json();},
  answer:async function*(q,signal){
   const r=await post('/api/chat',{question:q,topic:'general',voice:true},cookie,signal);
   if(!r.ok)throw Error('answer unavailable');
   for(const block of (await r.text()).split('\n\n')){let e=block.match(/^event: (.+)$/m)?.[1],d=block.match(/^data: (.+)$/m)?.[1];if(!d)continue;let o=JSON.parse(d);if(e==='delta')yield{text:o.text,approved:true};else if(e==='done')modes.push(o.mode);else if(e==='error')throw Error(o.error);}
  },
  synthesize:async(t,signal)=>{const r=await post('/api/synthesize',{text:t},cookie,signal);if(!r.ok){const d=await r.json();throw Error(d.error);}return r.blob();},
  play:async b=>{activePlay++;maxPlay=Math.max(maxPlay,activePlay);assert.equal(Buffer.from(await b.arrayBuffer()).toString('ascii',0,4),'RIFF');played.push(answer);events.push('play');activePlay--;},
  phase:p=>phase=p,onAnswer:t=>{answer=t;events.push('text');},onSpoken:t=>{if(t)assert.ok(answer.includes(t));},onAudioError:e=>audioErrors.push(e),onError:e=>errors.push(e)
 });
 const frame=a=>({samples:new Float32Array(1600).fill(a),rate:16000,playing:false,playback:''});
 const m=new RecoveringVoiceTurnManager(async()=>{const active=asrMode;return {push:async()=>{if(active==='fail')throw Error('ASR unavailable');return {partial:phrase};},finish:async()=>({text:phrase}),close(){}};},{partial(){},utterance:q=>{questions.push(q);pending=c.submit(q)},bargeIn:()=>c.interrupt(),error:e=>errors.push(e),recovered:e=>recoveries.push(e)});
 const speak=async(q,expect)=>{const prev=questions.length;phrase=q;for(let i=0;i<5;i++)m.push(frame(.08));for(let i=0;i<11;i++)m.push(frame(0));await m.idle();assert.equal(questions.length,prev);for(let i=0;i<4;i++)m.push(frame(.08));for(let i=0;i<26;i++)m.push(frame(0));await m.idle();assert.equal(questions.length,prev+1);assert.equal(await pending,true,q);assert.match(answer,expect);assert.equal(phase,'listening');};
 c.start();
 try{
  assert.equal(upstreamRequests.length,0);
  await speak(q1,/تبدیل.*بخار/);assert.equal(played.length,1);assert.ok(events.indexOf('text')<events.indexOf('synthesis'));
  asrMode='fail';phrase='نباید ارسال شود';for(let i=0;i<5;i++)m.push(frame(.08));for(let i=0;i<26;i++)m.push(frame(0));await m.idle();assert.equal(questions.length,1);assert.equal(recoveries.length,1);assert.equal(synthesized.length,1);
  asrMode='ok';await speak(q2,/لباس/);assert.equal(played.length,1);assert.match(audioErrors.at(-1),/تلفظ/);
  await speak(q3,/سریع‌تر/);assert.equal(played.length,1);assert.match(audioErrors.at(-1),/معتبر/);
  await speak(q4,/کندتر/);assert.equal(played.length,2);
  assert.deepEqual(modes,['online','local','local','local']);assert.equal(remoteAnswers,2);assert.equal(synthesized.length,4);assert.ok(health>=1);assert.equal(maxPlay,1);assert.deepEqual(errors,[]);
  assert.equal(questions.length,4);assert.deepEqual(questions,[q1,q2,q3,q4]);
 }finally{m.stop();c.stop();app.closeAllConnections();await new Promise(r=>app.close(r))}
});

test('Modal cached timeout then 6.5s CPU cold probe recovers, text stays immediate, next turn warm; never duplicate synthesis', {timeout:30000}, async()=>{
 const env={NOVA_DEMO_ACCESS_CODE:'cold-fixture-code-1234',NOVA_LOCAL_FALLBACK_ENABLED:'true',NOVA_CHAT_SESSION_TURNS:'20',NOVA_VOICE_ENABLED:'true',NOVA_VOICE_PROVIDER:'modal-stage',NOVA_VOICE_ORIGIN:'https://fixture.modal.run',NOVA_VOICE_SHARED_SECRET:'x'.repeat(48),NOVA_MODAL_PROXY_KEY:'fixture-proxy-key',NOVA_MODAL_PROXY_SECRET:'fixture-proxy-secret-1234'};
 let probes=0,remoteAudio=0,readyCalls=0,phase='',answer='',plays=0;const errors=[],notices=[],durations=[];
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const json=o=>new Response(JSON.stringify(o),{headers:{'content-type':'application/json'}});
 const wav=()=>{const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);b.writeInt16LE(4096,44);return b;};
 const app=createServer({env,upstreamFetch:async(url,opt)=>{
   if(url===env.NOVA_VOICE_ORIGIN+'/healthz'){
    assert.equal(opt.method,'GET');probes++;
    if(probes===1)return json({ready:false,voice:'chatterbox-persian',code:'voice_timeout'});
    await new Promise((resolve,reject)=>{const cancel=()=>{clearTimeout(timer);reject(Error('aborted'))};const timer=setTimeout(()=>{opt.signal.removeEventListener('abort',cancel);resolve()},6500);opt.signal.addEventListener('abort',cancel,{once:true})});
    return json({ready:true,voice:'chatterbox-persian'});
   }
   assert.equal(url,env.NOVA_VOICE_ORIGIN+'/synthesize');remoteAudio++;return new Response(wav(),{headers:{'content-type':'audio/wav'}});
 }});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 const post=(path,data,cookie='',signal)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json',cookie},body:JSON.stringify(data),signal});
 let c;
 try{
  const cookie=(await post('/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE})).headers.get('set-cookie').split(';')[0];
  const status=await(await fetch(url+'/api/status',{headers:{cookie}})).json();assert.equal(status.voiceReadinessDeadlineMs,13000);
  const seed=await(await fetch(url+'/api/voice/ready',{headers:{cookie}})).json();assert.equal(seed.code,'voice_timeout');assert.equal(probes,1);
  c=new VoiceConversation({readinessDeadlineMs:status.voiceReadinessDeadlineMs,
   ready:async signal=>{readyCalls++;const began=performance.now();const body=await(await fetch(url+'/api/voice/ready',{headers:{cookie},signal})).json();durations.push(performance.now()-began);return body;},
   answer:async function*(q,signal){const r=await post('/api/chat',{question:q,topic:'general',voice:true},cookie,signal);assert.equal(r.status,200);for(const block of (await r.text()).split('\n\n')){const e=block.match(/^event: (.+)$/m)?.[1],d=block.match(/^data: (.+)$/m)?.[1];if(e==='delta'&&d)yield{text:JSON.parse(d).text,approved:true};}},
   synthesize:async(t,signal)=>{const r=await post('/api/synthesize',{text:t},cookie,signal);assert.equal(r.status,200);return r.blob();},play:async b=>{assert.equal(Buffer.from(await b.arrayBuffer()).toString('ascii',0,4),'RIFF');plays++;},
   phase:p=>phase=p,onAnswer:t=>answer=t,onError:e=>errors.push(e),onAudioError:e=>notices.push(e)});
  c.start();const pending=c.submit('تبخیر چیست؟');
  // Local text should appear before the 3.2s retry backoff or slow probe completes.
  for(let i=0;i<100&&!answer;i++)await wait(10);assert.match(answer,/بخار/);assert.equal(remoteAudio,0);assert.equal(probes,1);
  assert.equal(await pending,true);assert.equal(probes,2);assert.equal(readyCalls,2);assert.equal(remoteAudio,1);assert.equal(plays,1);assert.equal(phase,'listening');assert.ok(durations[1]>=6400&&durations[1]<13000);
  answer='';assert.equal(await c.submit('پس چرا لباس خیس خشک می‌شود؟'),true);assert.match(answer,/لباس/);assert.equal(probes,2);assert.equal(readyCalls,3);assert.equal(remoteAudio,2);assert.equal(plays,2);assert.equal(phase,'listening');assert.ok(durations[2]<1000);assert.deepEqual(errors,[]);assert.deepEqual(notices,[]);
  console.log('CPU cold simulated readiness durations ms:',durations.map(Math.round));
 }finally{c?.stop();app.closeAllConnections();await new Promise(r=>app.close(r))}
});
