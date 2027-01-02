import {writeFile,unlink,mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {watchPage} from './browser-diagnostics.mjs';
const fixture='wave-browser-fixture.html';
const markup=`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{AudioLines,Globe2,RefreshCw}from'lucide-react';import{NovaVoiceControls}from'/src/voice-controls.tsx';import'/src/ui.css';
function Demo(){const[state,set]=useState({phase:'listening',level:0});window.setMotion=(phase,level)=>set({phase,level});return React.createElement('main',{className:'app'},React.createElement('header',null,React.createElement('div',{className:'brand'},React.createElement('div',{className:'brandmark'},React.createElement(AudioLines,{size:22})),React.createElement('div',null,React.createElement('strong',null,'نوا ',React.createElement('span',null,'Nova')),React.createElement('small',null,'دستیار آموزشی'))),React.createElement('div',{className:'header-actions'},React.createElement('button',{disabled:true},React.createElement(RefreshCw,{size:16}),'گفت‌وگوی جدید'),React.createElement('button',{disabled:true},React.createElement(Globe2,{size:17}),'English'))),React.createElement('section',{className:['idle','stopped','unavailable'].includes(state.phase)?'chat':'chat voice-session'},React.createElement('div',{className:'topic'},React.createElement('button',{'aria-pressed':true,disabled:true},'علوم تجربی')),React.createElement('div',{className:'messages'},React.createElement('article',{className:'msg user'},React.createElement('small',null,'شما'),'چرا لباس خیس خشک می‌شود؟'),React.createElement('article',{className:'msg assistant'},React.createElement('small',null,'نوا'),'آب لباس به صورت بخار وارد هوا می‌شود.')),React.createElement('div',{className:'composer'},React.createElement(NovaVoiceControls,{lang:'fa',hideLanguage:true,setLang:()=>{},configured:true,audioConfigured:true,phase:state.phase,level:state.level,partial:state.phase==='transcribing'?'اگر دمای محیط بیشتر شود، سرعت تبخیر آب چه تغییری می‌کند؟':'',spoken:state.phase==='speaking'?'آب لباس به صورت بخار وارد هوا می‌شود.':'',error:'',start:()=>set({phase:'listening',level:0}),stop:()=>set({phase:'stopped',level:0}),interrupt:()=>set({phase:'listening',level:0})}))));}createRoot(document.getElementById('root')).render(React.createElement(Demo));</script></html>`;
await writeFile(fixture,markup);
let server,browser,currentPage,currentContext='startup';const diagnostics=[];
try{
 server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true}});await server.listen();
 browser=await chromium.launch({args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 await mkdir('wave-test-screens',{recursive:true});
 for(const [width,height] of [[360,640],[360,780],[390,844],[768,1024],[844,390],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  currentPage=page;currentContext=width+'x'+height+' fixture';const guard=watchPage(page,currentContext,diagnostics);
  await guard.run(()=>page.goto('http://127.0.0.1:4178/'+fixture));await guard.run(()=>page.waitForFunction(()=>typeof window.setMotion==='function',undefined,{timeout:12000}));
  const field=page.locator('.nvoice-particle-field'),canvas=field.locator('canvas'),orb=field.locator('[role=img]');await guard.run(()=>canvas.waitFor({timeout:12000}));
  const colored=async()=>{const shot=await field.screenshot();return page.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,c.width,c.height).data;let count=0;for(let i=0;i<a.length;i+=4){if(Math.max(a[i],a[i+1],a[i+2])-Math.min(a[i],a[i+1],a[i+2])>12)count++;}return {count,area:c.width*c.height};},shot.toString('base64'));};
  for(const phase of ['loading','listening','transcribing','thinking','preparing_audio','speaking','idle','unavailable']){
   await page.evaluate(ph=>window.setMotion(ph,.8),phase);
   await guard.run(()=>page.waitForFunction(ph=>document.querySelector('.nvoice-particle-field')?.dataset.motionPhase===ph,phase,{timeout:12000}));
   await page.waitForTimeout(800);
   const px=await colored();assert.ok(px.count>Math.max(14,px.area*.012),`${width} ${phase} visual nonblank ${JSON.stringify(px)}`);console.log('AURA VISIBLE',width,phase,JSON.stringify(px));
   const box=await canvas.boundingBox(),row=await page.locator('.nvoice-row').boundingBox();
   assert.ok(box.width>=45&&box.height>=45&&box.x>=0&&box.x+box.width<=width); if(!['idle','unavailable','stopped'].includes(phase))assert.ok(box.width>=(height<520?95:125));
   assert.ok(box.y>=0&&box.y+box.height<=height); if(!['idle','unavailable','stopped'].includes(phase)){assert.ok(box.height>=(height<520?95:140)&&box.y+box.height<=row.y+2);const msg=await page.locator('.messages').boundingBox();assert.ok(msg.height>=(height<520?42:90)&&msg.y>=row.y+row.height); const label=page.locator('.nvoice-ident strong');assert.ok(await label.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16&&e.scrollWidth<=e.clientWidth+1)); const controls=await page.locator('.nvoice-stop').boundingBox();assert.ok(controls.width>=44&&controls.height>=44);assert.equal(await field.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if([390,1440].includes(width))await page.screenshot({path:'wave-test-screens/'+width+'-'+phase+'.png'});
  }
  await page.evaluate(()=>window.setMotion('speaking',0));await page.waitForTimeout(500);
  const radius=()=>orb.evaluate(e=>Number(e.dataset.auraRadius));
  const quiet=await radius();await page.evaluate(()=>window.setMotion('speaking',1));await page.waitForTimeout(300);
  const loud=await radius();assert.ok(loud>quiet+.07,`actual shader radius: ${quiet}→${loud}`);const loudPx=await colored();assert.ok(loudPx.count>20);
  await page.evaluate(()=>window.setMotion('speaking',0));await page.waitForTimeout(1250);assert.ok(await radius()<loud-.05);
  console.log('actual shader radius: '+quiet+'→'+loud+'; energy release pass');
  await page.getByRole('button',{name:'توقف پاسخ صوتی'}).click();await page.waitForFunction(()=>document.querySelector('.nvoice')?.dataset.phase==='listening');
  await page.getByRole('button',{name:'پایان گفت‌وگو'}).click();await page.waitForFunction(()=>document.querySelector('.nvoice')?.dataset.phase==='stopped');
  await page.waitForTimeout(1900);const still=await orb.evaluate(e=>Number(e.dataset.auraFrames));await page.waitForTimeout(220);assert.equal(still,await orb.evaluate(e=>Number(e.dataset.auraFrames)));
  await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).click();
  await page.waitForTimeout(900);const reduced=await orb.evaluate(e=>Number(e.dataset.auraFrames));await page.waitForTimeout(210);assert.equal(reduced,await orb.evaluate(e=>Number(e.dataset.auraFrames)));
  await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForTimeout(250);assert.ok(await orb.evaluate(e=>Number(e.dataset.auraFrames))>reduced);
  guard.assertClean();console.log(width+'x'+height+' actual controls: eight states, responsive, stop, interrupt, reduced motion PASS');
  // Verify the actual app entry point with a controlled authorized server status, never activate GPU or mic.
  await page.route('**/api/status',route=>route.fulfill({json:{chatConfigured:true,onlineConfigured:true,localConfigured:true,voiceConfigured:true,authorized:true}}));
  currentContext=width+'x'+height+' actual app';await guard.run(()=>page.goto('http://127.0.0.1:4178/'));
  await guard.run(()=>page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).waitFor({timeout:12000}));
  await guard.run(()=>page.waitForFunction(()=>!document.querySelector('.nvoice-start')?.disabled,undefined,{timeout:12000}));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).isEnabled());
  assert.ok(await page.locator('.brand').isVisible());
  if([390,1440].includes(width))await page.screenshot({path:'wave-test-screens/'+width+'-actual-idle.png'});
  guard.assertClean();guard.close();await page.close();
 }
 // Controlled source-component motion sequence (same RMS fixture as original Aura reference).
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,recordVideo:{dir:'wave-test-screens',size:{width:390,height:844}}});
 const vid=await ctx.newPage();currentPage=vid;currentContext='390 motion';const vg=watchPage(vid,currentContext,diagnostics);
 await vg.run(()=>vid.goto('http://127.0.0.1:4178/'+fixture));await vg.run(()=>vid.waitForFunction(()=>typeof window.setMotion==='function'));
 const motion=await vid.evaluate(async()=>{const seen=new Set(),began=performance.now();let ticks=0;const startFrames=Number(document.querySelector('[data-aura-frames]')?.dataset.auraFrames??0);const deltas=[];let last=0;
 function speech(t,offsets){return Math.min(.95,offsets.reduce((sum,c,i)=>sum+(.38+(i%3)*.17)*Math.exp(-Math.pow((t-c)/(.09+(i%2)*.025),2)),0))}
 return new Promise(resolve=>{function tick(now){const t=(now-began)/1000;let phase='listening',level=0;if(last)deltas.push(now-last);last=now;
 if(t<1.6){level=speech(t,[.2,.43,.65,.92,1.22]);}else if(t<2.6){phase='thinking';}else if(t<3.4){phase='preparing_audio';}else if(t<6.2){phase='speaking';level=speech(t-3.4,[.18,.43,.68,.94,1.28,1.55,1.84,2.1,2.39]);}else level=speech(t-6.2,[.23,.52]);
 seen.add(phase);window.setMotion(phase,level);ticks++;if(t<7.3)requestAnimationFrame(tick);else{deltas.sort((a,b)=>a-b);resolve({phases:[...seen],ticks,elapsed:t,rendererFrames:Number(document.querySelector('[data-aura-frames]')?.dataset.auraFrames??0)-startFrames,p95:deltas[Math.floor(deltas.length*.95)]});}}requestAnimationFrame(tick);});});
 assert.deepEqual(motion.phases,['listening','thinking','preparing_audio','speaking']);assert.ok(motion.rendererFrames>90);console.log('AURA motion',JSON.stringify(motion));await writeFile('wave-test-screens/aura-motion-metrics.json',JSON.stringify(motion,null,2));
 vg.assertClean();vg.close();const recording=vid.video();await ctx.close();await recording.saveAs('wave-test-screens/390-aura-motion.webm');
 const fp=await browser.newPage({viewport:{width:390,height:844}});currentPage=fp;currentContext='WebGL fallback';await fp.addInitScript(()=>{const orig=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return t==='webgl'||t==='webgl2'?null:orig.call(this,t,...a);};});await fp.goto('http://127.0.0.1:4178/'+fixture);await fp.waitForFunction(()=>document.querySelector('.nvoice-particle-field [role=img]')&&!document.querySelector('.nvoice-particle-field canvas'));assert.ok(await fp.getByRole('button',{name:'پایان گفت‌وگو'}).isEnabled());await fp.screenshot({path:'wave-test-screens/390-fallback.png'});await fp.close();
 await writeFile('wave-test-screens/browser-diagnostics.json',JSON.stringify({result:'pass',errors:diagnostics},null,2));
}catch(e){
 await mkdir('wave-test-screens',{recursive:true});
 await writeFile('wave-test-screens/browser-diagnostics.json',JSON.stringify({result:'failed',context:currentContext,error:String(e).slice(0,1000),errors:diagnostics},null,2));
 if(currentPage&&!currentPage.isClosed())await currentPage.screenshot({path:'wave-test-screens/failure.png',timeout:3000}).catch(()=>{});
 throw e;
}finally{await browser?.close();await server?.close();await unlink(fixture).catch(()=>{});}
