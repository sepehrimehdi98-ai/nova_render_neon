import {test} from 'node:test';import assert from 'node:assert/strict';
import {TurnDetector,usableTranscript,resemblesPlayback,voiceSegments} from './src/voice-turn.ts';
import {VoiceConversation} from './src/voice-conversation.ts';

const frame=(a)=>new Float32Array(800).fill(a),rate=8000;
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
test('no speech from background noise or short click',()=>{let d=new TurnDetector();for(let i=0;i<20;i++)assert.equal(d.update(frame(.002),rate),'none');assert.equal(d.update(frame(.2),rate),'none');assert.equal(d.update(frame(0),rate),'none');});
test('end turns only after sustained speech then 1400ms silence',()=>{let d=new TurnDetector();assert.equal(d.update(frame(.05),rate),'none');assert.equal(d.update(frame(.05),rate),'speech-start');for(let i=0;i<13;i++)assert.equal(d.update(frame(0),rate),'none');assert.equal(d.update(frame(0),rate),'speech-end');});
test('short intra-sentence pause does not submit',()=>{let d=new TurnDetector();for(let i=0;i<3;i++)d.update(frame(.05),rate);for(let i=0;i<5;i++)assert.equal(d.update(frame(0),rate),'none');d.update(frame(.05),rate);for(let i=0;i<13;i++)assert.equal(d.update(frame(0),rate),'none');assert.equal(d.update(frame(0),rate),'speech-end');});
test('playback echo gate requires stronger sustained voice',()=>{let d=new TurnDetector();for(let i=0;i<12;i++)assert.equal(d.update(frame(.02),rate,true),'none');for(let i=0;i<4;i++)assert.equal(d.update(frame(.1),rate,true),'none');assert.equal(d.update(frame(.1),rate,true),'speech-start');assert.equal(resemblesPlayback('تبخیر یعنی تبدیل آب','تبخیر یعنی تبدیل آب به بخار'),true);assert.equal(resemblesPlayback('پس میعان چیست','تبخیر یعنی تبدیل آب به بخار'),false);});
test('segmentation preserves Persian decimal and removes URLs',()=>{let t=voiceSegments('دمای ۳.۵ درجه است. https://example.com سپس آب گرم می‌شود.');assert.equal(t.length,2);assert.match(t[0],/۳\.۵/);assert.ok(!t.join(' ').includes('https'));assert.equal(usableTranscript('   '),false);});
function deps(answer,extra={}){let log=[];return {log,d:{answer,synthesize:async(t)=>{log.push('synth:'+t);return new Blob([t]);},play:async(b)=>{log.push('play:'+await b.text());},phase:p=>log.push(p),onAnswer:t=>log.push('text:'+t),onError:t=>log.push('error:'+t),...extra}};}
test('automatic submit requires explicit start',async()=>{let {d,log}=deps(async function*(){yield {text:'سلام.',approved:true}});let c=new VoiceConversation(d);assert.equal(await c.submit('سلام'),false);assert.equal(log.length,0);c.start();assert.equal(await c.submit('سلام'),true);assert.ok(log.includes('play:سلام.'));});
test('speaks first approved sentence before answer finishes, while preserving order',async()=>{let go;const gate=new Promise(r=>go=r);let {d,log}=deps(async function*(){yield {text:'تبخیر یعنی تبدیل آب به بخار. ',approved:true};await gate;yield {text:'میعان برعکس آن است.',approved:true}});let c=new VoiceConversation(d);c.start();let p=c.submit('تبخیر چیست');await wait(15);assert.ok(log.some(x=>x.startsWith('play:تبخیر')));go();await p;assert.deepEqual(log.filter(x=>x.startsWith('play:')),['play:تبخیر یعنی تبدیل آب به بخار.','play:میعان برعکس آن است.']);});
test('prefetch next chunk during current playback, one active GPU request',async()=>{let finish;let played=0,active=0,peak=0;const marks=[];let {d}=deps(async function*(){yield {text:'اول. دوم. سوم.',approved:true}},{synthesize:async t=>{active++;peak=Math.max(peak,active);marks.push('synth:'+t);await wait(2);active--;return new Blob([t]);},play:async b=>{played++;marks.push('play:'+await b.text());if(played===1)await new Promise(r=>finish=r);}});let c=new VoiceConversation(d);c.start();let p=c.submit('سوال من');await wait(30);assert.ok(marks.includes('synth:دوم.'));assert.ok(!marks.includes('synth:سوم.'));finish();await p;assert.equal(peak,1);assert.equal(played,3);});
test('withheld/raw text cannot reach voice',async()=>{let {d,log}=deps(async function*(){yield {text:'متن نادرست.',approved:false}});let c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سوال من'),false);assert.ok(!log.some(x=>x.startsWith('synth:')));});
test('barge-in cancels queued playback and stale text',async()=>{let release;const gate=new Promise(r=>release=r);let {d,log}=deps(async function*(){yield {text:'پاسخ اول. ',approved:true};await gate;yield {text:'قدیمی.',approved:true}});let c=new VoiceConversation(d);c.start();let p=c.submit('سوال من');await wait(5);c.interrupt();release();assert.equal(await p,false);assert.ok(!log.some(x=>x.includes('قدیمی')));});
test('TTS failure preserves verified text and no automatic retry',async()=>{let n=0;let {d,log}=deps(async function*(){yield {text:'پاسخ اول. پاسخ دوم.',approved:true}},{synthesize:async()=>{n++;throw Error('offline')}});let c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سوال من'),true);assert.equal(n,1);assert.ok(log.includes('text:پاسخ اول. پاسخ دوم.'));});
test('current spoken caption exactly matches audio queue and clears on stop',async()=>{let captions=[];let {d}=deps(async function*(){yield {text:'اول. دوم.',approved:true}},{onSpoken:t=>captions.push(t)});let c=new VoiceConversation(d);c.start();await c.submit('سوال من');c.stop();assert.deepEqual(captions.filter(Boolean),['اول.','دوم.']);assert.equal(captions.at(-1),'');});
test('English-only answer remains visible without misrepresenting Persian speech support',async()=>{let {d,log}=deps(async function*(){yield {text:'Diffusion moves particles down a concentration gradient.',approved:true}});let c=new VoiceConversation(d);c.start();assert.equal(await c.submit('انتشار چیست'),true);assert.ok(log.some(x=>x.startsWith('text:Diffusion')));assert.ok(log.some(x=>x.startsWith('error:')));assert.ok(!log.some(x=>x.startsWith('synth:')));});

test('short Persian no/yes turns are accepted without accepting random single character noise',()=>{assert.equal(usableTranscript('نه.'),true);assert.equal(usableTranscript('بله'),true);assert.equal(usableTranscript('آ'),false);assert.equal(usableTranscript('م '),false);const d=new TurnDetector();assert.equal(d.update(frame(.05),rate),'none');assert.equal(d.update(frame(.05),rate),'speech-start');for(let i=0;i<9;i++)assert.equal(d.update(frame(0),rate,false,{short:true}),'none');assert.equal(d.update(frame(0),rate,false,{short:true}),'speech-end');});
test('hands-free text mode maintains successive turns without speech service',async()=>{let calls=[];let {d,log}=deps(async function*(q){calls.push(q);yield {text:'پاسخ به '+q+'.',approved:true}});let c=new VoiceConversation(d,false);c.start();assert.equal(await c.submit('اسمز چیست'),true);assert.equal(await c.submit('خب'),true);assert.deepEqual(calls,['اسمز چیست','خب']);assert.equal(log.filter(x=>x.startsWith('synth:')).length,0);assert.equal(log.filter(x=>x.startsWith('error:')).length,0);assert.equal(log.at(-1),'listening');});
test('failed online response returns to listening without auto-retry or extra Start',async()=>{let calls=0;let {d,log}=deps(async function*(){calls++;if(calls===1)throw Error('offline');yield {text:'پاسخ دوم.',approved:true}});let c=new VoiceConversation(d,false);c.start();assert.equal(await c.submit('سوال اول'),false);assert.equal(calls,1);assert.equal(log.at(-1),'listening');assert.equal(await c.submit('سوال دوم'),true);assert.equal(calls,2);assert.equal(log.at(-1),'listening');});
test('supports short colloquial followups and rejects oversize/blank transcripts',()=>{for(const t of ['نه','چی؟','خب','آره','بله'])assert.equal(usableTranscript(t),true,t);for(const t of ['آ',' ', 'م','ا'.repeat(1201)])assert.equal(usableTranscript(t),false,t.length);});
test('eight hundred millisecond pause is not end of turn and extended silence submits once',()=>{const d=new TurnDetector();d.update(frame(.05),rate);assert.equal(d.update(frame(.05),rate),'speech-start');for(let i=0;i<8;i++)assert.equal(d.update(frame(0),rate),'none');d.update(frame(.05),rate);let endings=0;for(let i=0;i<40;i++)if(d.update(frame(0),rate)==='speech-end')endings++;assert.equal(endings,1);});
test('incomplete online stream cancels any in-flight synthesized speech before listening again',async()=>{let canceled=false,started=false;let {d,log}=deps(async function*(){yield {text:'پاسخ اول. ',approved:true};await wait(15);throw Error('stream failed');},{synthesize:async(t,signal)=>{started=true;return await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{canceled=true;reject(new DOMException('Canceled','AbortError'));},{once:true}));}});let c=new VoiceConversation(d);c.start();assert.equal(await c.submit('پرسش اول'),false);assert.equal(started,true);assert.equal(canceled,true);assert.equal(log.at(-1),'listening');});
test('unfinished spoken clause gets a longer pause without double submission',async()=>{const {unfinishedTranscript}=await import('./src/voice-turn.ts');assert.equal(unfinishedTranscript('اگر سرعت جسم مثبت باشد و'),true);assert.equal(unfinishedTranscript('اسمز چیست؟'),false);const d=new TurnDetector();d.update(frame(.05),rate);assert.equal(d.update(frame(.05),rate),'speech-start');for(let i=0;i<14;i++)assert.equal(d.update(frame(0),rate,false,true),'none');d.update(frame(.05),rate,false,true);for(let i=0;i<13;i++)assert.equal(d.update(frame(0),rate),'none');assert.equal(d.update(frame(0),rate),'speech-end');for(let i=0;i<12;i++)assert.equal(d.update(frame(0),rate),'none');});
test('near-contiguous playback echo is dropped, but questions and contrasting utterances are not',()=>{assert.equal(resemblesPlayback('تبخیر یعنی تبدیل آب در بخار','تبخیر یعنی تبدیل آب به بخار است'),true);assert.equal(resemblesPlayback('چرا تبخیر یعنی تبدیل آب به بخار؟','تبخیر یعنی تبدیل آب به بخار است'),false);assert.equal(resemblesPlayback('ولی میعان عکس تبخیر است','تبخیر یعنی تبدیل آب به بخار است'),false);});
test('streamed programming fences and incomplete code never enter Persian speech',async()=>{const {completedSpeechPrefix,voiceSegments}=await import('./src/voice-turn.ts');assert.equal(completedSpeechPrefix('متن. ```py\n# جمله.\n'),4);const code='متن. ```py\n# جمله.\n``` سپس ادامه. ';assert.equal(completedSpeechPrefix(code),code.length-1);assert.deepEqual(voiceSegments(code),['متن.','سپس ادامه.']);assert.deepEqual(voiceSegments('متن. ```py\n# جمله.'),['متن.']);});

test('long approved Persian utterance splits at a meaningful clause and retains every word',()=>{
 const full='اگر جسم از سطح زمین با سرعت اولیه بیست متر بر ثانیه به سمت بالا پرتاب شود، در بالاترین نقطه سرعت صفر است و شتاب گرانشی همچنان رو به پایین است.';
 const chunks=voiceSegments(full);assert.equal(chunks.length,2);assert.equal(chunks.join(' '),full);assert.match(chunks[0],/متر بر ثانیه.*شود،$/);assert.match(chunks[1],/^در بالاترین/);
 assert.equal(voiceSegments('تبخیر یعنی تبدیل آب به بخار.').length,1);
});

test('audio failure is a nonfatal notice, not an incomplete-answer error; next turn works',async()=>{
 let n=0;const audioNotices=[],answerErrors=[];const {d,log}=deps(async function*(q){yield{text:'تبخیر، تبدیل آب به بخار است.',approved:true}},{synthesize:async t=>{n++;if(n===1)throw Error('تلفظ این بخش تأیید نشد؛ متن پاسخ حفظ شده است.');return new Blob([t]);},onAudioError:m=>audioNotices.push(m),onError:m=>answerErrors.push(m)});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('تبخیر چیست'),true);assert.equal(audioNotices.length,1);assert.deepEqual(answerErrors,[]);assert.equal(log.at(-1),'listening');
 assert.equal(await c.submit('یه مثال بزن'),true);assert.equal(n,2);assert.ok(log.includes('play:تبخیر، تبدیل آب به بخار است.'));assert.equal(log.at(-1),'listening');
});
test('playback failure does not play a cached later fragment',async()=>{
 let plays=0;const notices=[];const {d}=deps(async function*(){yield{text:'پاسخ اول. پاسخ دوم. پاسخ سوم.',approved:true}},{play:async()=>{plays++;await wait(5);throw Error('decoder failed');},onAudioError:m=>notices.push(m)});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سوال من'),true);assert.equal(plays,1);assert.equal(notices.length,1);
});
test('short sentence with comma is synthesized whole, not a single word',async()=>{
 const {d,log}=deps(async function*(){yield{text:'تبخیر، ',approved:true};yield{text:'تبدیل مایع به بخار است.',approved:true}});const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('تبخیر چیست'),true);
 assert.deepEqual(log.filter(x=>x.startsWith('synth:')),['synth:تبخیر، تبدیل مایع به بخار است.']);
});

