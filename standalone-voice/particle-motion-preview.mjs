import {writeFile,unlink,mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const fixture='wave-preview-fixture.html';
const markup=`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module">
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{AudioLines,Globe2,RefreshCw}from'lucide-react';import{NovaVoiceControls}from'/src/voice-controls.tsx';import'/src/ui.css';
function Demo(){const[state,set]=useState({phase:'listening',level:0});window.setMotion=(phase,level)=>set({phase,level});return React.createElement('main',{className:'app'},React.createElement('header',null,React.createElement('div',{className:'brand'},React.createElement('div',{className:'brandmark'},React.createElement(AudioLines,{size:22})),React.createElement('div',null,React.createElement('strong',null,'نوا ',React.createElement('span',null,'Nova')),React.createElement('small',null,'دستیار آموزشی'))),React.createElement('div',{className:'header-actions'},React.createElement('button',{disabled:true},React.createElement(RefreshCw,{size:16}),'گفت‌وگوی جدید'),React.createElement('button',{disabled:true},React.createElement(Globe2,{size:17}),'English'))),React.createElement('section',{className:['idle','stopped','unavailable'].includes(state.phase)?'chat':'chat voice-session'},React.createElement('div',{className:'topic'},React.createElement('button',{'aria-pressed':true,disabled:true},'علوم تجربی')),React.createElement('div',{className:'messages'},React.createElement('article',{className:'msg user'},React.createElement('small',null,'شما'),'چرا لباس خیس خشک می‌شود؟'),React.createElement('article',{className:'msg assistant'},React.createElement('small',null,'نوا'),'آب لباس به صورت بخار وارد هوا می‌شود.')),React.createElement('div',{className:'composer'},React.createElement(NovaVoiceControls,{lang:'fa',hideLanguage:true,setLang:()=>{},configured:true,audioConfigured:true,phase:state.phase,level:state.level,partial:'',spoken:state.phase==='speaking'?'آب لباس به صورت بخار وارد هوا می‌شود.':'',error:'',start:()=>set({phase:'listening',level:0}),stop:()=>set({phase:'stopped',level:0}),interrupt:()=>set({phase:'listening',level:0})}))));}createRoot(document.getElementById('root')).render(React.createElement(Demo));</script></html>`;
await writeFile(fixture,markup);
let server,browser,ctx;
try{
 await mkdir('motion-preview',{recursive:true});
 server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true}});await server.listen();
 browser=await chromium.launch({args:['--no-sandbox']});
 ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,recordVideo:{dir:'motion-preview',size:{width:390,height:844}}});
 const page=await ctx.newPage(),video=page.video(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:4178/'+fixture);await page.waitForFunction(()=>typeof window.setMotion==='function');await page.evaluate(()=>document.fonts.ready);
 const result=await page.evaluate(async()=>{
  const seen=new Set(),began=performance.now();let ticks=0;
  // Controlled test levels, with short natural syllable peaks and phrase gaps. No audio or live user data.
  function speech(t,offsets){return Math.min(.95,offsets.reduce((sum,c,i)=>sum+(.38+(i%3)*.17)*Math.exp(-Math.pow((t-c)/(.09+(i%2)*.025),2)),0))}
  return new Promise(resolve=>{
   function tick(now){
    const t=(now-began)/1000;let phase='listening',level=0;
    if(t<2.6){level=speech(t,[.28,.51,.77,1.05,1.31,1.57,1.94,2.18]);}
    else if(t<4.2)phase='thinking';
    else if(t<5.4)phase='preparing_audio';
    else if(t<9.5){phase='speaking';level=speech(t-5.4,[.17,.43,.70,.96,1.22,1.52,1.85,2.15,2.41,2.72,3.10,3.38,3.62]);}
    else if(t<11){level=speech(t-9.5,[.75,1.03]);}
    seen.add(phase);window.setMotion(phase,level);ticks++;
    if(t<11)requestAnimationFrame(tick);else resolve({phases:[...seen],ticks,elapsed:t});
   }requestAnimationFrame(tick);
  });
 });
 assert.deepEqual(result.phases,['listening','thinking','preparing_audio','speaking']);assert.ok(result.ticks>150);assert.ok(result.elapsed>=11&&result.elapsed<12);assert.deepEqual(errors,[]);
 console.log('rehearsed actual controls, continuous simulated RMS:',JSON.stringify(result));
 await page.waitForTimeout(100);await ctx.close();ctx=null;
 await video.saveAs('motion-preview/nova-motion-capture.webm');
 console.log('Actual Chromium recording captured.');
}finally{await ctx?.close();await browser?.close();await server?.close();await unlink(fixture).catch(()=>{});}
