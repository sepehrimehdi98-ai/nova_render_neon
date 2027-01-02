const {test}=require('node:test'),assert=require('node:assert/strict'),{createServer,MODEL}=require('./server.cjs');
const env={NOVA_LOCAL_FALLBACK_ENABLED:'false',OPENROUTER_API_KEY:'synthetic-fixture-key-123456',NOVA_DEMO_ACCESS_CODE:'fixture-code-long',OPENROUTER_MODEL:MODEL,NOVA_VOICE_ENABLED:'true',NOVA_VOICE_PROVIDER:'portable',NOVA_VOICE_ORIGIN:'https://voice.example.com',NOVA_VOICE_SHARED_SECRET:'x'.repeat(48)};
function wav(){const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);b.writeInt16LE(4096,44);return b;}
let requests=[];const fake=async(url,opt)=>{requests.push({url,opt});if(url.includes('openrouter')){const b=JSON.parse(opt.body);assert.equal(b.model,MODEL);assert.equal(b.provider.allow_fallbacks,false);assert.equal(b.stream,true);assert.equal(opt.redirect,'error');return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'تبخیر یعنی تبدیل آب به بخار.'}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});}assert.equal(url,'https://voice.example.com/synthesize');assert.equal(opt.headers.authorization,'Bearer '+'x'.repeat(48));return new Response(wav(),{headers:{'content-type':'audio/wav'}});};
async function withServer(e,fn){const s=createServer({env:e,upstreamFetch:fake});s.listen(0,'127.0.0.1');await new Promise(r=>s.once('listening',r));const url='http://127.0.0.1:'+s.address().port;try{await fn(url)}finally{s.closeAllConnections();await new Promise(r=>s.close(r))}}
async function post(url,p,b,cookie='',origin=url){return fetch(url+p,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(b)});}
test('public shell and health available without configured secrets; no fabricated chat',async()=>withServer({},async url=>{assert.equal((await fetch(url+'/')).status,200);assert.deepEqual(await(await fetch(url+'/healthz')).json(),{ok:true});const s=await(await fetch(url+'/api/status')).json();assert.equal(s.chatConfigured,false);assert.equal(s.voiceConfigured,false);assert.equal((await post(url,'/api/chat',{question:'سلام',topic:'general',voice:false})).status,401);assert.equal((await post(url,'/api/unlock',{code:'anything'})).status,503);}));
test('strict origin and access code, no unauthenticated provider calls',async()=>withServer(env,async url=>{requests=[];assert.equal((await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE},'','https://evil.example')).status,403);assert.equal((await post(url,'/api/unlock',{code:'bad'})).status,401);assert.equal((await post(url,'/api/chat',{question:'سلام',topic:'general',voice:false})).status,401);assert.equal(requests.length,0);}));
test('real route SSE fixture, conversation memory, audio restricted to current answer, no credentials exposed',async()=>withServer(env,async url=>{requests=[];const unlock=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});assert.equal(unlock.status,200);assert.match(unlock.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);const cookie=unlock.headers.get('set-cookie').split(';')[0];const status=await(await fetch(url+'/api/status',{headers:{cookie}})).json();assert.equal(status.authorized,true);assert.ok(!JSON.stringify(status).includes(env.OPENROUTER_API_KEY));let r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},cookie);assert.equal(r.status,200);const text=await r.text();assert.match(text,/event: delta/);assert.match(text,/event: done/);assert.match(text,/تبخیر یعنی تبدیل آب به بخار/);assert.equal((await post(url,'/api/synthesize',{text:'متن دلخواه'},cookie)).status,403);r=await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},cookie);assert.equal(r.status,200);assert.equal(Buffer.from(await r.arrayBuffer()).toString('ascii',0,4),'RIFF');r=await post(url,'/api/chat',{question:'یک مثال بگو.',topic:'physics',voice:false},cookie);await r.text();const last=requests.filter(r=>r.url.includes('openrouter')).at(-1);assert.ok(JSON.parse(last.opt.body).messages.some(m=>m.role==='assistant'&&m.content.includes('تبخیر')));assert.equal((await post(url,'/api/reset',{},cookie)).status,200);assert.equal((await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},cookie)).status,403);}));
test('invalid model and body fail closed',async()=>withServer({...env,OPENROUTER_MODEL:'paid-model'},async url=>{assert.equal((await(await fetch(url+'/api/status')).json()).chatConfigured,false);assert.equal((await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE})).status,503);}));
test('curated topic retrieval selects direct and follow-up anchors without unrelated facts',()=>{const{retrieve}=require('./server/knowledge.cjs');assert.equal(retrieve('اسمز چیست؟')[0].id,'osmosis-diffusion');assert.equal(retrieve('فرق تبخیر و میعان')[0].id,'phase-change');assert.equal(retrieve('آنزیم انرژی فعال سازی را چطور تغییر می دهد؟')[0].id,'enzyme');assert.equal(retrieve('یه مثال بزن',[{role:'user',content:'پتانسیل عمل نورون چیست؟'}])[0].id,'neuron');assert.equal(retrieve('نیروی خالص صفر است؟',[{role:'user',content:'اسمز چیست؟'}])[0].id,'force-motion');assert.deepEqual(retrieve('سلام'),[]);});
test('context reaches NVIDIA request on both first and follow-up; no external retrieval or fake citation',async()=>withServer(env,async url=>{requests=[];const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const cookie=a.headers.get('set-cookie').split(';')[0];for(const q of ['اسمز چیست؟','یه مثال بزن']){const r=await post(url,'/api/chat',{question:q,topic:'biology',voice:true},cookie);const t=await r.text();assert.match(t,/openstax.org\/books\/biology-2e\/pages\/5-2-passive-transport/);}assert.equal(requests.length,2);for(const r of requests){const b=JSON.parse(r.opt.body);assert.match(b.messages[0].content,/نیمه‌تراوا/);assert.match(b.messages[0].content,/do not claim live web search/);assert.equal(r.url,'https://openrouter.ai/api/v1/chat/completions');}assert.equal(JSON.parse(requests[1].opt.body).messages.filter(m=>m.role==='user').length,2);}));
test('Persian scientific spoken normalization retains units and technical terms',async()=>{const {speechText}=await import('./server/voice-speech-text.mjs');const text=speechText('سلول برای ATP و DNA و Na+ و CO₂ از ۲ نمونه استفاده می‌کند.');assert.match(text,/اِی تی پی/);assert.match(text,/دی اِن اِی/);assert.match(text,/یون سدیم مثبت/);assert.match(text,/دی اکسید کربن/);assert.match(text,/دو نمونه/);});
test('provider 429 returns error without retry or fallback',async()=>{let n=0;const app=createServer({env,upstreamFetch:async()=>{n++;return new Response('rate limited',{status:429})}});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;try{const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=a.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'اسمز چیست؟',topic:'biology',voice:true},c);assert.equal(r.status,429);assert.equal(n,1);}finally{app.closeAllConnections();await new Promise(r=>app.close(r));}});
test('incomplete model stream yields explicit error never done and is not retained as history',async()=>{let count=0,last;const app=createServer({env,upstreamFetch:async(_url,opt)=>{count++;last=JSON.parse(opt.body);return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'پاسخ ناقص'}}]})+'\n\n'+(count===2?'data: [DONE]\n\n':''),{headers:{'content-type':'text/event-stream'}})}});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;try{const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=a.headers.get('set-cookie').split(';')[0];let r=await post(url,'/api/chat',{question:'سوال اول',topic:'general',voice:false},c);let s=await r.text();assert.match(s,/event: error/);assert.doesNotMatch(s,/event: done/);r=await post(url,'/api/chat',{question:'سوال جدید',topic:'general',voice:false},c);await r.text();assert.equal(last.messages.filter(m=>m.role==='user').length,1);assert.equal(last.messages.at(-1).content,'سوال جدید');}finally{app.closeAllConnections();await new Promise(r=>app.close(r));}});
test('separate browser sessions never share another viewer conversation or audio',async()=>withServer(env,async url=>{requests=[];const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE}),b=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c1=a.headers.get('set-cookie').split(';')[0],c2=b.headers.get('set-cookie').split(';')[0];let r=await post(url,'/api/chat',{question:'زیست‌شناسی',topic:'biology',voice:false},c1);await r.text();assert.equal((await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},c2)).status,403);r=await post(url,'/api/chat',{question:'نیروی خالص',topic:'physics',voice:false},c2);await r.text();const req=JSON.parse(requests.at(-1).opt.body);assert.equal(req.messages.filter(m=>m.role==='user').length,1);assert.equal(req.messages.at(-1).content,'نیروی خالص');}));