test('browser playback handles real start error instead of reporting false success',async()=>{
 const {playInContext}=await import('./src/voice-playback.ts');
 const previous=[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame];globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 let disconnected=0;
 const source={connect(){},disconnect(){disconnected++},start(){throw Error('simulated WebAudio exception')},stop(){},onended:null};
 const analyser={connect(){},disconnect(){disconnected++},getFloatTimeDomainData(){},fftSize:8};
 const context={state:'running',decodeAudioData:async()=>({duration:0.1}),createBufferSource:()=>source,createAnalyser:()=>analyser,destination:{}};
 try{await assert.rejects(playInContext(context,new Blob(['fixture']),new AbortController().signal),/پخش صوت در مرورگر ممکن نشد/);assert.equal(disconnected,2);}
 finally{[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame]=previous;}
});
test('browser audio cancellation stops and disconnects both audio nodes',async()=>{
 const {playInContext}=await import('./src/voice-playback.ts');
 const previous=[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame];globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 let stopped=0,disconnected=0,started;const began=new Promise(r=>started=r);
 const source={connect(){},disconnect(){disconnected++},start(){started()},stop(){stopped++},onended:null};
 const analyser={connect(){},disconnect(){disconnected++},getFloatTimeDomainData(){},fftSize:8};
 const context={state:'running',decodeAudioData:async()=>({duration:0.1}),createBufferSource:()=>source,createAnalyser:()=>analyser,destination:{}};
 try{const c=new AbortController();let pending=playInContext(context,new Blob(['fixture']),c.signal);await began;c.abort();await pending;assert.equal(stopped,1);assert.equal(disconnected,2);}
 finally{[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame]=previous;}
});
test('decoder rejection is a bounded, localized audio failure',async()=>{
 const {playInContext}=await import('./src/voice-playback.ts');const context={state:'running',decodeAudioData:async()=>{throw Error('private decode detail')}};
 await assert.rejects(playInContext(context,new Blob(['fixture']),new AbortController().signal),e=>/فایل صوتی قابل پخش نیست/.test(e.message)&&!e.message.includes('private'));
});
test('observed short 11-word scientific answer stays intact instead of orphaning a comma fragment',()=>{
 const full='تبخیر تبدیل مایع به بخار از سطح است، در هر دمایی.';assert.deepEqual(voiceSegments(full),[full]);
});

