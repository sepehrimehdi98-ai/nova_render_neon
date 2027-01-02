import {Instance,webgl2Supported} from './vendor/aura-fx/core.js';
import {effects} from './vendor/aura-fx/effects.js';
type Input={phase:string;level:number};
export function auroraTarget({phase,level}:Input){
 const live=phase==='listening'||phase==='speaking';
 const energy=live&&Number.isFinite(level)?Math.max(0,Math.min(1,level)):0;
 const base=phase==='thinking'?.78:phase==='preparing_audio'?.62:phase==='transcribing'||phase==='loading'?.55:live?.58:.46;
 const active=!['idle','stopped','unavailable'].includes(phase);
 return {base,energy,active};
}
export function easeAurora(current:number,target:number,dt:number,attack=48,release=125){
 const ms=Math.max(0,Math.min(100,Number.isFinite(dt)?dt:0));
 return current+(target-current)*(1-Math.exp(-ms/(target>current?attack:release)));
}
export function mountAuroraWave(host:HTMLDivElement,getInput:()=>Input){
 let instance:Instance|null=null,frame=0,last=0,visible=true,disposed=false,playing=false,base=auroraTarget(getInput()).base,energy=0,applied=-1;
 const media=matchMedia('(prefers-reduced-motion: reduce)');
 const fallback=()=>{host.dataset.renderer='fallback';cancelAnimationFrame(frame);frame=0;};
 const supported=()=>host.dataset.renderer==='aurora'&&!host.hasAttribute('data-aura-failed')&&!host.hasAttribute('data-aura-context-lost');
 const apply=(value:number,paused?:boolean)=>{
  if(!instance)return;
  if(Math.abs(value-applied)>.002||paused!==undefined){
   instance.set({intensity:value,...(paused===undefined?{}:{paused})});
   applied=value;host.dataset.auroraIntensity=value.toFixed(3);
  }
 };
 const tick=(now:number)=>{
  frame=0;if(disposed||!playing||!supported())return;
  const target=auroraTarget(getInput()),dt=last?now-last:16;last=now;
  base=easeAurora(base,target.base,dt,170,170);energy=easeAurora(energy,target.energy,dt);
  apply(base+energy*1.55);
  frame=requestAnimationFrame(tick);
 };
 const wake=()=>{
  if(disposed||!instance)return;
  if(host.hasAttribute('data-aura-failed')){fallback();return;}
  const t=auroraTarget(getInput()),next=t.active&&visible&&!document.hidden&&!media.matches&&supported();
  if(!next){cancelAnimationFrame(frame);frame=0;last=0;if(playing||applied===-1||Math.abs(base-t.base)>.002){base=t.base;energy=0;apply(base,true);}playing=false;return;}
  if(!playing){playing=true;last=0;apply(base+energy*1.3,false);}
  if(!frame)frame=requestAnimationFrame(tick);
 };
 let observer:IntersectionObserver|undefined,attrs:MutationObserver|undefined;
 try{
  if(!webgl2Supported())fallback();
  else{
   instance=new Instance(host,'aurora',effects.aurora.glsl,{speed:.75,intensity:base,progress:0,color:'#065b61',color2:'#008c92',color3:'#5143d8',paused:true});
   host.append(instance.canvas);host.dataset.renderer='aurora';
   observer=new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;wake();},{rootMargin:'0px'});observer.observe(host);
   attrs=new MutationObserver(wake);attrs.observe(host,{attributes:true,attributeFilter:['data-aura-failed','data-aura-context-lost']});
   media.addEventListener('change',wake);document.addEventListener('visibilitychange',wake);wake();
  }
 }catch{instance?.destroy();instance?.canvas.remove();instance=null;fallback();}
 return {wake,dispose(){disposed=true;cancelAnimationFrame(frame);observer?.disconnect();attrs?.disconnect();media.removeEventListener('change',wake);document.removeEventListener('visibilitychange',wake);instance?.destroy();instance?.canvas.remove();}};
}
