import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findSpokenSpan} from './src/spoken-span.ts';
import {VoiceConversation} from './src/voice-conversation.ts';
test('highlight is literal, including whitespace normalization and repeated phrases',()=>{
 const text='آب بخار می‌شود.\n\nآب   بخار می‌شود.';
 const a=findSpokenSpan(text,'آب بخار می‌شود.');assert.equal(text.slice(a.start,a.end),'آب بخار می‌شود.');
 const b=findSpokenSpan(text,'آب بخار می‌شود.',a.end);assert.equal(text.slice(b.start,b.end),'آب   بخار می‌شود.');assert.ok(b.start>a.start);
 assert.equal(findSpokenSpan(text,'آب میعان می‌شود.'),null);
 assert.equal(findSpokenSpan(text,'بخار می‌شود.',text.length),null);
});
test('does not highlight text in a code fence or a word fragment',()=>{
 const text='\x60\x60\x60py\n# آب بخار می‌شود.\n\x60\x60\x60\nآب بخار می‌شود.';
 assert.equal(findSpokenSpan(text,'آب بخار می‌شود.').start,text.lastIndexOf('آب'));
 assert.equal(findSpokenSpan('کتاب خوب است.','تاب خوب است.'),null);
 assert.equal(findSpokenSpan('تبخیر چیست؟',''),null);
});
test('ten successive speech turns auto-return to listening despite rejected audio',async()=>{
 const notices=[],errors=[],phases=[],played=[],highlights=[];let answer='',n=0,cursor=0;
 const c=new VoiceConversation({answer:async function*(q){yield{text:'پاسخ به '+q+' کامل است.',approved:true};},synthesize:async t=>{n++;if(n%3===2)throw Error('pronunciation_unverified');return new Blob([t]);},play:async (b,s)=>{played.push(await b.text());},phase:p=>phases.push(p),onAnswer:t=>answer=t,onSpoken:t=>{if(t){let span=findSpokenSpan(answer,t,cursor);assert.ok(span);cursor=span.end;highlights.push(t);}else highlights.push('');},onAudioError:e=>notices.push(e),onError:e=>errors.push(e)});
 c.start();
 for(let i=1;i<=10;i++){answer='';cursor=0;assert.equal(await c.submit('پرسش شماره '+i),true);assert.match(answer,new RegExp(''+i));assert.equal(phases.at(-1),'listening');assert.equal(highlights.at(-1),'');}
 assert.equal(n,10);assert.equal(notices.length,3);assert.equal(played.length,7);assert.equal(errors.length,0);assert.equal(highlights.filter(Boolean).length,7);c.stop();
});
test('interruption clears the old spoken highlight and the next answer highlights only its own span',async()=>{
 let began;const ready=new Promise(r=>began=r);let audioCount=0,answer='',cursor=0;
 const spoken=[],phases=[];
 const c=new VoiceConversation({answer:async function*(q){yield{text:'نتیجهٔ '+q+' کامل است.',approved:true};},synthesize:async t=>new Blob([t]),play:async(b,signal)=>{audioCount++;if(audioCount===1){began();await new Promise(r=>signal.addEventListener('abort',r,{once:true}));}},phase:p=>phases.push(p),onAnswer:t=>answer=t,onSpoken:t=>{if(t){const span=findSpokenSpan(answer,t,cursor);assert.ok(span);cursor=span.end;}spoken.push(t);},onAudioError:()=>assert.fail('unexpected audio failure'),onError:()=>assert.fail('unexpected error')});
 c.start();const first=c.submit('پرسش نخست');await ready;c.interrupt();assert.equal(spoken.at(-1),'');answer='';cursor=0;
 assert.equal(await first,false);assert.equal(await c.submit('پرسش دوم'),true);assert.equal(spoken.at(-1),'');assert.equal(spoken.filter(Boolean).at(-1),'نتیجهٔ پرسش دوم کامل است.');assert.equal(phases.at(-1),'listening');c.stop();
});