test('complete natural Persian clauses preserve units and question intonation',()=>{
 const text='تبخیر تبدیل مایع به بخار از سطح مایع است که می‌تواند در دمای کمتر از نقطه جوش هم رخ دهد.';assert.deepEqual(voiceSegments(text),[text]);
 assert.deepEqual(voiceSegments('سرعت چقدر است؟ شتاب برابر سه متر بر مجذور ثانیه است.'),['سرعت چقدر است؟','شتاب برابر سه متر بر مجذور ثانیه است.']);
});

test('natural 1.2 second thinking pause remains part of the same turn',()=>{let d=new TurnDetector();d.update(frame(.05),rate);d.update(frame(.05),rate);for(let i=0;i<12;i++)assert.equal(d.update(frame(0),rate,false,{}),'none');assert.equal(d.update(frame(.04),rate),'none');for(let i=0;i<13;i++)assert.equal(d.update(frame(0),rate),'none');assert.equal(d.update(frame(0),rate),'speech-end');});
test('unfinished and unstable transcript hold the turn until it stabilizes',()=>{let d=new TurnDetector();d.update(frame(.05),rate);d.update(frame(.05),rate);for(let i=0;i<24;i++)assert.equal(d.update(frame(0),rate,false,{unfinished:true}),'none');assert.equal(d.update(frame(0),rate,false,{unfinished:true,unstable:true}),'none');assert.equal(d.update(frame(0),rate,false,{unfinished:true}),'speech-end');});
test('noise adaptation ignores playback; exact short echoed acknowledgment does not open a new turn',()=>{let d=new TurnDetector();for(let i=0;i<40;i++)d.update(frame(.025),rate,true);d.reset();assert.equal(d.update(frame(.02),rate,false),'none');assert.equal(d.update(frame(.02),rate,false),'speech-start');assert.equal(resemblesPlayback('بله','بله، این یک مثال است'),true);});
test('slow finalization preserves buffered following utterance and avoids repeated start',async()=>{
 const {VoiceTurnManager}=await import('./src/voice-turn-manager.ts');
 let n=0,release,entered;const pending=new Promise(r=>entered=r),deferred=new Promise(r=>release=r);const utterances=[];const notices=[];
 const manager=new VoiceTurnManager(async()=>{let id=++n;return{push:async()=>({partial:id===1?'قانون نیوتن چیست':'یه مثال بزن'}),finish:async()=>{if(id===1){entered();await deferred;}return{text:id===1?'قانون نیوتن چیست':'یه مثال بزن'}},close(){}}},{partial(){},utterance:t=>utterances.push(t),bargeIn(){},error:m=>notices.push(m)});
 const feed=(a,n)=>{for(let i=0;i<n;i++)manager.push({samples:frame(a),rate,playing:false,playback:''});};
 feed(.08,5);feed(0,16);await pending;
 // Speech starts while the recognizer finishes the previous utterance.
 feed(.08,5);feed(0,16);release();await manager.idle();
 assert.deepEqual(utterances,['قانون نیوتن چیست','یه مثال بزن']);assert.deepEqual(notices,[]);assert.equal(n,2);manager.stop();
});
test('echo during playback is never a partial-triggered interruption',async()=>{
 const {VoiceTurnManager}=await import('./src/voice-turn-manager.ts');let calls=0,barges=0,finishEntered=false;
 const manager=new VoiceTurnManager(async()=>({push:async()=>({partial:'تبخیر یعنی تبدیل آب'}),finish:async()=>{finishEntered=true;return{text:'تبخیر یعنی تبدیل آب'}},close(){}}),{partial(){},utterance(){calls++},bargeIn(){barges++},error:m=>{throw Error(m)}});
 const feed=(a,n)=>{for(let i=0;i<n;i++)manager.push({samples:frame(a),rate,playing:true,playback:'تبخیر یعنی تبدیل آب به بخار است'});};
 feed(.1,7);await manager.idle();assert.equal(barges,0);feed(0,16);await manager.idle();assert.equal(finishEntered,true);assert.equal(calls,0);assert.equal(barges,0);manager.stop();
});
test('real user can interrupt only once after complete non-echo speech',async()=>{
 const {VoiceTurnManager}=await import('./src/voice-turn-manager.ts');let barges=0,utterances=[];
 const manager=new VoiceTurnManager(async()=>({push:async()=>({partial:'پس میعان چیست'}),finish:async()=>({text:'پس میعان چیست'}),close(){}}),{partial(){},utterance:t=>utterances.push(t),bargeIn(){barges++},error:m=>{throw Error(m)}});
 const feed=(a,n)=>{for(let i=0;i<n;i++)manager.push({samples:frame(a),rate,playing:true,playback:'تبخیر یعنی تبدیل آب به بخار است'});};
 feed(.1,7);await manager.idle();assert.equal(barges,0);feed(0,20);await manager.idle();assert.equal(barges,1);assert.deepEqual(utterances,['پس میعان چیست']);manager.stop();
});
test('new turn waits for canceled synthesis cleanup; never two active remote GPU requests',async()=>{
 let peak=0,active=0,started;const began=new Promise(r=>started=r);
 const {d,log}=deps(async function*(q){yield{text:q+'.',approved:true}},{synthesize:async(t,signal)=>{active++;peak=Math.max(peak,active);if(t.includes('اول')){started();await wait(40);}active--;if(signal.aborted)throw new DOMException('Cancelled','AbortError');return new Blob([t]);}});
 const c=new VoiceConversation(d);c.start();const first=c.submit('پرسش اول');await began;c.interrupt();const second=c.submit('پرسش دوم');assert.equal(await first,false);assert.equal(await second,true);assert.equal(peak,1);assert.deepEqual(log.filter(x=>x.startsWith('play:')),['play:پرسش دوم.']);
});
test('new turn cannot play until old playback has fully stopped, even if cancellation cleanup is delayed',async()=>{
 let peak=0,active=0,started;const began=new Promise(r=>started=r);
 const {d}=deps(async function*(q){yield{text:q+'.',approved:true}},{play:async(b)=>{active++;peak=Math.max(peak,active);if((await b.text()).includes('اول')){started();await wait(45);}active--;}});
 const c=new VoiceConversation(d);c.start();const first=c.submit('پرسش اول');await began;c.interrupt();const second=c.submit('پرسش دوم');assert.equal(await first,false);assert.equal(await second,true);assert.equal(peak,1);
});
test('unreachable voice endpoint leaves complete text, next turn can recover without new Start',async()=>{
 let probes=0,plays=0;const notices=[];
 const {d,log}=deps(async function*(q){yield{text:'پاسخ به '+q+'.',approved:true}},{ready:async()=>++probes>1,play:async()=>{plays++;},onAudioError:m=>notices.push(m)});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('پرسش اول'),true);assert.equal(plays,0);assert.equal(notices.length,1);assert.equal(log.at(-1),'listening');
 assert.equal(await c.submit('پرسش دوم'),true);assert.equal(plays,1);assert.equal(probes,2);assert.equal(log.at(-1),'listening');
});