test('alternate OpenRouter setting accepts only an OpenRouter-shaped key',async()=>{const alias='sk-or-v1-'+'a'.repeat(64);await withServer({...env,OPENROUTER_API_KEY:'',OPEN_API_KEY:alias},async url=>{assert.equal((await(await fetch(url+'/api/status')).json()).chatConfigured,true);});await withServer({...env,OPENROUTER_API_KEY:'',OPEN_API_KEY:'sk-proj-'+'b'.repeat(72)},async url=>{assert.equal((await(await fetch(url+'/api/status')).json()).chatConfigured,false);});});
test('referential ATP question prioritizes the previous scientific topic',()=>{const {retrieve}=require('./server/knowledge.cjs');const anchors=retrieve('آیا این فرایند به ATP نیاز دارد؟ چرا؟',[{role:'user',content:'اسمز چیست؟'}]);assert.equal(anchors[0].id,'osmosis-diffusion');assert.match(anchors[0].fact,/غلظت آب بیشتر/);assert.match(anchors[0].fact,/غلظت آب کمتر/);assert.equal(anchors[1].id,'active-transport');});
test('silent upstream is aborted quickly, no automatic retry and session can accept next question',async()=>{let called=0;const slow=async(url,opt)=>{called++;if(called===1)return await new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));return fake(url,opt);};const server=createServer({env,upstreamFetch:slow,firstTokenMs:30});server.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port;try{const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const cookie=a.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'اسمز چیست؟',topic:'biology',voice:true},cookie);assert.equal(r.status,504);assert.equal(called,1);const next=await post(url,'/api/chat',{question:'دوباره توضیح بده',topic:'biology',voice:true},cookie);assert.equal(next.status,200);assert.match(await next.text(),/event: done/);assert.equal(called,2);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}});
test('voice prompt handles transcript ambiguity and stays on asked topic',async()=>withServer(env,async url=>{requests=[];const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const cookie=a.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'خب یک مثال بزن',topic:'physics',voice:true},cookie);await r.text();const sys=JSON.parse(requests[0].opt.body).messages[0].content;assert.match(sys,/transcript may contain recognition errors/);assert.match(sys,/clarifying question when meaning is ambiguous/);assert.match(sys,/Answer only the question asked/);}));
test('Persian voice quality gate releases complete sentences and blocks corrupt mixed-script words',()=>{const {createQualityGate,assertPersianSentence}=require('./server/response-quality.cjs');let parts=[];const g=createQualityGate(true,t=>parts.push(t));g.push('تبخیر یعنی تبدیل آب');assert.deepEqual(parts,[]);g.push(' به بخار. ');assert.equal(parts.join(''),'تبخیر یعنی تبدیل آب به بخار. ');assert.throws(()=>g.push('میean تعریف خوبی نیست. '),/Mixed-script/);assert.throws(()=>assertPersianSentence('انتقال غیرفעال'),/Foreign-script/);assert.doesNotThrow(()=>assertPersianSentence('ATPها و DNA در این مثال.'));const code=createQualityGate(false,t=>parts.push(t));code.push('print(1)');assert.equal(parts.at(-1),'print(1)');});
test('corrupt Persian model sentence never reaches text/audio stream and is not recorded as complete history',async()=>{let calls=[];const provider=async(url,opt)=>{const b=JSON.parse(opt.body);calls.push(b);const value=calls.length===1?'تبخیر یعنی تبدیل آب به بخار. میean یعنی چیز دیگر. ':'مثال: خشک شدن لباس. ';return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:value}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})};const s=createServer({env,upstreamFetch:provider});s.listen(0,'127.0.0.1');await new Promise(r=>s.once('listening',r));const url='http://127.0.0.1:'+s.address().port;try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const cookie=u.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},cookie);const t=await r.text();assert.match(t,/تبخیر یعنی تبدیل آب به بخار/);assert.doesNotMatch(t,/میean/);assert.match(t,/event: error/);assert.doesNotMatch(t,/event: done/);const next=await post(url,'/api/chat',{question:'یک مثال بگو',topic:'physics',voice:true},cookie);assert.match(await next.text(),/event: done/);assert.equal(calls[1].messages.filter(m=>m.role==='assistant').length,0);}finally{s.closeAllConnections();await new Promise(r=>s.close(r));}});
test('multi-turn referential questions retain original subject through two follow-ups; new subject and unsupported intervening query break scope',()=>{
 const {retrieve}=require('./server/knowledge.cjs'),{contextFor}=require('./server/conversation-context.cjs');
 const history=[{role:'user',content:'اسمز چیست؟'},{role:'assistant',content:'حرکت خالص آب.'},{role:'user',content:'یه مثال بزن'},{role:'assistant',content:'نمونهٔ اول.'},{role:'user',content:'بیشتر بگو'},{role:'assistant',content:'آب از غشا عبور می‌کند.'}];
 assert.equal(retrieve('آیا این فرایند ATP مصرف می کند؟',history)[0].id,'osmosis-diffusion');
 assert.equal(retrieve('یه مثال دیگه بزن',history)[0].id,'osmosis-diffusion');
 assert.deepEqual(retrieve('قانون اهم چیست؟',history).map(c=>c.id),['ohm']);
 assert.deepEqual(retrieve('مثال دیگری بزن',[...history,{role:'user',content:'تاریخچه هنر ایران چیست؟'},{role:'assistant',content:'پاسخ تاریخی.'}]),[]);
 assert.equal(contextFor('Explain osmosis in English',history,true).lang,'English');
 assert.equal(contextFor('به فارسی بگو',history,true).lang,'Persian');
 assert.equal(contextFor('یه مثال بزن',[],true).clarify,true);
 assert.match(contextFor('اسموز چیست',[],true).hints.join(' '),/اسمز/);
 const large=Array.from({length:12},(_,i)=>[{role:'user',content:i?'یه مثال دیگه بزن':'اسمز چیست؟'},{role:'assistant',content:'توضیح '.repeat(400)}]).flat();
 const ctx=contextFor('یه مثال دیگه بزن',large,true);assert.ok(ctx.messages.reduce((n,m)=>n+m.content.length,0)<=16000);assert.ok(ctx.messages.some(m=>m.content==='اسمز چیست؟'));
});
test('reviewed science anchors support chemistry and mathematics, with no fabricated external retrieval',()=>{
 const {retrieve}=require('./server/knowledge.cjs');for(const [q,id] of [['تعادل شیمیایی چیست؟','equilibrium'],['قانون اهم را توضیح بده','ohm'],['فتوسنتز چیست؟','photosynthesis'],['لگاریتم چیست؟','logarithm'],['شیب خط چیه؟','linear-function'],['نمودار سرعت زمان چیست؟','motion-graphs']])assert.equal(retrieve(q)[0]?.id,id,q);
});
test('scientific affirmative contradictions do not reach text or voice; corrections remain allowed',()=>{
 const {scientificIssue}=require('./server/science-guard.cjs');
 for(const [q,wrong,correct] of [
 ['اسمز چیست؟','اسمز یک انتقال فعال است.','اسمز انتقال غیرفعال است و ATP مصرف نمی‌کند.'],
 ['آنزیم چیست؟','آنزیم انرژی فعال سازی را افزایش می دهد.','آنزیم انرژی فعال سازی را کاهش می دهد.'],
 ['فتوسنتز چیست؟','اکسیژن فتوسنتز از دی اکسید کربن آزاد می شود.','اکسیژن فتوسنتز از آب آزاد می شود.'],
 ['قانون اهم چیست؟','I = V * R','I = V / R'],
 ['تعادل شیمیایی چیست؟','در تعادل شیمیایی واکنش کاملا متوقف می شود.','در تعادل شیمیایی واکنش ها ادامه دارند.']]){
  assert.ok(scientificIssue(q,wrong),q);assert.equal(scientificIssue(q,correct),null,q);
 }
});
test('new exact free price bounds and explicit language are carried in actual request; repeated rate limits cool down',async()=>{
 let count=0;const app=createServer({env,upstreamFetch:async(url,opt)=>{count++;const b=JSON.parse(opt.body);assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0});assert.match(b.messages[0].content,/Preferred response language for this turn: English/);return new Response('limited',{status:429,headers:{'retry-after':'60'}})}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=a.headers.get('set-cookie').split(';')[0];for(let i=0;i<2;i++)assert.equal((await post(url,'/api/chat',{question:'Explain osmosis in English',topic:'general',voice:true},c)).status,429);assert.equal(count,1);assert.equal((await(await fetch(url+'/api/status')).json()).providerCoolingDown,true);}finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('model finish_reason length and known incorrect scientific sentences cannot commit or authorize audio',async()=>{
 let count=0,inputs=[];const app=createServer({env,upstreamFetch:async(_url,opt)=>{const b=JSON.parse(opt.body);inputs.push(b);count++;const content=count===1?'اسمز یک انتقال فعال است. ':count===2?'اسمز انتقال غیرفعال آب است. ':'اسمز انتقال غیرفعال آب از غشای نیمه‌تراوا است. ';return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content},finish_reason:count===2?'length':'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=a.headers.get('set-cookie').split(';')[0];for(let i=0;i<3;i++){const t=await(await post(url,'/api/chat',{question:'اسمز چیست؟',topic:'biology',voice:true},c)).text();if(i<2){assert.match(t,/event: error/);assert.doesNotMatch(t,/event: done/);if(i===0)assert.doesNotMatch(t,/انتقال فعال است/);}else assert.match(t,/event: done/);}assert.equal(inputs[2].messages.filter(x=>x.role==='assistant').length,0);assert.equal((await post(url,'/api/synthesize',{text:'اسمز یک انتقال فعال است.'},c)).status,403);}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('new voice turn supersedes a still-open previous provider request without history contamination',async()=>{
 let firstSignal,firstStarted,seen=[];const started=new Promise(r=>firstStarted=r);
 const app=createServer({env,upstreamFetch:async(_url,opt)=>{seen.push(JSON.parse(opt.body));if(seen.length===1){firstSignal=opt.signal;firstStarted();return new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));}return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'ولتاژ برابر حاصل ضرب جریان و مقاومت است.'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=a.headers.get('set-cookie').split(';')[0];const first=post(url,'/api/chat',{question:'اسمز چیست؟',topic:'biology',voice:true},c);await started;const second=await post(url,'/api/chat',{question:'قانون اهم چیست؟',topic:'physics',voice:true},c);assert.equal(second.status,200);assert.match(await second.text(),/event: done/);assert.equal(firstSignal.aborted,true);assert.equal((await first).status,409);assert.equal(seen[1].messages.filter(x=>x.role==='assistant').length,0);const third=await post(url,'/api/chat',{question:'یه مثال بزن',topic:'physics',voice:true},c);assert.match(await third.text(),/event: done/);assert.ok(seen[2].messages.some(x=>x.role==='assistant'&&x.content.includes('ولتاژ')));}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('spoken normalization reads science units and Persian decimal quantities without changing written answer',async()=>{
 const{speechText}=await import('./server/voice-speech-text.mjs');const s='شتاب ۳٫۵ m/s² و نیرو ۶ N و مقاومت ۴ Ω است.';const out=speechText(s);assert.match(out,/سه ممیز پنج متر بر مجذور ثانیه/);assert.match(out,/شش نیوتن/);assert.match(out,/چهار اهم/);assert.ok(!out.includes('m/s'));assert.equal(s,'شتاب ۳٫۵ m/s² و نیرو ۶ N و مقاومت ۴ Ω است.');
});
test('explicit lasting language preference survives short follow-ups but can be overridden',()=>{const {language}=require('./server/conversation-context.cjs');const h=[{role:'user',content:'از این به بعد انگلیسی جواب بده'},{role:'assistant',content:'Sure.'}];assert.equal(language('یه مثال بزن',h),'English');assert.equal(language('الان به فارسی بگو',h),'Persian');});
test('live observed osmosis misconception is rejected and corrected water-potential examples remain valid',()=>{
 const {scientificIssue}=require('./server/science-guard.cjs'),{retrieve}=require('./server/knowledge.cjs');
 const anchors=retrieve('اسمز چیست؟');assert.match(anchors[0].fact,/نه لزوماً غلظت حل‌شونده/);
 const bad='مثلاً اگر یک غشای نیمه‌تراوا بین آب خالص و محلول نمک قرار گیرد، آب از طرف آب خالص به طرف محلول نمک حرکت می‌کند تا غلظت حل‌شونده در هر دو طرف تقریبا یکسان شود.';
 assert.equal(scientificIssue('یه مثال ساده بزن',bad,anchors),'osmosis-concentration-equilibrium');
 assert.equal(scientificIssue('یه مثال ساده بزن','آب ابتدا به طرف محلول نمک می‌رود؛ نمک از غشا نمی‌گذرد. در تعادل پتانسیل آب برابر می‌شود و الزاماً غلظت حل‌شونده برابر نیست.',anchors),null);
 assert.equal(scientificIssue('یه مثال بزن','Water moves until the solute concentrations on both sides become equal.',anchors),'osmosis-concentration-equilibrium');
});
test('live Hangul artifact and other foreign-letter scripts are blocked in Persian scientific text, while valid notation remains accepted',()=>{
 const {assertPersianSentence,createQualityGate}=require('./server/response-quality.cjs');
 const bad='واکنش‌ها ادامه دارند و اثرات آن‌ها 서로 خنثی می‌شوند.';
 assert.throws(()=>assertPersianSentence(bad),/Foreign-script/);
 assert.throws(()=>assertPersianSentence('تعریف नमस्ते این است.'),/Foreign-script/);
 assert.doesNotThrow(()=>assertPersianSentence('در رابطه ΔT و ATP و α از نماد علمی استفاده می‌کنیم.'));
 let emitted=[];const gate=createQualityGate(true,t=>emitted.push(t));gate.push('تعادل برقرار است. ');assert.throws(()=>gate.push(bad+' '),/Foreign-script/);assert.equal(emitted.join(''),'تعادل برقرار است. ');
});

test('structured provider voice errors are bounded and readable, with no arbitrary provider text',async()=>{
 const v=require('./server/voice-worker.js'),cfg=v.config(env);
 for(const [code,status] of [['pronunciation_unverified',503],['voice_timeout',503],['stage_expired',503],['voice_busy',429],['voice_unconfigured',503],['secret data',503]]){
  let n=0;await assert.rejects(v.synthesize(cfg,'تبخیر یعنی تبدیل آب به بخار.',{fetcher:async()=>{n++;return new Response(JSON.stringify({error:code,detail:'private diagnostic'}),{status,headers:{'content-type':'application/json'}})}}),e=>e.status===status&&e.voiceCode===(code==='secret data'?'voice_unavailable':code)&&!e.message.includes('private'));
  assert.equal(n,1);
 }
 await assert.rejects(v.synthesize(cfg,'سلام',{fetcher:async()=>new Response('private auth details',{status:401})}),e=>e.voiceCode==='voice_auth'&&!e.message.includes('private'));
});
test('timeout, caller cancellation, silent WAV and invalid byte rate are distinct',async()=>{
 const v=require('./server/voice-worker.js'),cfg={...v.config(env),timeout:20},never=async(_,opt)=>new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>reject(Error('private')), {once:true}));
 await assert.rejects(v.synthesize(cfg,'سلام',{fetcher:never}),e=>e.voiceCode==='voice_timeout');
 const abort=new AbortController(),pending=v.synthesize(cfg,'سلام',{fetcher:never,signal:abort.signal});abort.abort();await assert.rejects(pending,e=>e.voiceCode==='voice_cancelled');
 const silent=wav();silent.fill(0,44);assert.throws(()=>v.verifyWav(silent),e=>e.voiceCode==='invalid_audio');
 const bad=wav();bad.writeUInt32LE(44100,28);assert.throws(()=>v.verifyWav(bad),e=>e.voiceCode==='invalid_audio');
});
test('voice rejection preserves completed answer and next conversation, no retry',async()=>{
 let tts=0;
 const provider=async(url,opt)=>url.includes('openrouter')?fake(url,opt):(tts++,new Response(JSON.stringify({error:'pronunciation_unverified',trace:'sensitive'}),{status:503,headers:{'content-type':'application/json'}}));
 const app=createServer({env,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];
  const r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},c);assert.match(await r.text(),/event: done/);
  assert.equal((await post(url,'/api/synthesize',{text:'خیر'},c)).status,403);
  const a=await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},c);assert.equal(a.status,503);const j=await a.json();assert.equal(j.code,'pronunciation_unverified');assert.ok(!JSON.stringify(j).includes('sensitive'));assert.equal(tts,1);
  const next=await post(url,'/api/chat',{question:'مثال بگو',topic:'physics',voice:true},c);assert.match(await next.text(),/event: done/);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('synthesis requires literal approved span; decimal punctuation and word boundaries cannot be changed',async()=>{
 let tts=0;const answer='شتاب برابر ۳٫۵ متر بر مجذور ثانیه است.';
 const provider=async(url,opt)=>url.includes('openrouter')?new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:answer}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}}):(tts++,new Response(wav(),{headers:{'content-type':'audio/wav'}}));
 const app=createServer({env,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'شتاب چیست؟',topic:'physics',voice:true},c);assert.match(await r.text(),/event: done/);
 for(const text of ['تاب برابر','شتاب برابر ۳ ۵ متر بر مجذور ثانیه است.','شتاب برابر ۳،۵ متر بر مجذور ثانیه است.'])assert.equal((await post(url,'/api/synthesize',{text},c)).status,403);
 assert.equal(tts,0);assert.equal((await post(url,'/api/synthesize',{text:answer},c)).status,200);assert.equal(tts,1);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('bounded GPU test code enables only a private authorized trial session',async()=>{
 const trial='trial-code-for-one-bounded-test-0123456789';await withServer({...env,NOVA_VOICE_TEST_CODE:trial},async url=>{
  requests=[];const normal=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=normal.headers.get('set-cookie').split(';')[0];
  const yes=await post(url,'/api/unlock',{code:trial});const t=yes.headers.get('set-cookie').split(';')[0];
  assert.equal((await(await fetch(url+'/api/status')).json()).voiceConfigured,false);
  assert.equal((await(await fetch(url+'/api/status',{headers:{cookie:c}})).json()).voiceConfigured,false);
  assert.equal((await(await fetch(url+'/api/status',{headers:{cookie:t}})).json()).voiceConfigured,true);
  for(const cookie of [c,t])assert.match(await(await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},cookie)).text(),/event: done/);
  assert.equal((await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},c)).status,503);
  assert.equal((await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},t)).status,200);
  assert.equal(requests.filter(x=>x.url.includes('voice.example')).length,1);
 });
});
test('versioned Persian model uses immutable caching and exposes correct byte length',async()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nova-model-http-'));fs.mkdirSync(path.join(dir,'nova-voice'));fs.writeFileSync(path.join(dir,'nova-voice/persian-0.42.tar.gz'),Buffer.alloc(64));
 const app=createServer({env:{},rootDir:dir});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const r=await fetch(url+'/nova-voice/persian-0.42.tar.gz',{method:'HEAD'});assert.equal(r.status,200);assert.equal(r.headers.get('content-length'),'64');assert.match(r.headers.get('cache-control'),/immutable/);}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));fs.rmSync(dir,{recursive:true,force:true});}
});

