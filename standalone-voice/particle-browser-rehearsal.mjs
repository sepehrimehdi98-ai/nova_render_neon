import {writeFile,unlink,mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const fixture='wave-browser-fixture.html';
const markup=`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{AudioLines,Globe2,RefreshCw}from'lucide-react';import{NovaVoiceControls}from'/src/voice-controls.tsx';import'/src/ui.css';
function Demo(){const[state,set]=useState({phase:'listening',level:0});window.setMotion=(phase,level)=>set({phase,level});return React.createElement('main',{className:'app'},React.createElement('header',null,React.createElement('div',{className:'brand'},React.createElement('div',{className:'brandmark'},React.createElement(AudioLines,{size:22})),React.createElement('div',null,React.createElement('strong',null,'نوا ',React.createElement('span',null,'Nova')),React.createElement('small',null,'دستیار آموزشی'))),React.createElement('div',{className:'header-actions'},React.createElement('button',{disabled:true},React.createElement(RefreshCw,{size:16}),'گفت‌وگوی جدید'),React.createElement('button',{disabled:true},React.createElement(Globe2,{size:17}),'English'))),React.createElement('section',{className:['idle','stopped','unavailable'].includes(state.phase)?'chat':'chat voice-session'},React.createElement('div',{className:'topic'},React.createElement('button',{'aria-pressed':true,disabled:true},'علوم تجربی')),React.createElement('div',{className:'messages'},React.createElement('article',{className:'msg user'},React.createElement('small',null,'شما'),'چرا لباس خیس خشک می‌شود؟'),React.createElement('article',{className:'msg assistant'},React.createElement('small',null,'نوا'),'آب لباس به صورت بخار وارد هوا می‌شود.')),React.createElement('div',{className:'composer'},React.createElement(NovaVoiceControls,{lang:'fa',hideLanguage:true,setLang:()=>{},configured:true,audioConfigured:true,phase:state.phase,level:state.level,partial:state.phase==='transcribing'?'اگر دمای محیط بیشتر شود، سرعت تبخیر آب چه تغییری می‌کند؟':'',spoken:state.phase==='speaking'?'آب لباس به صورت بخار وارد هوا می‌شود.':'',error:'',start:()=>set({phase:'listening',level:0}),stop:()=>set({phase:'stopped',level:0}),interrupt:()=>set({phase:'listening',level:0})}))));}createRoot(document.getElementById('root')).render(React.createElement(Demo));</script></html>`;
await writeFile(fixture,markup);
let server,browser;
try{
 server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true}});await server.listen();
 browser=await chromium.launch({args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 await mkdir('wave-test-screens',{recursive:true});
 for(const [width,height] of [[360,640],[360,780],[390,844],[768,1024],[844,390],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:4178/'+fixture);await page.waitForFunction(()=>typeof window.setMotion==='function');
  const field=page.locator('.nvoice-particle-field'),canvas=field.locator('canvas');
  await field.waitFor(); await page.waitForFunction(()=>document.querySelector('.nvoice-particle-field')?.dataset.renderer==='aurora');
  const pixels=()=>canvas.evaluate(c=>{const{data}=c.getContext('2d').getImageData(0,0,c.width,c.height);let n=0,center=0;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;let r=data[i],g=data[i+1],b=data[i+2];if(data[i+3]>35&&Math.max(r,g,b)-Math.min(r,g,b)>15){n++;if(x>c.width*.25&&x<c.width*.75&&y>c.height*.25&&y<c.height*.75)center++;}}return {n,center,area:c.width*c.height};});
  const intensity=()=>field.evaluate(e=>Number(e.dataset.auroraIntensity));
  for(const phase of ['loading','listening','transcribing','thinking','preparing_audio','speaking','idle','unavailable']){
   await page.evaluate(ph=>window.setMotion(ph,.8),phase);
   await page.waitForFunction(ph=>document.querySelector('.nvoice-particle-field')?.dataset.motionPhase===ph,phase);
   await page.waitForTimeout(800);
   const color=await pixels();assert.ok(color.n>color.area*.025&&color.center>30,`${phase}: actual shader nonblank ${JSON.stringify(color)}`);console.log(width,phase,JSON.stringify(color));
   const visibleImage=await field.screenshot();const vp=await page.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const px=ctx.getImageData(0,0,c.width,c.height).data;let colored=0;for(let i=0;i<px.length;i+=4){if(Math.max(px[i],px[i+1],px[i+2])-Math.min(px[i],px[i+1],px[i+2])>12)colored++;}return {colored,area:c.width*c.height};},visibleImage.toString('base64'));assert.ok(vp.colored>Math.max(12,vp.area*.012),phase+' visible pixels '+JSON.stringify(vp));
   const box=await canvas.boundingBox(),row=await page.locator('.nvoice-row').boundingBox();
   assert.ok(box.width>=45&&box.height>=45&&box.x>=0&&box.x+box.width<=width); if(!['idle','unavailable','stopped'].includes(phase))assert.ok(box.width>180);
   assert.ok(box.y>=0&&box.y+box.height<=height); if(!['idle','unavailable','stopped'].includes(phase)){assert.ok(box.height>=(height<520?95:140)&&box.y+box.height<=row.y+2);const msg=await page.locator('.messages').boundingBox();assert.ok(msg.height>=(height<520?42:90)&&msg.y>=row.y+row.height); const label=page.locator('.nvoice-ident strong');assert.ok(await label.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16&&e.scrollWidth<=e.clientWidth+1)); const controls=await page.locator('.nvoice-stop').boundingBox();assert.ok(controls.width>=44&&controls.height>=44);assert.equal(await field.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if([390,1440].includes(width))await page.screenshot({path:'wave-test-screens/'+width+'-'+phase+'.png'});
  }
  await page.evaluate(()=>window.setMotion('speaking',0));await page.waitForTimeout(500);
  const quiet=await intensity();const quietPixels=await pixels();await page.evaluate(()=>window.setMotion('speaking',1));await page.waitForTimeout(240);
  const loud=await intensity(), loudPixels=await pixels();assert.ok(loud>quiet+.65,`audio onset: ${quiet}→${loud}`);assert.ok(loudPixels.n>loudPixels.area*.025&&loudPixels.center>30);
  await page.evaluate(()=>window.setMotion('speaking',0));await page.waitForTimeout(650);assert.ok(await intensity()<loud-.5);
  console.log('actual shader energy: '+quiet+'→'+loud+'; colored pixels '+quietPixels.n+'→'+loudPixels.n);
  await page.getByRole('button',{name:'توقف پاسخ صوتی'}).click();await page.waitForFunction(()=>document.querySelector('.nvoice')?.dataset.phase==='listening');
  await page.getByRole('button',{name:'پایان گفت‌وگو'}).click();await page.waitForFunction(()=>document.querySelector('.nvoice')?.dataset.phase==='stopped');
  await page.waitForTimeout(160);const still=await canvas.evaluate(c=>c.toDataURL());await page.waitForTimeout(220);assert.equal(still,await canvas.evaluate(c=>c.toDataURL()));
  await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).click();
  await page.waitForTimeout(180);const reduced=await canvas.evaluate(c=>c.toDataURL());await page.waitForTimeout(210);assert.equal(reduced,await canvas.evaluate(c=>c.toDataURL()));
  await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForTimeout(250);assert.notEqual(reduced,await canvas.evaluate(c=>c.toDataURL()));
  assert.deepEqual(errors,[]);console.log(width+'x'+height+' actual controls: eight states, responsive, stop, interrupt, reduced motion PASS');
  // Verify the actual app entry point with a controlled authorized server status, never activate GPU or mic.
  await page.route('**/api/status',route=>route.fulfill({json:{chatConfigured:true,onlineConfigured:true,localConfigured:true,voiceConfigured:true,authorized:true}}));
  await page.goto('http://127.0.0.1:4178/');
  await page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.nvoice-start')?.disabled);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await page.getByRole('button',{name:'شروع گفت‌وگوی صوتی'}).isEnabled());
  assert.ok(await page.locator('.brand').isVisible());
  if([390,1440].includes(width))await page.screenshot({path:'wave-test-screens/'+width+'-actual-idle.png'});
  assert.deepEqual(errors,[]);
  await page.close();
 }
 // No-WebGL browser, actual controls remain usable with graceful static fallback.
 const fp=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});await fp.addInitScript(()=>{const orig=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return t==='webgl2'?null:orig.call(this,t,...a);};});await fp.goto('http://127.0.0.1:4178/'+fixture);await fp.waitForFunction(()=>document.querySelector('.nvoice-particle-field')?.dataset.renderer==='fallback');assert.equal(await fp.locator('.nvoice-particle-field').evaluate(e=>getComputedStyle(e,'::before').display),'block');assert.ok(await fp.getByRole('button',{name:'پایان گفت‌وگو'}).isEnabled());await fp.screenshot({path:'wave-test-screens/390-fallback.png'});await fp.close();
}finally{await browser?.close();await server?.close();await unlink(fixture).catch(()=>{});}
