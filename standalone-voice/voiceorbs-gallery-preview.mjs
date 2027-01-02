import {writeFile,unlink,mkdir,rename} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const fixture='voiceorbs-preview-fixture.html',markup="<!doctype html><html lang=\"fa\" dir=\"rtl\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><div id=\"root\"></div><script type=\"module\">\nimport React,{useState,useRef} from 'react';import{createRoot}from'react-dom/client';\nimport{AudioLines,Globe2,RefreshCw}from'lucide-react';import{NovaVoiceControls}from'/src/voice-controls.tsx';import'/src/ui.css';\nimport{ParticlesOrb}from'/preview-voiceorbs/src/registry/orbe/particles-orb/particles-orb.tsx';\nimport{AuraField}from'/preview-voiceorbs/src/registry/orbe/aura-field/aura-field.tsx';\nimport{GalaxyOrb}from'/preview-voiceorbs/src/registry/orbe/galaxy-orb/galaxy-orb.tsx';\nconst opts={particles:ParticlesOrb,aura:AuraField,galaxy:GalaxyOrb},kind=new URLSearchParams(location.search).get('kind')||'particles',Orb=opts[kind],h=React.createElement;\nconst style=document.createElement('style');style.textContent='.preview-native .nvoice-particle-field{display:none}.open-source-stage{display:flex;align-items:center;justify-content:center;height:clamp(210px,34dvh,310px);margin:0 auto 4px;overflow:visible;pointer-events:none}.preview-native .nvoice-active{padding-top:0}.preview-native .nvoice-active .nvoice-row{gap:9px}.sample-credit{font-size:10px;color:#60776a;text-align:center;margin:3px 0 7px;line-height:1.55}.sample-credit a{color:inherit;text-decoration:none}.source-caption{font-size:11px;color:#60776a;text-align:center;margin:0 0 6px}';document.head.append(style);\nfunction Demo(){const[phase,setPhase]=useState('listening'),levelRef=useRef(0);window.setPreview=(p,level)=>{levelRef.current=(p==='listening'||p==='speaking')?Math.max(0,Math.min(1,level)):0;setPhase(p);};\nconst mapped={loading:'connecting',transcribing:'thinking',preparing_audio:'connecting',unavailable:'error',stopped:'idle'}[phase]||phase;\nconst size=Math.min(innerWidth<600?282:340,Math.round(innerHeight*.38)),active=['listening','thinking','preparing_audio','speaking','transcribing','loading'].includes(phase);\nreturn h('main',{className:'app'},h('header',null,h('div',{className:'brand'},h('div',{className:'brandmark'},h(AudioLines,{size:22})),h('div',null,h('strong',null,'نوا ',h('span',null,'Nova')),h('small',null,'دستیار آموزشی'))),h('div',{className:'header-actions'},h('button',{disabled:true},h(RefreshCw,{size:16}),'گفت‌وگوی جدید'),h('button',{disabled:true},h(Globe2,{size:17}),'English'))),h('section',{className:active?'chat voice-session':'chat'},h('div',{className:'topic'},h('button',{'aria-pressed':true,disabled:true},'علوم تجربی')),h('div',{className:'messages'},h('article',{className:'msg user'},h('small',null,'شما'),'چرا لباس خیس خشک می‌شود؟'),h('article',{className:'msg assistant'},h('small',null,'نوا'),'آب لباس به صورت بخار وارد هوا می‌شود.')),h('div',{className:'composer preview-native'},h('div',{className:'open-source-stage','data-preview-kind':kind},h(Orb,{state:mapped,size,speed:.82,colorFrom:'#078579',colorTo:'#6772cd',levelRef,label:'نمایشگر سطح صوت'})),h(NovaVoiceControls,{lang:'fa',hideLanguage:true,setLang:()=>{},configured:true,audioConfigured:true,phase,level:0,partial:'',spoken:phase==='speaking'?'آب لباس به صورت بخار وارد هوا می‌شود.':'',error:'',start:()=>window.setPreview('listening',0),stop:()=>window.setPreview('stopped',0),interrupt:()=>window.setPreview('listening',0)}),h('p',{className:'sample-credit',dir:'ltr'},'VoiceOrbs · '+kind+' · MIT · controlled preview'))));}\ncreateRoot(document.getElementById('root')).render(h(Demo));</script></html>";
await writeFile(fixture,markup);
let server,browser;
try{
 await mkdir('orb-gallery-output',{recursive:true});await mkdir('orb-gallery-recordings',{recursive:true});
 server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true}});await server.listen();
 browser=await chromium.launch({args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 for(const kind of ['particles','aura','galaxy']){
  for(const [width,height] of [[390,844],[1440,900]]){
   const video=width===390;const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,...(video?{recordVideo:{dir:'orb-gallery-recordings',size:{width,height}}}:{})});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto('http://127.0.0.1:4178/'+fixture+'?kind='+kind);await page.waitForFunction(()=>typeof window.setPreview==='function');await page.evaluate(()=>document.fonts.ready);
   const orb=page.locator('.open-source-stage > [role=img]');
   await orb.waitFor();
   const realCanvas=await orb.locator('canvas').count();console.log(kind+' '+width+' WebGL/canvas elements: '+realCanvas);
   assert.ok(kind==='aura'||realCanvas===1);
   for(const [phase,level] of [['listening',.55],['thinking',0],['preparing_audio',0],['speaking',.72]]){
    await page.evaluate(([p,l])=>window.setPreview(p,l),[phase,level]);await page.waitForTimeout(720);
    const box=await orb.boundingBox(),msg=await page.locator('.messages').boundingBox();
    assert.ok(box.width>=160&&box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height);assert.ok(msg.height>=80);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(width===390||phase==='speaking')await page.screenshot({path:'orb-gallery-output/'+width+'-'+kind+'-'+phase+'.png'});
   }
   if(video){const result=await page.evaluate(async()=>{
    const seen=new Set(),began=performance.now();let ticks=0;
    function speech(t,offsets){return Math.min(.95,offsets.reduce((sum,c,i)=>sum+(.38+(i%3)*.17)*Math.exp(-Math.pow((t-c)/(.09+(i%2)*.025),2)),0))}
    return new Promise(resolve=>{function tick(now){const t=(now-began)/1000;let phase='listening',level=0;
     if(t<1.6){level=speech(t,[.2,.43,.65,.92,1.22]);}else if(t<2.6){phase='thinking';}else if(t<3.4){phase='preparing_audio';}else if(t<6.2){phase='speaking';level=speech(t-3.4,[.18,.43,.68,.94,1.28,1.55,1.84,2.1,2.39]);}
     else level=speech(t-6.2,[.23,.52]);
     seen.add(phase);window.setPreview(phase,level);ticks++;if(t<7.3)requestAnimationFrame(tick);else resolve({phases:[...seen],ticks,elapsed:t});
    }requestAnimationFrame(tick);});
   });assert.deepEqual(result.phases,['listening','thinking','preparing_audio','speaking']);assert.ok(result.ticks>90);console.log(kind+' speech RMS capture: '+JSON.stringify(result));}
   assert.deepEqual(errors,[]);
   const v=page.video();await context.close();if(video)await v.saveAs('orb-gallery-output/390-'+kind+'-motion.webm');
  }
 }
}finally{await browser?.close();await server?.close();await unlink(fixture).catch(()=>{});}
