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