test('local educational oracle covers 19 concepts, English, distinct examples and safe deterministic math',()=>{
 const {localAnswer,concepts}=require('./server/local-answer.cjs');const expected=[
 ['تبخیر چیست؟','از سطح'],['میعان چیست؟','به مایع'],['جوشیدن چیست؟','فشار بخار'],['اسمز چیست؟','پتانسیل آب کمتر'],['انتشار چیست؟','غلظت بیشتر'],['انتقال فعال چیست؟','انرژی'],['نورون چیست؟','انتقال پیام'],['سیناپس چیست؟','محل ارتباط'],['آنزیم چیست؟','انرژی فعال'],['فتوسنتز چیست؟','انرژی نور'],['تنفس سلولی چیست؟','مواد غذایی'],['قانون اهم چیست؟','ولتاژ تقسیم بر مقاومت'],['قانون دوم نیوتن چیست؟','نیروی خالص تقسیم بر جرم'],['گرمای ویژه چیست؟','یک واحد جرم'],['تعادل شیمیایی چیست؟','سرعت واکنش رفت و برگشت برابر'],['اکسایش چیست؟','از دست دادن الکترون'],['کاهش شیمیایی چیست؟','گرفتن الکترون'],['لگاریتم چیست؟','پایه'],['شیب خط چیست؟','تغییر مقدار عمودی'],['What is osmosis?','lower water potential'],['آیا اسمز ATP مصرف می‌کند؟','مصرف نمی‌کند'],['در تعادل اسمزی اسمز غلظت برابر می‌شود؟','نه لزوماً غلظت'],['فرق تبخیر و میعان چیست؟','مایع را به بخار'],['آیا گرمای ویژه به جرم وابسته است؟','وابسته نیست'],['ولتاژ ۱۲ ولت و مقاومت ۴ اهم است جریان چقدر است؟','۳ آمپر'],['نیروی خالص ۶ نیوتن بر جسم ۲ کیلوگرم وارد شود شتاب چند است؟','۳ متر'],['لگاریتم ۳۲ در پایه ۲ چند است؟','پاسخ ۵'],['ولتاژ ۳٫۵ ولت و مقاومت ۲ اهم است جریان چقدر است؟','۱٫۷۵ آمپر']
 ];
 for(const [q,phrase] of expected){let a=localAnswer(q);assert.ok(a,q);assert.ok(a.text.includes(phrase),q+' -> '+a.text);assert.ok(a.reference.source.startsWith('https://openstax.org/books/'));}
 assert.equal(concepts.length,19);
 const hist=[{role:'user',content:'تبخیر یعنی تبدیل آب به بخار و'},{role:'assistant',content:localAnswer('تبخیر یعنی تبدیل آب به بخار و').text}];const a=localAnswer('آفرین حالا خودت با یه مثال توضیح بده',hist,true);assert.ok(a.text.includes('لباس'));
 hist.push({role:'user',content:'آفرین حالا خودت با یه مثال توضیح بده'},{role:'assistant',content:a.text});const b=localAnswer('مثال دیگری بزن',hist,true);assert.ok(b);assert.notEqual(b.text,a.text);
 hist.push({role:'user',content:'مثال دیگری بزن'},{role:'assistant',content:b.text});assert.equal(localAnswer('یه مثال دیگه بده',hist,true),null);
 assert.match(localAnswer('اسمز چیست؟',hist,true).text,/پتانسیل آب/);assert.match(localAnswer('به انگلیسی بگو',hist,true).text,/Evaporation/);
});
test('local fallback refuses unsupported requests, ambiguous contexts and unsafe calculations',()=>{
 const {localAnswer}=require('./server/local-answer.cjs');for(const q of ['قیمت امروز سهام چیست؟','چرا تبخیر مایع را گرم می‌کند؟','اسمز و قانون اهم چیست؟','میعان در چه دمایی رخ می‌دهد؟','درمان بیماری با آنزیم چیست؟','ولتاژ ۶ ولت و مقاومت ۰ اهم است جریان چند است؟','مدار موازی ولتاژ ۶ ولت مقاومت ۲ اهم جریان کل چند است؟','نیروی ۶ نیوتن اصطکاک و جرم ۲ کیلوگرم شتاب چند است؟','لگاریتم ۳ در پایه ۲ چند است؟','یه مثال بزن','سلام شما مجرد هستید؟'])assert.equal(localAnswer(q),null,q);
 const hist=[{role:'user',content:'تبخیر چیست؟'},{role:'assistant',content:'...'}, {role:'user',content:'کدام گوشی بهتر است؟'},{role:'assistant',content:'...'}];assert.equal(localAnswer('مثال بزن',hist,true),null);
});
const localEnv={...env,NOVA_LOCAL_FALLBACK_ENABLED:'true'};
function captureSSE(t){return t.split('\n\n').map(part=>{const event=part.match(/^event: (.+)$/m)?.[1],data=part.match(/^data: (.+)$/m)?.[1];return event&&data?{event,data:JSON.parse(data)}:null;}).filter(Boolean);}
test('local-only mode works without provider or GPU and keeps follow-up history',async()=>{
 const app=createServer({env:{NOVA_LOCAL_FALLBACK_ENABLED:'true',NOVA_DEMO_ACCESS_CODE:env.NOVA_DEMO_ACCESS_CODE},upstreamFetch:async()=>{throw Error('must never call')}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const s=await(await fetch(url+'/api/status')).json();assert.equal(s.chatConfigured,true);assert.equal(s.onlineConfigured,false);assert.equal(s.voiceConfigured,false);const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];
 for(const [q,phrase] of [['تبخیر یعنی تبدیل آب به بخار و','از سطح'],['آفرین حالا خودت با یه مثال توضیح بده','لباس'],['مثال دیگری بزن','بشقاب'],['اسمز چیست','پتانسیل آب']]){
  const r=await post(url,'/api/chat',{question:q,topic:'general',voice:true},c);assert.equal(r.status,200);const ev=captureSSE(await r.text());assert.match(ev.find(x=>x.event==='delta').data.text,new RegExp(phrase));assert.equal(ev.find(x=>x.event==='done').data.mode,'local');}
 const bad=await post(url,'/api/chat',{question:'فردا باران می‌بارد؟',topic:'general',voice:true},c);assert.equal(bad.status,503);assert.match((await bad.json()).error,/پاسخ محلی معتبر ندارم/);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('first approved sentence deadline falls back once and preserves real answer history',async()=>{
 let calls=0,aborted=false;const observed=[];
 const provider=async(url,opt)=>{calls++;observed.push(JSON.parse(opt.body));if(calls===1)return new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>{aborted=true;reject(Error('timeout'));},{once:true}));return fake(url,opt)};
 const app=createServer({env:localEnv,upstreamFetch:provider,firstTokenMs:35});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const t=Date.now();let r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},c);let ev=captureSSE(await r.text());assert.equal(ev.at(-1).data.mode,'local');assert.ok(Date.now()-t<400);assert.equal(calls,1);assert.equal(aborted,true);r=await post(url,'/api/chat',{question:'یک مثال بگو',topic:'physics',voice:true},c);ev=captureSSE(await r.text());assert.equal(ev.at(-1).data.mode,'online');assert.ok(observed[1].messages.some(x=>x.role==='assistant'&&x.content.includes('از سطح')));
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('rate limit uses validated local answer and avoids new provider calls during cooldown',async()=>{
 let calls=0;const app=createServer({env:localEnv,upstreamFetch:async()=>{calls++;return new Response('limited',{status:429,headers:{'retry-after':'30'}});}});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];for(const q of ['تبخیر چیست؟','مثال بزن','نورون چیست؟']){const r=await post(url,'/api/chat',{question:q,topic:'general',voice:true},c);assert.equal(r.status,200);assert.equal(captureSSE(await r.text()).at(-1).data.mode,'local');}assert.equal(calls,1);const q=await post(url,'/api/chat',{question:'کدام فیلم جدید را پیشنهاد می‌کنی؟',topic:'general',voice:true},c);assert.equal(q.status,429);assert.equal(calls,1);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('never replaces an already emitted online sentence or emits stale fallback after turn replacement',async()=>{
 let calls=0;const provider=async(url,opt)=>{calls++;return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'تبخیر یعنی تبدیل آب به بخار. '}}]})+'\n\n',{headers:{'content-type':'text/event-stream'}})};
 const app=createServer({env:localEnv,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},c);const ev=captureSSE(await r.text());assert.equal(ev.filter(x=>x.event==='delta').length,1);assert.equal(ev.at(-1).event,'error');assert.equal(ev.some(x=>x.event==='done'),false);assert.equal(calls,1);}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('stale online attempt cannot issue local fallback after a new voice turn replaces it',async()=>{
 let n=0,started;const ready=new Promise(r=>started=r);let aborted=false,last;
 const provider=async(url,opt)=>{n++;last=JSON.parse(opt.body);if(n===1){started();return new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>{aborted=true;reject(Error('interrupted'));},{once:true}));}return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'نورون یاخته‌ای برای انتقال پیام عصبی است.'}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});};
 const app=createServer({env:localEnv,upstreamFetch:provider,firstTokenMs:1000});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const first=post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},c);await ready;const second=await post(url,'/api/chat',{question:'نورون چیست؟',topic:'biology',voice:true},c);assert.equal(captureSSE(await second.text()).at(-1).data.mode,'online');assert.equal((await first).status,409);assert.equal(aborted,true);assert.equal(last.messages.filter(x=>x.role==='assistant').length,0);}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('a known invalid scientific response before any approved output falls back to reviewed science, not a second API call',async()=>{
 let calls=0;const app=createServer({env:localEnv,upstreamFetch:async()=>{calls++;return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:'اسمز یک انتقال فعال است. '}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});}});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'اسمز چیست؟',topic:'biology',voice:true},c);const ev=captureSSE(await r.text());assert.equal(ev.at(-1).data.mode,'local');assert.match(ev.find(x=>x.event==='delta').data.text,/پتانسیل آب کمتر/);assert.doesNotMatch(JSON.stringify(ev),/انتقال فعال است/);assert.equal(calls,1);}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('failed new topic prevents stale offline follow-up; explicit new subject restores continuity',async()=>{
 const app=createServer({env:{NOVA_LOCAL_FALLBACK_ENABLED:'true',NOVA_DEMO_ACCESS_CODE:env.NOVA_DEMO_ACCESS_CODE},upstreamFetch:async()=>{throw Error('must never call')}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const ask=async q=>await post(url,'/api/chat',{question:q,topic:'general',voice:true},c);
 assert.equal((await ask('تبخیر چیست؟')).status,200);assert.equal((await ask('قیمت گوشی امروز چقدر است؟')).status,503);
 let r=await ask('یه مثال بزن');const ev=captureSSE(await r.text());assert.match(ev.find(x=>x.event==='delta').data.text,/منظورت کدام مبحث/);assert.doesNotMatch(JSON.stringify(ev),/لباس|تبخیر/);
 r=await ask('اسمز چیست؟');assert.match(await r.text(),/پتانسیل آب/);r=await ask('یه مثال بزن');assert.match(await r.text(),/نمک غلیظ/);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('private bounded conversation requests short natural complete sentences without changing ordinary prompts',async()=>{
 const trial='trial-code-for-one-bounded-test-0123456789';await withServer({...env,NOVA_VOICE_TEST_CODE:trial},async url=>{
  requests=[];for(const code of [env.NOVA_DEMO_ACCESS_CODE,trial]){
   const u=await post(url,'/api/unlock',{code});const c=u.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},c);assert.match(await r.text(),/event: done/);
  }
  assert.doesNotMatch(JSON.parse(requests[0].opt.body).messages[0].content,/private voice evaluation/);
  assert.match(JSON.parse(requests[1].opt.body).messages[0].content,/short natural complete sentences/);
 });
});
test('live observed repeated example is withheld and replaced by a distinct reviewed example before speech',async()=>{
 const repeat='آب در یک کاسه در دمای اتاق، آهسته بخار می‌شود.';let calls=0;
 const provider=async()=>{calls++;let text=calls===1?'تبخیر تبدیل مایع به بخار از سطح آن است.':repeat;return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:text}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});};
 const app=createServer({env:localEnv,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const ask=async q=>captureSSE(await(await post(url,'/api/chat',{question:q,topic:'physics',voice:true},c)).text());
 let a=await ask('تبخیر چیست؟');assert.equal(a.at(-1).data.mode,'online');a=await ask('آفرین حالا خودت با یه مثال توضیح بده');assert.equal(a.find(x=>x.event==='delta').data.text,repeat);a=await ask('آفرین حالا خودت با یه مثال توضیح بده');assert.equal(a.at(-1).data.mode,'local');assert.match(a.find(x=>x.event==='delta').data.text,/لباس خیس/);assert.doesNotMatch(JSON.stringify(a),/کاسه/);assert.equal(calls,2);
 const oldAudio=await post(url,'/api/synthesize',{text:repeat},c);assert.equal(oldAudio.status,403);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('a trailing comma or colon becomes a sentence boundary for TTS without changing approved words',async()=>{
 const v=require('./server/voice-worker.js');
 for(const p of ['،',',','؛',':'])assert.equal(await v.normalize({text:'تبخیر یعنی تبدیل آب به بخار'+p}),'تبخیر یعنی تبدیل آب به بخار.');
 assert.equal(await v.normalize({text:'تبخیر چیست؟'}),'تبخیر چیست؟');
});

test('negative quantities and compound units are spoken without mangling science',async()=>{
 const {speechText}=await import('./server/voice-speech-text.mjs');
 for(const [input,expected] of [['شتاب −۹٫۸ m/s² است.','شتاب منفی نه ممیز هشت متر بر مجذور ثانیه است.'],['سرعت ۵ km/h است.','سرعت پنج کیلومتر بر ساعت است.'],['غلظت ۰٫۵ mol/L است.','غلظت صفر ممیز پنج مول بر لیتر است.'],['دمای −۵°C است.','دمای منفی پنج درجه سلسیوس است.'],['غلظت ۱۰۰۰ mg/L است.','غلظت یک هزار میلی گرم بر لیتر است.']])assert.equal(speechText(input),expected);
});

test('new spoken turn waits for canceled voice lease, does not overlap or retry GPU',async()=>{
 let active=0,peak=0,calls=0,started;const began=new Promise(r=>started=r);
 const provider=async(url,opt)=>{
  if(url.includes('openrouter'))return fake(url,opt);
  calls++;active++;peak=Math.max(peak,active);
  if(calls===1){started();try{await new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>setTimeout(()=>reject(Error('aborted')),100),{once:true}));}finally{active--;}}
  active--;return new Response(wav(),{headers:{'content-type':'audio/wav'}});
 };
 const app=createServer({env,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const question={question:'تبخیر چیست؟',topic:'physics',voice:true};
  await(await post(url,'/api/chat',question,c)).text();const first=post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},c);await began;
  await(await post(url,'/api/chat',question,c)).text();const second=await post(url,'/api/synthesize',{text:'تبخیر یعنی تبدیل آب به بخار.'},c);assert.equal(second.status,200);assert.equal((await first).status,409);assert.equal(calls,2);assert.equal(peak,1);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});


test('actual expressive trial rejects inaccurate AI word before speech and avoids a paraphrased duplicate',async()=>{
 let calls=0;const bad='آب در یک کاسه در دمای اتاق به تدریج کم می‌شود چون جزيئات آب از سطح به هوا بخار می‌شوند.';const provider=async()=>{calls++;let text=calls===1?'تبخیر تبدیل مایع به بخار از سطح مایع است، حتی در دمای کمتر از نقطه جوش.':bad;return new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:text}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});};
 const app=createServer({env:localEnv,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const ask=async q=>captureSSE(await(await post(url,'/api/chat',{question:q,topic:'physics',voice:true},c)).text());
 let a=await ask('تبخیر یعنی تبدیل آب به بخار و');assert.equal(a.at(-1).data.mode,'online');
 a=await ask('آفرین حالا خودت با یه مثال توضیح بده');assert.equal(a.at(-1).data.mode,'local');assert.match(JSON.stringify(a),/لباس خیس/);assert.doesNotMatch(JSON.stringify(a),/جزيئات/);
 a=await ask('آفرین حالا خودت با یه مثال توضیح بده');assert.equal(a.at(-1).data.mode,'local');assert.match(JSON.stringify(a),/بشقاب باز/);assert.equal(calls,2);
 const oldAudio=await post(url,'/api/synthesize',{text:bad},c);assert.equal(oldAudio.status,403);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('local example selection excludes paraphrases of already used evaporation example',()=>{
 const {localAnswer}=require('./server/local-answer.cjs');const h=[{role:'user',content:'تبخیر چیست؟'},{role:'assistant',content:'آب از سطح به بخار تبدیل می شود.'},{role:'user',content:'یه مثال بزن'},{role:'assistant',content:'آب در یک کاسه در دمای اتاق به تدریج بخار می‌شود.'}];
 const a=localAnswer('یه مثال دیگه بزن',h,true);assert.match(a.text,/لباس خیس/);assert.doesNotMatch(a.text,/کاسه|بشقاب/);
});


test('safe conversational synonym is limited to voice education and never alters quoted text',()=>{
 const {preferSpokenVocabulary:p}=require('./server/spoken-vocabulary.cjs');const ctx={question:'تبخیر چیست؟',voice:true,language:'Persian',educational:true};
 for(const source of ['آب به تدریج بخار می‌شود.','آب به‌تدریج بخار می‌شود.'])assert.equal(p(source,ctx),'آب کم‌کم بخار می‌شود.');
 for(const x of [{...ctx,voice:false},{...ctx,educational:false},{...ctx,question:'به تدریج چگونه تلفظ می‌شود؟'},{...ctx,language:'English'}])assert.equal(p('آب به تدریج بخار می‌شود.',x),'آب به تدریج بخار می‌شود.');
 assert.equal(p('عبارت «به تدریج» را بخوان.',ctx),'عبارت «به تدریج» را بخوان.');
});
test('spoken synonym displayed and authorized identically, not a hidden audio rewrite',async()=>{
 const raw='آب در ظرف باز به تدریج بخار می‌شود.';const provider=async(url,opt)=>url.includes('openrouter')?new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{content:raw}}]})+'\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}}):fake(url,opt);
 const app=createServer({env:localEnv,upstreamFetch:provider});app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const c=u.headers.get('set-cookie').split(';')[0];const r=await post(url,'/api/chat',{question:'تبخیر چیست؟',topic:'physics',voice:true},c);const ev=captureSSE(await r.text());const approved=ev.find(x=>x.event==='delta').data.text;assert.equal(approved,'آب در ظرف باز کم‌کم بخار می‌شود.');assert.equal((await post(url,'/api/synthesize',{text:raw},c)).status,403);assert.equal((await post(url,'/api/synthesize',{text:approved},c)).status,200);
 }finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('private voice readiness is a GET-only authenticated CPU probe and cached without synthesis',async()=>{
 const stage={...env,NOVA_VOICE_PROVIDER:'modal-stage',NOVA_VOICE_ORIGIN:'https://example.modal.run',NOVA_MODAL_PROXY_KEY:'a'.repeat(12),NOVA_MODAL_PROXY_SECRET:'b'.repeat(24)};
 let hits=0;const app=createServer({env:stage,upstreamFetch:async(url,opt)=>{hits++;assert.equal(url,'https://example.modal.run/healthz');assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert.equal(opt.headers.authorization,'Bearer '+env.NOVA_VOICE_SHARED_SECRET);assert.equal(opt.headers['Modal-Key'],stage.NOVA_MODAL_PROXY_KEY);return new Response(JSON.stringify({ready:true,voice:'chatterbox-persian'}),{headers:{'content-type':'application/json'}})}});
 app.listen(0,'127.0.0.1');await new Promise(r=>app.once('listening',r));const url='http://127.0.0.1:'+app.address().port;
 try{assert.equal((await fetch(url+'/api/voice/ready')).status,401);assert.equal(hits,0);const a=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const cookie=a.headers.get('set-cookie').split(';')[0];const both=await Promise.all([fetch(url+'/api/voice/ready',{headers:{cookie}}),fetch(url+'/api/voice/ready',{headers:{cookie}})]);for(const r of both)assert.deepEqual(await r.json(),{ready:true,code:'ready'});assert.equal(hits,1);}
 finally{app.closeAllConnections();await new Promise(r=>app.close(r));}
});
test('failed or unauthenticated voice health cannot claim readiness; bounded no retry',async()=>{
 const v=require('./server/voice-worker.js'),cfg={...v.config({...env,NOVA_VOICE_HEALTH_REQUIRED:'true'}),healthUrl:'https://voice.example.com/healthz'};
 for(const [status,body,code] of [[401,{},'voice_auth'],[200,{ready:false,code:'stage_expired'},'stage_expired'],[200,{ready:true,voice:'unexpected'},'voice_unavailable']]){
  let n=0;const result=await v.ready(cfg,{fetcher:async()=>{n++;return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})}});assert.deepEqual(result,{ready:false,code});assert.equal(n,1);
 }
 const result=await v.ready(cfg,{timeout:10,fetcher:(_,o)=>new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))});assert.deepEqual(result,{ready:false,code:'voice_timeout'});
});
test('selective mass vowel hint changes only spoken scientific context',async()=>{
 const{speechText}=await import('./server/voice-speech-text.mjs');assert.equal(speechText('جرم این جسم، دو کیلوگرم است.'),'جِرم این جسم، دو کیلوگرم است.');assert.equal(speechText('جرم کیفری با جرم جسم متفاوت است.'),'جرم کیفری با جِرم جسم متفاوت است.');
});
test('science-only mass hint does not globally replace crime terms',async()=>{const{speechText}=await import('./server/voice-speech-text.mjs');assert.equal(speechText('قانون دوم نیوتن رابطهٔ نیرو، جرم و شتاب را توضیح می‌دهد.'),'قانون دوم نیوتن رابطهٔ نیرو، جِرم و شتاب را توضیح می‌دهد.');assert.equal(speechText('جرم کیفری با شتاب ارتباط ندارد.'),'جرم کیفری با شتاب ارتباط ندارد.');});
test('durable quota exhausted is exposed as finite typed voice error without retry',async()=>{
 const v=require('./server/voice-worker.js'),cfg=v.config(env);let hits=0;
 await assert.rejects(v.synthesize(cfg,'سلام',{fetcher:async()=>{hits++;return new Response(JSON.stringify({error:'voice_budget_exhausted'}),{status:429,headers:{'content-type':'application/json'}})}}),e=>e.status===429&&e.voiceCode==='voice_budget_exhausted');assert.equal(hits,1);
});
test('failed durable quota check cannot be bypassed via readiness',async()=>{
 const v=require('./server/voice-worker.js'),cfg={...v.config(env),healthUrl:'https://voice.example.com/healthz'};let hits=0;
 for(const code of ['voice_budget_exhausted','voice_budget_unavailable']){const result=await v.ready(cfg,{fetcher:async()=>{hits++;return new Response(JSON.stringify({ready:false,voice:'chatterbox-persian',code}),{headers:{'content-type':'application/json'}})}});assert.deepEqual(result,{ready:false,code});}assert.equal(hits,2);
});

