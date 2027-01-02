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
 browser=await chromium.launch({args:['--no-sandbox']});
 await mkdir('wave-test-screens',{recursive:true});
 for(const [width,height] of [[360,640],[360,780],[390,844],[768,1024],[844,390],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  currentPage=page;currentContext=width+'x'+height+' fixture';const guard=watchPage(page,currentContext,diagnostics);
  await guard.run(()=>page.goto('http://127.0.0.1:4178/'+fixture));await guard.run(()=>page.waitForFunction(()=>typeof window.setMotion==='function',undefined,{timeout:12000}));
  const field=page.locator('.nvoice-particle-field'),canvas=field.locator('canvas');
  for(const phase of ['loading','listening','transcribing','thinking','preparing_audio','speaking','idle','unavailable']){
   await page.evaluate(ph=>window.setMotion(ph,.8),phase);
   await guard.run(()=>page.waitForFunction(ph=>document.querySelector('.nvoice-particle-field')?.dataset.motionPhase===ph,phase,{timeout:12000}));
   await page.waitForTimeout(800);
   const box=await canvas.boundingBox(),row=await page.locator('.nvoice-row').boundingBox();
   assert.ok(box.width>=45&&box.height>=45&&box.x>=0&&box.x+box.width<=width); if(!['idle','unavailable','stopped'].includes(phase))assert.ok(box.width>180);
   assert.ok(box.y>=0&&box.y+box.height<=height); if(!['idle','unavailable','stopped'].includes(phase)){assert.ok(box.height>=(height<520?95:140)&&box.y+box.height<=row.y+2);const msg=await page.locator('.messages').boundingBox();assert.ok(msg.height>=(height<520?42:90)&&msg.y>=row.y+row.height); const label=page.locator('.nvoice-ident strong');assert.ok(await label.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16&&e.scrollWidth<=e.clientWidth+1)); const controls=await page.locator('.nvoice-stop').boundingBox();assert.ok(controls.width>=44&&controls.height>=44);assert.equal(await field.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if([390,1440].includes(width))await page.screenshot({path:'wave-test-screens/'+width+'-'+phase+'.png'});
  }
  await page.evaluate(()=>window.setMotion('speaking',0));await page.waitForTimeout(500);
  const extent=()=>canvas.evaluate(c=>{const ctx=c.getContext('2d'),{data}=ctx.getImageData(0,0,c.width,c.height);let lo=c.height,hi=0;for(let y=0;y<c.height;y++){for(let x=0;x<c.width;x++){if(data[(y*c.width+x)*4+3]>50){lo=Math.min(lo,y);hi=Math.max(hi,y);break;}}}return hi-lo;});
  const quiet=await extent();await page.evaluate(()=>window.setMotion('speaking',1));await page.waitForTimeout(135);
  const loud=await extent();assert.ok(loud>quiet*1.6,`audio onset: ${quiet}→${loud}`);
  await page.evaluate(()=>window.setMotion('speaking',0));await page.waitForTimeout(450);assert.ok(await extent()<loud*.75);
  console.log('measured canvas extent: '+quiet+'→'+loud+'px within 135ms before release');
  await page.getByRole('button',{name:'توقف پاسخ صوتی'}).click();await page.waitForFunction(()=>document.querySelector('.nvoice')?.dataset.phase==='listening');
  await page.getByRole('button',{name:'پایان گفت‌وگو'}).click();await page.waitForFunction(()=>document.querySelector('.nvoice')?.dataset.phase==='stopped');
  await page.waitForTimeout(160);const still=await canvas.evaluate(c=>c.toDataURL());await page.waitForTimeout(220);assert.equal(still,await canvas.evaluate(c=>c.toDataURL()));
  await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).click();
  await page.waitForTimeout(180);const reduced=await canvas.evaluate(c=>c.toDataURL());await page.waitForTimeout(210);assert.equal(reduced,await canvas.evaluate(c=>c.toDataURL()));
  await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForTimeout(250);assert.notEqual(reduced,await canvas.evaluate(c=>c.toDataURL()));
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
 // Test-only visual alternatives: rendered with the same actual controls and CSS, no production switch.
 for(const [width,height] of [[390,844],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  currentPage=page;currentContext=width+'x'+height+' alternative';const guard=watchPage(page,currentContext,diagnostics);
  await guard.run(()=>page.goto('http://127.0.0.1:4178/'+fixture));await guard.run(()=>page.waitForFunction(()=>typeof window.setMotion==='function',undefined,{timeout:12000}));
  const alternatives=[
   ['A-white-stage',''],
   ['B-quiet-dock','.nvoice-active .nvoice-particle-field{height:clamp(125px,20dvh,190px);width:min(100%,440px);margin-bottom:0}.nvoice-active .nvoice-row{gap:7px}.nvoice-active .nvoice-ident strong{font-size:17px}.nvoice-active .nvoice-transcript,.nvoice-active .nvoice-spoken{margin-top:5px}.voice-session .messages{padding-top:10px}'],
   ['C-presentation-focus','.nvoice-active .nvoice-particle-field{height:clamp(210px,40dvh,365px);width:min(100%,640px)}.nvoice-active .nvoice-ident strong{font-size:clamp(20px,2.4vw,25px)}.nvoice-active .nvoice-spoken{font-size:16px;line-height:1.75;max-height:90px}.voice-session .messages{padding-top:12px}']
  ];
  for(const [name,css] of alternatives){
   await page.evaluate(()=>document.querySelector('#alternative-style')?.remove());
   await page.evaluate(css=>{const el=document.createElement('style');el.id='alternative-style';el.textContent=css;document.head.append(el);},css);
   await page.evaluate(()=>window.setMotion('speaking',.68));
   await page.waitForTimeout(650);
   const canvas=await page.locator('.nvoice-particle-field').boundingBox(),history=await page.locator('.messages').boundingBox();
   assert.ok(canvas.y>=0&&canvas.y+canvas.height<=height);
   assert.ok(history.y>=canvas.y+canvas.height&&history.height>=90);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:'wave-test-screens/'+width+'-'+name+'.png'});
  }
  guard.assertClean();guard.close();await page.close();
 }
 await writeFile('wave-test-screens/browser-diagnostics.json',JSON.stringify({result:'pass',errors:diagnostics},null,2));
}catch(e){
 await mkdir('wave-test-screens',{recursive:true});
 await writeFile('wave-test-screens/browser-diagnostics.json',JSON.stringify({result:'failed',context:currentContext,error:String(e).slice(0,1000),errors:diagnostics},null,2));
 if(currentPage&&!currentPage.isClosed())await currentPage.screenshot({path:'wave-test-screens/failure.png',timeout:3000}).catch(()=>{});
 throw e;
}finally{await browser?.close();await server?.close();await unlink(fixture).catch(()=>{});}