test('speech begins only after decoder and source start, never on a failed or canceled decode', async()=>{
 const {playInContext}=await import('./src/voice-playback.ts');const events=[];let resolveDecode,rejectDecode,source;
 const make=()=>{resolveDecode=undefined;rejectDecode=undefined;source=undefined;return {state:'running',destination:{},decodeAudioData:()=>new Promise((resolve,reject)=>{resolveDecode=resolve;rejectDecode=reject}),createBufferSource(){source={connect(){},disconnect(){},start(){events.push('actual-start')},stop(){},onended:null};return source;},createAnalyser(){return {fftSize:256,connect(){},disconnect(){},getFloatTimeDomainData(){}}}}};
 let ctx=make();const wait=ms=>new Promise(r=>setTimeout(r,ms));const until=async predicate=>{for(let i=0;i<200&&!predicate();i++)await wait(5);assert.ok(predicate(),'playback test event timed out')};
 const oldRAF=globalThis.requestAnimationFrame,oldCAF=globalThis.cancelAnimationFrame;
 globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 const c=new VoiceConversation({playbackSignalsStart:true,answer:async function*(){yield {text:'آب به بخار تبدیل می‌شود.',approved:true}},synthesize:async()=>new Blob(['fake']),play:(b,s,onStarted)=>playInContext(ctx,b,s,undefined,onStarted),phase:p=>events.push(p),onAnswer:()=>events.push('text'),onSpoken:t=>events.push(t?'highlight':'clear'),onError:e=>events.push('error'),onAudioError:e=>events.push('audio-error')});
 try{
  c.start();let t=c.submit('تبخیر چیست؟');await until(()=>resolveDecode);
  assert(!events.includes('speaking'));assert(!events.includes('highlight'));resolveDecode({duration:1});await until(()=>events.includes('speaking'));
  assert(events.indexOf('actual-start')>=0&&events.indexOf('actual-start')<events.indexOf('speaking'));assert(events.indexOf('actual-start')<events.indexOf('highlight'));source.onended();await t;assert.equal(events.at(-1),'listening');
  events.length=0;ctx=make();t=c.submit('پس چرا؟');await until(()=>rejectDecode);rejectDecode(Error('corrupt'));await t;assert(!events.includes('speaking'));assert(!events.includes('highlight'));assert(events.includes('audio-error'));assert.equal(events.at(-1),'listening');
  events.length=0;ctx=make();t=c.submit('چرا لباس خشک می‌شود؟');await until(()=>resolveDecode);c.interrupt();resolveDecode({duration:1});await t;await wait(10);assert(!events.includes('actual-start'));assert(!events.includes('highlight'));assert.equal(events.at(-1),'listening');
 }finally{c.stop();globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCAF;}
});