test('readiness deadlines are provider-specific; HTTP quota and authentication failures are permanent', async()=>{
 const v=require('./server/voice-worker.js');
 const portable=v.config({...env,NOVA_VOICE_HEALTH_REQUIRED:'true'}),modal=v.config({...env,NOVA_VOICE_PROVIDER:'modal-stage',NOVA_VOICE_ORIGIN:'https://example.modal.run',NOVA_MODAL_PROXY_KEY:'a'.repeat(12),NOVA_MODAL_PROXY_SECRET:'b'.repeat(24)});
 assert.equal(portable.healthTimeout,3000);assert.equal(modal.healthTimeout,9000);
 for(const [status,body,code] of [[429,{error:'voice_budget_exhausted'},'voice_budget_exhausted'],[503,{error:'voice_budget_unavailable'},'voice_budget_unavailable'],[429,{},'voice_busy'],[401,{},'voice_auth']]){
  let calls=0;assert.deepEqual(await v.ready(modal,{fetcher:async()=>{calls++;return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})}}),{ready:false,code});assert.equal(calls,1);
 }
 const waitAbort=(_,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 const start=performance.now();assert.deepEqual(await v.ready(portable,{timeout:9000,fetcher:waitAbort}),{ready:false,code:'voice_timeout'});
 const elapsed=performance.now()-start;assert.ok(elapsed>=2900&&elapsed<4500);
});

test('voice prompt requests coherent multi-sentence explanation rather than one fragment when learner asks for detail',async()=>withServer(env,async url=>{
 requests=[];const u=await post(url,'/api/unlock',{code:env.NOVA_DEMO_ACCESS_CODE});const cookie=u.headers.get('set-cookie').split(';')[0];
 const r=await post(url,'/api/chat',{question:'تبخیر را کامل و مرحله به مرحله توضیح بده.',topic:'general',voice:true},cookie);assert.equal(r.status,200);await r.text();
 const body=JSON.parse(requests.find(x=>x.url.includes('openrouter')).opt.body);const prompt=body.messages[0].content;
 assert.match(prompt,/three to five coherent complete sentences/);assert.match(prompt,/Continue the explanation across later turns/);assert.match(prompt,/Do not sacrifice scientific accuracy/);assert.equal(body.provider.max_price.request,0);
}));
