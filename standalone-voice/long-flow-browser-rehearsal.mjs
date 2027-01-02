import {writeFile,unlink,mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {watchPage} from './browser-diagnostics.mjs';
const fixture='long-flow-controlled-fixture.html';
const markup=`<!doctype html><html lang="fa"><meta charset="utf-8"><title>Controlled voice flow rehearsal</title><body><h1>Controlled fixture · not real Chatterbox audio</h1><button id="run">Start simulated 12-turn conversation</button><pre id="report"></pre><script type="module">
import {VoiceConversation} from '/src/voice-conversation.ts';
import {VoiceTurnManager} from '/src/voice-turn-manager.ts';
import {VoiceInputGate} from '/src/voice-input-gate.ts';
import {playInContext} from '/src/voice-playback.ts';
const check=(condition,message)=>{if(!condition)throw Error(message);};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function makeWav(){
 const samples=4320,b=new ArrayBuffer(44+samples*2),view=new DataView(b);
 const text=(at,s)=>{for(let i=0;i<s.length;i++)view.setUint8(at+i,s.charCodeAt(i));};
 text(0,'RIFF');view.setUint32(4,b.byteLength-8,true);text(8,'WAVEfmt ');view.setUint32(16,16,true);
 view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,24000,true);view.setUint32(28,48000,true);
 view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,samples*2,true);
 for(let i=0;i<samples;i++)view.setInt16(44+i*2,i%8<4?100:-100,true);
 return new Blob([b],{type:'audio/wav'});
}
document.querySelector('#run').onclick=async()=>{
 const ctx=new AudioContext(),gate=new VoiceInputGate();let c,m,report;
 try{
  await ctx.resume();check(ctx.state==='running','virtual browser audio context did not resume');
  let phase='',question='',answer='',pending,synths=0,activePlay=0,maxPlay=0,activeSynth=0,maxSynth=0;
  let currentSpoken='',currentTurn=0;const metrics=[],played=[],notices=[],errors=[],timelines=[];
  const now=()=>performance.now();let turnStart=0;
  c=new VoiceConversation({waitForQuiet:s=>gate.wait(s),playbackSignalsStart:true,
   answer:async function*(q){const id=q.match(/\\d+/)[0];for(let j=1;j<=4;j++){yield{text:'در پاسخ '+id+' نکته آموزشی '+j+' به صورت کامل توضیح داده می‌شود. ',approved:true};await pause(5);}},
   synthesize:async(t,s)=>{activeSynth++;maxSynth=Math.max(maxSynth,activeSynth);synths++;try{await pause(t.includes('نکته آموزشی 1')?40:10);if(s.aborted)throw new DOMException('Canceled','AbortError');if(t.includes('پاسخ 6 نکته آموزشی 2'))throw Error('pronunciation_unverified');return makeWav();}finally{activeSynth--;}},
   play:async(b,s,onStarted)=>{activePlay++;maxPlay=Math.max(maxPlay,activePlay);let startedAt=null,caption='';try{await playInContext(ctx,b,s,undefined,()=>{onStarted?.();startedAt=now();caption=currentSpoken;check(caption&&answer.includes(caption),'spoken span not in displayed answer');played.push(caption);timelines.push({turn:currentTurn,startMs:Math.round(startedAt-turnStart),caption});},sig=>gate.wait(sig));if(startedAt!==null)timelines.at(-1).endedMs=Math.round(now()-turnStart);}
    finally{activePlay--;}},
   phase:p=>phase=p,onAnswer:t=>answer=t,onSpoken:t=>currentSpoken=t,onError:e=>errors.push(e),onAudioError:e=>notices.push(e)});
  const frame=a=>({samples:new Float32Array(1600).fill(a),rate:16000,playing:false,playback:''});
  m=new VoiceTurnManager(async()=>({push:async()=>({partial:question}),finish:async()=>({text:question}),close(){}}),{activity:v=>gate.update(v),partial(){},bargeIn:()=>c.interrupt(),utterance:q=>{pending=c.submit(q)},error:e=>errors.push(e)});
  c.start();
  for(let i=1;i<=12;i++){
   currentTurn=i;question='توضیح کامل سؤال '+i;answer='';pending=undefined;turnStart=now();const before=played.length;
   for(let j=0;j<5;j++)m.push(frame(.08));for(let j=0;j<11;j++)m.push(frame(0));await m.idle();check(!pending,'hesitation prematurely submitted turn '+i);
   for(let j=0;j<4;j++)m.push(frame(.08));for(let j=0;j<20;j++)m.push(frame(0));await m.idle();check(!!pending,'missing final recognition '+i);
   check(await pending,'turn did not finish '+i);check(phase==='listening','did not return to listening '+i);check(answer===Array.from({length:4},(_,j)=>'در پاسخ '+i+' نکته آموزشی '+(j+1)+' به صورت کامل توضیح داده می‌شود. ').join(''),'text was truncated or changed');
   const count=played.length-before;check(count===(i===6?1:4),'wrong audio segment count '+i);
   const item=timelines.find(x=>x.turn===i);metrics.push({turn:i,elapsedMs:Math.round(now()-turnStart),firstAudioMs:item.startMs,played:count});
  }
  check(played.length===45&&synths===46,'lost or duplicate segments');check(new Set(played).size===45,'duplicate speech');check(maxPlay===1&&maxSynth===1,'overlapping requests or playback');check(errors.length===0&&notices.length===1,'wrong failure recovery');
  const gaps=[];for(let i=1;i<timelines.length;i++){const a=timelines[i-1],b=timelines[i];if(a.turn===b.turn){check(b.startMs>=a.endedMs-2,'audio overlapped');gaps.push(Math.max(0,b.startMs-a.endedMs));}}
  report={result:'pass',scope:'real browser WebAudio playback of synthetic non-speech WAV; scripted ASR and approved answer/synthesis fixtures, not Chatterbox',turns:metrics,timelines,maxInterSegmentGapMs:Math.max(...gaps),played:played.length,synths,maxPlay,maxSynth,notices};
 }catch(e){report={result:'failed',error:String(e)};}finally{m?.stop();c?.stop();await ctx.close();document.querySelector('#report').textContent=JSON.stringify(report,null,2);window.longFlowReport=report;}
};
</script></body></html>`;
let browser,server,page;const diagnostics=[];
await writeFile(fixture,markup);
try{
 await mkdir('wave-test-screens',{recursive:true});server=await createServer({server:{host:'127.0.0.1',port:4180,strictPort:true}});await server.listen();browser=await chromium.launch({args:['--no-sandbox']});
 page=await browser.newPage({viewport:{width:1000,height:800}});const guard=watchPage(page,'long controlled flow',diagnostics);
 await guard.run(()=>page.goto('http://127.0.0.1:4180/'+fixture));await guard.run(()=>page.locator('#run').click());await guard.run(()=>page.waitForFunction(()=>window.longFlowReport!==undefined,undefined,{timeout:30000}));
 const report=await page.evaluate(()=>window.longFlowReport);await writeFile('wave-test-screens/long-flow-browser.json',JSON.stringify(report,null,2));await page.screenshot({path:'wave-test-screens/long-flow-browser.png',fullPage:true});
 assert.equal(report.result,'pass',report.error);guard.assertClean();console.log('Real WebAudio fixture:',JSON.stringify({turns:report.turns,maxInterSegmentGapMs:report.maxInterSegmentGapMs,played:report.played,synths:report.synths,maxPlay:report.maxPlay,maxSynth:report.maxSynth}));
}finally{await browser?.close();await server?.close();await unlink(fixture).catch(()=>{});}