import {VoiceInputGate} from './src/voice-input-gate.ts';
import {VoiceTurnManager} from './src/voice-turn-manager.ts';
const quietWait=ms=>new Promise(r=>setTimeout(r,ms));
const quietUntil=async predicate=>{for(let i=0;i<200&&!predicate();i++)await quietWait(5);assert.ok(predicate());};
const quietFrame=(a,playing=false,playback='')=>({samples:new Float32Array(1600).fill(a),rate:16000,playing,playback});
test('second sustained utterance while old answer pending blocks obsolete synthesis; final speech replaces old turn',async()=>{
 const gate=new VoiceInputGate(),synths=[],texts=[],plays=[];let releaseAnswer,phrase='سؤال دوم',next,phase='';
 const c=new VoiceConversation({waitForQuiet:s=>gate.wait(s),answer:async function*(q){if(q==='سؤال اول')await new Promise(r=>releaseAnswer=r);yield{text:'پاسخ '+q+' کامل است.',approved:true};},synthesize:async t=>{synths.push(t);return new Blob([t]);},play:async b=>{plays.push(await b.text())},phase:p=>phase=p,onAnswer:t=>texts.push(t),onError:e=>assert.fail(e)});
 const m=new VoiceTurnManager(async()=>({push:async()=>({partial:phrase}),finish:async()=>({text:phrase}),close(){}}),{activity:v=>gate.update(v),partial(){},bargeIn:()=>c.interrupt(),utterance:q=>{next=c.submit(q)},error:e=>assert.fail(e)});
 try{c.start();const old=c.submit('سؤال اول');await quietUntil(()=>releaseAnswer);
  for(let i=0;i<5;i++)m.push(quietFrame(.08));await m.idle();releaseAnswer();await quietUntil(()=>texts.length===1);await quietWait(10);
  assert.deepEqual(synths,[]);assert.deepEqual(plays,[]);
  for(let i=0;i<17;i++)m.push(quietFrame(0));await m.idle();assert.ok(next);assert.equal(await old,false);assert.equal(await next,true);
  assert.equal(synths.length,1);assert.match(synths[0],/سؤال دوم/);assert.deepEqual(plays,synths);assert.equal(phase,'listening');
 }finally{m.stop();c.stop();}
});
test('speech during WAV decode prevents previous source start, late audio is canceled by finalized next utterance',async()=>{
 const {playInContext}=await import('./src/voice-playback.ts');const gate=new VoiceInputGate(),started=[],spoken=[];let decoders=[],source,phase='',next,phrase='سؤال دوم';
 const oldRAF=globalThis.requestAnimationFrame,oldCAF=globalThis.cancelAnimationFrame;globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 const ctx={state:'running',destination:{},decodeAudioData:()=>new Promise(resolve=>decoders.push(resolve)),createBufferSource(){source={connect(){},disconnect(){},start(){started.push(phase)},stop(){},onended:null};return source;},createAnalyser(){return {fftSize:256,connect(){},disconnect(){},getFloatTimeDomainData(){}}}};
 const c=new VoiceConversation({waitForQuiet:s=>gate.wait(s),playbackSignalsStart:true,answer:async function*(q){yield{text:'پاسخ '+q+' کامل است.',approved:true};},synthesize:async t=>new Blob([t]),play:(b,s,onStarted)=>playInContext(ctx,b,s,undefined,onStarted,sig=>gate.wait(sig)),phase:p=>phase=p,onAnswer(){},onSpoken:t=>{if(t)spoken.push(t)},onError:e=>assert.fail(e)});
 const m=new VoiceTurnManager(async()=>({push:async()=>({partial:phrase}),finish:async()=>({text:phrase}),close(){}}),{activity:v=>gate.update(v),partial(){},bargeIn:()=>c.interrupt(),utterance:q=>{next=c.submit(q)},error:e=>assert.fail(e)});
 try{c.start();const old=c.submit('سؤال اول');await quietUntil(()=>decoders.length===1);for(let i=0;i<5;i++)m.push(quietFrame(.08));await m.idle();decoders[0]({duration:1});await quietWait(10);assert.equal(started.length,0);assert.equal(spoken.length,0);
  for(let i=0;i<17;i++)m.push(quietFrame(0));await m.idle();assert.equal(await old,false);await quietUntil(()=>decoders.length===2);decoders[1]({duration:1});await quietUntil(()=>started.length===1);source.onended();assert.equal(await next,true);assert.equal(spoken.length,1);assert.match(spoken[0],/سؤال دوم/);assert.equal(phase,'listening');
 }finally{m.stop();c.stop();globalThis.requestAnimationFrame=oldRAF;globalThis.cancelAnimationFrame=oldCAF;}
});
test('speech gate never interrupts playback directly, releases on silence or short invalid recognition',async()=>{
 const gate=new VoiceInputGate();let utterances=0,barges=0,opened=false;const m=new VoiceTurnManager(async()=>({push:async()=>({partial:'آ'}),finish:async()=>({text:'آ'}),close(){}}),{activity:v=>gate.update(v),partial(){},bargeIn(){barges++},utterance(){utterances++},error:e=>assert.fail(e)});
 try{for(let i=0;i<6;i++)m.push(quietFrame(.08,true,'پاسخ جاری'));await m.idle();const p=gate.wait(new AbortController().signal).then(()=>opened=true);await quietWait(5);assert.equal(opened,false);
  for(let i=0;i<20;i++)m.push(quietFrame(0,true,'پاسخ جاری'));await m.idle();await p;assert.equal(utterances,0);assert.equal(barges,0);assert.equal(opened,true);
 }finally{m.stop();}
});
test('quiet wait cancellation and repeated activity cannot release a stale or still-speaking turn',async()=>{
 const gate=new VoiceInputGate();const ctrl=new AbortController();gate.update(true);const p=gate.wait(ctrl.signal);ctrl.abort();await assert.rejects(p,{name:'AbortError'});
 let resolved=false;const q=gate.wait(new AbortController().signal).then(()=>resolved=true);gate.update(false);gate.update(true);await quietWait(1);assert.equal(resolved,false);gate.update(false);await q;assert.equal(resolved,true);
});

