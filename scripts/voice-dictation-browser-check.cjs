/* Isolated browser QA: real Vosk assets + controlled transcripts for UI edge cases. */
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..'),out=process.env.NOVA_VOICE_QA_OUTPUT||path.join(require('node:os').tmpdir(),'nova-voice-dictation-qa');
const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS||'/tmp/nova-browser/node_modules','playwright-core'));
const {openStore}=require(root+'/backend/lib/platform/store'),{start}=require(root+'/backend/product-server'),{startPortal}=require(root+'/scripts/portal-server.cjs');
(async()=>{let browser,portal,app;const metrics={};
try{
 const store=await openStore({filename:':memory:',url:''});app=await start({port:0,demo:true,store});
 portal=startPortal({role:'teacher',root:root+'/portals/teacher/dist',port:0,upstream:'http://127.0.0.1:'+app.server.address().port});await new Promise(r=>portal.once('listening',r));const url='http://127.0.0.1:'+portal.address().port;process.env.APP_ORIGINS=[process.env.APP_ORIGINS,url].filter(Boolean).join(',');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const context=await browser.newContext({permissions:['microphone'],viewport:{width:1440,height:1000}});await context.request.post(url+'/api/platform/portal/teacher/login',{data:{demoRole:'teacher'},headers:{Origin:url}});
 const base='http://127.0.0.1:'+app.server.address().port;
 const login=await fetch(base+'/api/platform/login',{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify({demoRole:'admin'})});const cookie=login.headers.get('set-cookie').split(';')[0];const users=(await (await fetch(base+'/api/platform/users',{headers:{cookie}})).json()).users;const tid=users.find(u=>u.role==='teacher').id;const cid=require('node:crypto').randomUUID();const setup=await fetch(base+'/api/platform/admin/course-setup',{method:'POST',headers:{cookie,origin:url,'content-type':'application/json'},body:JSON.stringify({id:cid,title:'دوره تست صوتی',revision:0,structureRevision:0,teacherIds:[tid],studentIds:[],settings:{primaryTeacherId:tid},modules:[]})});assert.equal(setup.status,201,await setup.text());

 const page=await context.newPage();page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'/?page=lessons&course='+cid);await page.getByRole('button',{name:'افزودن درس',exact:true}).click();await page.locator('.lesson-studio').waitFor();
 const block=page.locator('.studio-block').filter({has:page.locator('.studio-voice')}).first(),voice=block.locator('.studio-voice'),editor=block.locator('.studio-body-editor');await editor.fill('متن قبلی برای بررسی درج در محل نشانگر.');
 // Actual source engine, including 60 MB split model and real WASM decoding.
 await page.addScriptTag({url:url+'/nova-voice/runtime.js'});await page.addScriptTag({url:url+'/nova-voice/transcribe.js'});
 await page.evaluate(()=>{
   window.downloadRatios=[];
   window.addEventListener('vosk-progress',({detail})=>window.downloadRatios.push(detail.loaded/detail.size));
 });
 const cold=Date.now();
 await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();
 await voice.getByRole('progressbar',{name:'بارگیری مدل فارسی'}).waitFor();
 await voice.getByRole('button',{name:'مکث',exact:true}).waitFor();
 metrics.realModelColdMs=Date.now()-cold;
 assert.ok(await page.evaluate(()=>window.downloadRatios.some(ratio=>ratio>0&&ratio<1)));
 await page.waitForTimeout(1200);
 await voice.getByRole('button',{name:'پایان',exact:true}).click();
 await voice.getByText(/گفتار قابل تشخیص پیدا نشد/).waitFor();
 metrics.realModelWarmMs=await page.evaluate(async()=>{const t=performance.now();await window.prepareVosk();return Math.round(performance.now()-t)});
 metrics.silence=await page.evaluate(async()=>{const bytes=new ArrayBuffer(44+16000*2),v=new DataView(bytes);function txt(o,s){for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))}txt(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);txt(8,'WAVE');txt(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);txt(36,'data');v.setUint32(40,32000,true);const t=performance.now(),text=await window.transcribeWithVosk(new Blob([bytes],{type:'audio/wav'}),()=>{});return {text,ms:Math.round(performance.now()-t)}});assert.equal(metrics.silence.text,'');

 metrics.browserMicrophone=await page.evaluate(async()=>{if(!document.featurePolicy.allowsFeature('microphone'))throw Error('microphone policy blocks teacher');const stream=await navigator.mediaDevices.getUserMedia({audio:true});const tracks=stream.getTracks(),recorder=new MediaRecorder(stream),chunks=[];recorder.ondataavailable=e=>chunks.push(e.data);recorder.start();await new Promise(r=>setTimeout(r,1100));const blob=await new Promise(resolve=>{recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType}));recorder.stop()});tracks.forEach(t=>t.stop());if(!blob.size)throw Error('empty recorded blob');const t=performance.now(),text=await window.transcribeWithVosk(blob,()=>{});return {bytes:blob.size,transcribeMs:Math.round(performance.now()-t),text,tracksReleased:tracks.every(t=>t.readyState==='ended')}});assert.equal(metrics.browserMicrophone.tracksReleased,true);
 console.log('REAL ENGINE',JSON.stringify(metrics));
 // Controlled recognizer output verifies lifecycle independently of language accuracy.
 await page.evaluate(()=>{window.testAudio=new AudioContext();const source=window.testAudio.createOscillator(),dest=window.testAudio.createMediaStreamDestination();source.connect(dest);source.start();navigator.mediaDevices.getUserMedia=async()=>dest.stream.clone();window.testVoice=(partial,finish)=>{window.createVoskSession=async()=>({push:async()=>({partial}),finish,close(){}})};window.testVoice('متن موقت',async()=>({text:'متن گفتاری آزمایشی'}));});
 await editor.evaluate(e=>{e.focus();e.setSelectionRange(8,8)});
 await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await page.waitForTimeout(500);console.log('VOICE START',await voice.textContent());await voice.locator('[aria-label="مدت دریافت صدا"]').waitFor();await voice.getByRole('button',{name:'مکث',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.studio-voice').closest('.studio-block').querySelector('.studio-body-editor').value.includes('متن موقت'));
 await page.waitForTimeout(1200);await voice.getByRole('button',{name:'مکث',exact:true}).click();await page.waitForTimeout(200);const paused=await voice.locator('time').textContent();await page.waitForTimeout(1200);assert.equal(await voice.locator('time').textContent(),paused);assert.equal(await editor.getAttribute('readonly'),'');
 await page.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}).first().click();await page.locator('.studio-notice').filter({hasText:'ابتدا ضبط، تایپ صوتی یا افزودن صدای جدید را پایان دهید.'}).waitFor();
 await voice.getByRole('button',{name:'ادامه',exact:true}).click();await page.waitForTimeout(1100);assert.notEqual(await voice.locator('time').textContent(),paused);
 fs.mkdirSync(out,{recursive:true});await block.screenshot({path:path.join(out,'recording.png')});
 const t=Date.now();await voice.getByRole('button',{name:'پایان',exact:true}).click();await voice.locator('button').filter({hasText:'تایپ صوتی'}).waitFor();metrics.controlledInsertMs=Date.now()-t;
 assert.equal(await editor.inputValue(),'متن قبلی متن گفتاری آزمایشی برای بررسی درج در محل نشانگر.');assert.equal(await editor.getAttribute('readonly'),null);
 // Repeated sessions, blank recognition, cancellation while processing, microphone denial.
 await page.evaluate(()=>{window.testVoice('',async()=>({}))});await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByRole('button',{name:'پایان',exact:true}).click();await voice.getByText(/گفتار قابل تشخیص پیدا نشد/).waitFor();const before=await editor.inputValue();
 await page.evaluate(()=>{window.testVoice('متن ناتمام',()=>new Promise(r=>window.resolveVoice=r))});await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByRole('button',{name:'پایان',exact:true}).click();await voice.getByText('تبدیل به متن',{exact:true}).waitFor();await voice.getByRole('button',{name:'لغو تایپ صوتی'}).click();await page.evaluate(()=>window.resolveVoice?.({text:'نباید درج شود'}));await page.waitForTimeout(100);assert.equal(await editor.inputValue(),before);
 await page.evaluate(()=>{window.realGetUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}});await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByText(/دسترسی به میکروفون رد شد/).waitFor();assert.equal(await editor.inputValue(),before);
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=window.realGetUserMedia;window.testVoice('موقت',async()=>({text:'ادامه'}))});
 for(const width of [320,390,820,1440]){await page.setViewportSize({width,height:950});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width+1,'page overflow '+width);await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByRole('button',{name:'مکث',exact:true}).waitFor();assert.ok(await voice.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'voice overflow '+width);if(width===390)await block.screenshot({path:path.join(out,'mobile.png')});await voice.getByRole('button',{name:'لغو تایپ صوتی'}).click();}

 // A late permission grant after cancellation must immediately stop its stream.
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=()=>new Promise(r=>window.resolveMic=r)});await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByText('اجازه میکروفون',{exact:true}).waitFor();await voice.getByRole('button',{name:'لغو تایپ صوتی'}).click();await page.evaluate(()=>{const d=window.testAudio.createMediaStreamDestination();window.lateStream=d.stream;window.resolveMic(d.stream)});await page.waitForTimeout(100);assert.ok(await page.evaluate(()=>window.lateStream.getTracks().every(t=>t.readyState==='ended')));
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=window.realGetUserMedia;window.testVoice('موقت',async()=>({text:'ادامه'}))});
 // New session continues after the inserted words, instead of reversing their order.
 await editor.evaluate(e=>{e.focus();e.setSelectionRange(e.value.length,e.value.length)});await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByRole('button',{name:'پایان',exact:true}).click();await voice.locator('button').filter({hasText:'تایپ صوتی'}).waitFor();await page.waitForTimeout(50);assert.equal(await editor.evaluate(e=>e.selectionStart), (await editor.inputValue()).length);
 // Automatic 60-second limit, with a controlled browser clock.
 await page.clock.install();await voice.getByRole('button',{name:'تایپ صوتی',exact:true}).click();await voice.getByRole('button',{name:'مکث',exact:true}).waitFor();await page.clock.fastForward(61000);await voice.locator('button').filter({hasText:'تایپ صوتی'}).waitFor();await page.clock.resume();
 // Save through the actual builder/API and verify persisted dictated body.
 for(const b of await page.locator('.studio-block').filter({has:page.getByText('ویدیو آموزشی',{exact:true})}).getByRole('button',{name:/حذف/}).all())await b.click();await page.getByLabel('تأیید مشاهده ویدیو',{exact:true}).uncheck();const expected=await editor.inputValue();const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/courses/'+cid+'/lessons'));await page.getByRole('button',{name:'ذخیره پیش‌نویس',exact:true}).first().click();const res=await saved;assert.ok(res.ok(),await res.text());const record=await res.json();const persisted=await (await context.request.get(url+'/api/platform/lessons/'+record.id)).json();assert.ok(persisted.content.blocks.some(b=>b.body===expected));
 assert.deepEqual(errors,[]);metrics.checks='download ring, live microphone and WASM, warm cache, silence, interim text before stop, cursor insertion, pause/resume timer, save guard, repeated sessions, no-speech, cancellation, permission denial, 320/390/820/1440 layouts, late permission cleanup, continued cursor, automatic 60s cap, saved draft round-trip';fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(metrics,null,2));console.log('PASS',JSON.stringify(metrics));
}finally{await browser?.close();portal?.close();app?.server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