// Live trace 2027-01-01: first authenticated CPU health timed out at 3.04s,
// second probe succeeded at 0.40s. No GPU retry is permitted.
test('cold CPU readiness automatically recovers without repeating GPU synthesis',async()=>{
 let probes=0,synth=0;const {d,log}=deps(async function*(){yield {text:'شتاب سه متر بر ثانیه مربع است.',approved:true}},
 {ready:async()=>++probes===1?{ready:false,code:'voice_timeout'}:{ready:true,code:'ready'},readinessRetryDelayMs:5,
 synthesize:async t=>{synth++;return new Blob([t]);}});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('شتاب چقدر است'),true);assert.equal(probes,2);assert.equal(synth,1);
 assert.ok(log.some(x=>x.startsWith('play:شتاب')));
});
for(const code of ['voice_auth','voice_unconfigured','stage_expired','voice_busy','invalid_text','pronunciation_unverified']){
 test('permanent readiness '+code+' stops without retry or GPU',async()=>{
  let probes=0,synth=0;const {d,log}=deps(async function*(){yield {text:'پاسخ محفوظ است.',approved:true}},
  {ready:async()=>{probes++;return {ready:false,code}},readinessRetryDelayMs:1,synthesize:async t=>{synth++;return new Blob([t]);}});
  const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سوال من'),true);assert.equal(probes,1);assert.equal(synth,0);assert.ok(log.includes('text:پاسخ محفوظ است.'));
 });
}
test('two transient failures preserve text without GPU or repeated polling',async()=>{
 let probes=0,synth=0;const {d,log}=deps(async function*(){yield {text:'پاسخ محفوظ است.',approved:true}},
 {ready:async()=>{probes++;return {ready:false,code:'voice_unavailable'}},readinessRetryDelayMs:2,synthesize:async t=>{synth++;return new Blob([t]);}});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سوال من'),true);assert.equal(probes,2);assert.equal(synth,0);assert.ok(log.includes('text:پاسخ محفوظ است.'));
});
test('network readiness exception recovers once',async()=>{
 let probes=0;const {d,log}=deps(async function*(){yield {text:'سلام.',approved:true}},
 {ready:async()=>{if(++probes===1)throw Error('network');return {ready:true}},readinessRetryDelayMs:2});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سلام'),true);assert.equal(probes,2);assert.ok(log.includes('play:سلام.'));
});
test('interrupt during readiness backoff never starts stale GPU query',async()=>{
 let probes=0,synth=0;const {d}=deps(async function*(){yield {text:'متن قدیمی.',approved:true}},
 {ready:async()=>{probes++;return {ready:false,code:'voice_timeout'}},readinessRetryDelayMs:100,synthesize:async t=>{synth++;return new Blob([t]);}});
 const c=new VoiceConversation(d);c.start();const pending=c.submit('سوال من');await wait(5);c.interrupt();assert.equal(await pending,false);await wait(110);assert.equal(probes,1);assert.equal(synth,0);
});
test('next user turn recovers after readiness failed without manual restart',async()=>{
 let probes=0,synth=0;const {d}=deps(async function*(){yield {text:'پاسخ کوتاه.',approved:true}},
 {ready:async()=> (++probes<=2?{ready:false,code:'voice_timeout'}:{ready:true}),readinessRetryDelayMs:1,synthesize:async t=>{synth++;return new Blob([t]);}});
 const c=new VoiceConversation(d);c.start();assert.equal(await c.submit('سوال اول'),true);assert.equal(synth,0);
 assert.equal(await c.submit('سوال دوم'),true);assert.equal(synth,1);assert.equal(probes,3);
});
test('readiness retry does not block streaming text',async()=>{
 let probes=0;const {d,log}=deps(async function*(){yield {text:'پاسخ فوری.',approved:true}},
 {ready:async()=>++probes===1?{ready:false,code:'voice_timeout'}:{ready:true},readinessRetryDelayMs:50});
 const c=new VoiceConversation(d);c.start();const p=c.submit('سوال من');await wait(5);assert.ok(log.includes('text:پاسخ فوری.'));assert.ok(!log.some(x=>x.startsWith('synth:')));assert.equal(await p,true);
});
test('no readiness probe or GPU while waiting for the user to utter',async()=>{
 let probes=0,synth=0;const {d}=deps(async function*(){yield {text:'سلام.',approved:true}},
 {ready:async()=>{probes++;return {ready:true}},synthesize:async t=>{synth++;return new Blob([t]);}});
 const c=new VoiceConversation(d);c.start();await wait(5);assert.equal(probes,0);assert.equal(synth,0);
 assert.equal(await c.submit('   '),false);assert.equal(probes,0);assert.equal(synth,0);
});
for(const hz of [8000,16000,22050,24000,44100,48000]){
 test('variable microphone rate '+hz+' accepts speech and preserves thinking pause',()=>{
  const d=new TurnDetector();const f=(v)=>new Float32Array(Math.round(hz/100)).fill(v);
  for(let i=0;i<30;i++)d.update(f(.08),hz);
  assert.equal(d.speaking,true);
  for(let i=0;i<120;i++)assert.notEqual(d.update(f(0),hz),'speech-end');
  for(let i=0;i<20;i++)d.update(f(.05),hz);
  let ends=0;for(let i=0;i<160;i++)if(d.update(f(0),hz)==='speech-end')ends++;
  assert.equal(ends,1);
 });
}