test('unresolved speech candidate cannot hang indefinitely or synthesize after speech deadline',async()=>{
 const gate=new VoiceInputGate();gate.update(true);let n=0,phase='',answer='';const notices=[];
 const c=new VoiceConversation({waitForQuiet:s=>gate.wait(s),speechDeadlineMs:15,answer:async function*(q){yield{text:'پاسخ '+q+' کامل است.',approved:true};},synthesize:async t=>{n++;return new Blob([t]);},play:async()=>{},phase:p=>phase=p,onAnswer:t=>answer=t,onError:e=>assert.fail(e),onAudioError:e=>notices.push(e)});
 try{c.start();assert.equal(await c.submit('سؤال اول'),true);assert.match(answer,/اول/);assert.equal(n,0);assert.equal(phase,'listening');assert.equal(notices.length,1);gate.update(false);await quietWait(10);assert.equal(n,0);assert.equal(await c.submit('سؤال دوم'),true);assert.equal(n,1);assert.equal(phase,'listening');}finally{c.stop();}
});

import {planVoiceSegments} from './src/voice-turn.ts';
const flowPause=ms=>new Promise(r=>setTimeout(r,ms));
const flowUntil=async f=>{for(let i=0;i<200&&!f();i++)await flowPause(5);assert.ok(f());};
test('unreadable middle sentence stops spoken prefix without reading a misleading later sentence',async()=>{
 const first='آب از سطح مایع تبخیر می‌شود.',third='این نکته در زندگی روزمره مهم است.';
 const long='این یک توضیح بسیار طولانی '+('با عبارت‌های پیوسته و دشوار '.repeat(7)).trim()+' است.';
 const plan=planVoiceSegments(first+' '+long+' '+third);
 assert.deepEqual(plan.segments,[first]);assert.equal(plan.omitted,true);
 const giant='ا'.repeat(145)+'.';assert.deepEqual(planVoiceSegments(first+' '+giant+' '+third).segments,[first]);
 const played=[],notices=[];let answer='';
 const c=new VoiceConversation({answer:async function*(){yield{text:first+' ',approved:true};yield{text:long+' ',approved:true};yield{text:third,approved:true};},synthesize:async t=>new Blob([t]),play:async b=>played.push(await b.text()),phase(){},onAnswer:t=>answer=t,onError:e=>assert.fail(e),onAudioError:e=>notices.push(e)});
 c.start();assert.equal(await c.submit('توضیح کامل بده'),true);assert.deepEqual(played,[first]);assert.equal(answer,first+' '+long+' '+third);assert.equal(notices.length,1);assert.match(notices[0],/متن کامل/);c.stop();
});
test('twelve continuous detailed turns preserve exact approved sentence order, one synth lease and one playback; rejected segment recovers next turn',async()=>{
 let phase='',answer='',synthActive=0,playActive=0,maxSynth=0,maxPlay=0,n=0;const notices=[],errors=[],metrics=[];const played=[],currentSpoken=[];
 const c=new VoiceConversation({answer:async function*(q){const id=q.match(/\d+/)[0];for(let j=1;j<=4;j++){yield{text:'در پاسخ '+id+' نکته آموزشی '+j+' به صورت کامل توضیح داده می‌شود. ',approved:true};await flowPause(1);}},synthesize:async(t)=>{synthActive++;maxSynth=Math.max(maxSynth,synthActive);n++;try{await flowPause(4);if(t.includes('پاسخ 6 نکته آموزشی 2'))throw Error('pronunciation_unverified');return new Blob([t]);}finally{synthActive--;}},
 play:async b=>{playActive++;maxPlay=Math.max(maxPlay,playActive);try{const t=await b.text();assert.equal(currentSpoken.at(-1),t);played.push(t);await flowPause(8);}finally{playActive--;}},
 phase:p=>phase=p,onAnswer:t=>answer=t,onSpoken:t=>{if(t){assert.ok(answer.includes(t));currentSpoken.push(t);}},onError:e=>errors.push(e),onAudioError:e=>notices.push(e)});
 c.start();try{for(let i=1;i<=12;i++){const before=played.length,started=performance.now();answer='';assert.equal(await c.submit('توضیح کامل سؤال '+i),true);assert.equal(phase,'listening');assert.match(answer,/نکته آموزشی 4/);const count=played.length-before;assert.equal(count,i===6?1:4);
   metrics.push({turn:i,elapsedMs:Math.round(performance.now()-started),played:count});
  }
  assert.equal(played.length,45);assert.equal(n,46);assert.equal(new Set(played).size,45);assert.equal(maxSynth,1);assert.equal(maxPlay,1);assert.deepEqual(errors,[]);assert.equal(notices.length,1);console.log('accelerated 12-turn controlled timing',JSON.stringify(metrics));
 }finally{c.stop();}
});
test('inter-segment silence deadline cancels pending audio and keeps complete streamed text, next turn recovers',async()=>{
 let phase='',answer='',releaseSecond,n=0,cancelledSecond=false;const played=[],errors=[],notices=[];
 const c=new VoiceConversation({interSegmentWaitDeadlineMs:20,totalAudioWaitDeadlineMs:200,speechDeadlineMs:150,answer:async function*(q){yield{text:'نکته اول '+q+' کامل است. نکته دوم '+q+' کامل است. نکته سوم '+q+' کامل است.',approved:true};},synthesize:async(t,s)=>{n++;if(t.includes('دوم سؤال اول')){s.addEventListener('abort',()=>{cancelledSecond=true;releaseSecond?.();},{once:true});await new Promise(r=>releaseSecond=r);}return new Blob([t]);},play:async b=>{played.push(await b.text());},phase:p=>phase=p,onAnswer:t=>answer=t,onError:e=>errors.push(e),onAudioError:e=>notices.push(e)});
 c.start();try{const began=performance.now();assert.equal(await c.submit('سؤال اول'),true);assert.ok(performance.now()-began<130,'silence deadline must beat per-synthesis timeout');assert.equal(phase,'listening');assert.match(answer,/سوم سؤال اول/);assert.equal(cancelledSecond,true);assert.equal(played.length,1);assert.equal(n,2);assert.equal(notices.length,1);assert.deepEqual(errors,[]);
  assert.equal(await c.submit('سؤال دوم'),true);assert.equal(played.length,4);assert.equal(n,5);assert.equal(phase,'listening');
 }finally{c.stop();}
});
test('audio wait budget is not elapsed playback time and cannot truncate legitimate speaking',async()=>{
 let count=0,phase='';const notices=[],errors=[];const c=new VoiceConversation({totalAudioWaitDeadlineMs:20,answer:async function*(){yield{text:'جمله اول کامل است. جمله دوم کامل است.',approved:true};},synthesize:async t=>new Blob([t]),play:async()=>{count++;await flowPause(40);},phase:p=>phase=p,onAnswer(){},onError:e=>errors.push(e),onAudioError:e=>notices.push(e)});
 c.start();const start=performance.now();assert.equal(await c.submit('توضیح بده'),true);assert.ok(performance.now()-start>=80);assert.equal(count,2);assert.equal(phase,'listening');assert.deepEqual(notices,[]);assert.deepEqual(errors,[]);c.stop();
});
test('interrupt during long answer playback cancels queued stale audio and keeps next long turn ordered',async()=>{
 const spoken=[],played=[];let began,phase='',active=0,peak=0;const ready=new Promise(r=>began=r);let calls=0;
 const c=new VoiceConversation({answer:async function*(q){yield{text:'یک '+q+' کامل است. دو '+q+' کامل است. سه '+q+' کامل است.',approved:true};},synthesize:async t=>new Blob([t]),play:async(b,s)=>{active++;peak=Math.max(peak,active);const t=await b.text();played.push(t);if(++calls===1){began();await new Promise(r=>s.addEventListener('abort',r,{once:true}));}active--;},phase:p=>phase=p,onAnswer(){},onSpoken:t=>{if(t)spoken.push(t)},onError:e=>assert.fail(e)});
 c.start();try{const old=c.submit('سؤال اول');await ready;c.interrupt();assert.equal(await old,false);assert.equal(await c.submit('سؤال دوم'),true);assert.equal(phase,'listening');assert.equal(peak,1);assert.equal(played.length,4);assert.match(played[0],/سؤال اول/);assert.ok(played.slice(1).every(t=>t.includes('سؤال دوم')));assert.deepEqual(spoken,played);
 }finally{c.stop();}
});

test('playback failure immediately cancels prefetched synthesis while the text stream continues', async()=>{
 let releaseText,releaseFailedPlay,secondStarted=false,secondAborted=false,finished=false,phase='',answer='';
 const notices=[],errors=[],played=[],synths=[];
 const textGate=new Promise(r=>releaseText=r),playGate=new Promise(r=>releaseFailedPlay=r);
 const c=new VoiceConversation({
 answer:async function*(q){if(q==='سؤال اول'){yield{text:'جمله اول کامل است. جمله دوم کامل است. ',approved:true};await textGate;yield{text:'جمله سوم کامل است.',approved:true};}else yield{text:'پاسخ جدید کامل است.',approved:true};},
 synthesize:async(t,s)=>{synths.push(t);if(t.startsWith('جمله دوم')){secondStarted=true;await new Promise(r=>{if(s.aborted){secondAborted=true;r();}else s.addEventListener('abort',()=>{secondAborted=true;r();},{once:true});});}return new Blob([t]);},
 play:async b=>{const t=await b.text();played.push(t);if(t.startsWith('جمله اول')){await playGate;throw Error('decode failed');}},
 phase:p=>phase=p,onAnswer:t=>answer=t,onError:e=>errors.push(e),onAudioError:e=>notices.push(e)
 });
 c.start();const pending=c.submit('سؤال اول').then(r=>{finished=true;return r;});
 try{
  await flowUntil(()=>secondStarted&&played.length===1);releaseFailedPlay();
  await flowUntil(()=>notices.length===1);await flowPause(20);
  assert.equal(secondAborted,true,'failed playback must cancel prefetched synthesis immediately, not after text completion');
  assert.equal(finished,false);assert.equal(phase,'thinking');
  releaseText();assert.equal(await pending,true);assert.match(answer,/جمله سوم/);assert.equal(phase,'listening');
  assert.equal(await c.submit('سؤال دوم'),true);assert.deepEqual(played,['جمله اول کامل است.','پاسخ جدید کامل است.']);assert.equal(synths.length,3);assert.deepEqual(errors,[]);assert.equal(notices.length,1);
 }finally{releaseText();releaseFailedPlay();c.stop();await pending;}
});
