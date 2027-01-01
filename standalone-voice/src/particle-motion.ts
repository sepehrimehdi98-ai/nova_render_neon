/** Pure visual layer. It consumes measured audio levels but never controls the voice session. */
export type MotionInput = {phase:string; level:number};
type Shape = {energy:number; loop:number; direction:number; spread:number; opacity:number};
const clamp = (n:number,min:number,max:number)=>Number.isFinite(n)?Math.max(min,Math.min(max,n)):min;
const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
export function motionTarget({phase,level}:MotionInput):Shape {
  const audio = phase==='listening'||phase==='speaking';
  const energy=audio?Math.pow(clamp(level,0,1),.68):0;
  if(phase==='speaking')return {energy,loop:0,direction:1,spread:.24,opacity:.9};
  if(phase==='listening')return {energy,loop:0,direction:-1,spread:.12,opacity:.74};
  if(phase==='thinking'||phase==='preparing_audio')return {energy:0,loop:phase==='thinking'?.88:.6,direction:1,spread:.2,opacity:.72};
  if(phase==='transcribing'||phase==='loading')return {energy:0,loop:.38,direction:-1,spread:.1,opacity:.48};
  return {energy:0,loop:0,direction:0,spread:.06,opacity:.38};
}
export function easeMotion(previous:Shape,target:Shape,ms:number):Shape {
  const k=1-Math.exp(-clamp(ms,0,250)/140);
  return {energy:mix(previous.energy,target.energy,k),loop:mix(previous.loop,target.loop,k),direction:mix(previous.direction,target.direction,k),spread:mix(previous.spread,target.spread,k),opacity:mix(previous.opacity,target.opacity,k)};
}
export type Particle={x:number;y:number;r:number;alpha:number;color:string};
const colors=['#69e7cd','#9af3df','#8bddff','#a2adff','#c6a9ff','#ffc1a8'];
export function particleFrame(w:number,h:number,t:number,s:Shape):Particle[]{
  const out:Particle[]=[];
  if(w<=0||h<=0)return out;
  const columns=w<360?48:72, lanes=5, center=h*.5;
  for(let col=0;col<columns;col++){
    const u=col/(columns-1), v=(u-.5)*2, envelope=Math.pow(Math.max(0,1-v*v),.64);
    const theta=u*Math.PI*2;
    const wave= Math.sin(v*5.2-t*s.direction*2.7)+.34*Math.sin(v*9.4+t*1.35);
    const amplitude=h*(.042+s.energy*.205)*envelope;
    const xWave=w*(.055+.89*u);
    const xLoop=w*.5+Math.cos(theta+t*.55)*Math.min(w*.33,h*1.02);
    const yLoop=center+Math.sin(theta+t*.55)*h*.29;
    for(let lane=0;lane<lanes;lane++){
      const lateral=(lane-2)/2;
      const twist=Math.sin(v*3.4+t*1.1+lane*.23);
      const yWave=center+amplitude*wave + lateral*h*(.045+s.spread*.2+s.energy*.09)*envelope*(.6+.4*twist);
      const x=mix(xWave,xLoop,s.loop)+lateral*Math.cos(theta)*s.loop*h*.08;
      const y=mix(yWave,yLoop+lateral*h*.064*Math.sin(theta+t*.55),s.loop);
      const r=clamp(.65+.45*envelope+.7*s.energy+.17*Math.cos(theta*3+lane),.55,2.1);
      const alpha=clamp(s.opacity*(.37+.63*envelope)*(lane===2?1:.63),.07,1);
      const color=colors[Math.min(colors.length-1,Math.floor(u*colors.length))];
      out.push({x:clamp(x,3,w-3),y:clamp(y,3,h-3),r,alpha,color});
    }
  }
  return out;
}
const isActive=(phase:string)=>!['idle','unavailable','stopped'].includes(phase);
export function mountParticleWave(canvas:HTMLCanvasElement,getInput:()=>MotionInput){
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)return {wake:()=>{},dispose:()=>{}};
  let raf=0,last=0,clock=0,disposed=false,visible=true,w=0,h=0,scale=1;
  let shape=motionTarget(getInput());
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  function size(){
    const rect=canvas.getBoundingClientRect();
    w=rect.width;h=rect.height;scale=Math.min(window.devicePixelRatio||1,1.75);
    if(w>0&&h>0){canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);}
  }
  function draw(){
    if(!w||!h||disposed)return;
    ctx!.setTransform(scale,0,0,scale,0,0);
    ctx!.clearRect(0,0,w,h);
    for(const p of particleFrame(w,h,clock,shape)){
      ctx!.globalAlpha=p.alpha;ctx!.fillStyle=p.color;ctx!.beginPath();ctx!.arc(p.x,p.y,p.r,0,Math.PI*2);ctx!.fill();
    }
    ctx!.globalAlpha=1;
  }
  function frame(now:number){
    raf=0;
    if(disposed||document.hidden||!visible||reduced.matches)return;
    if(!last||now-last>=32){
      const dt=last?Math.min(now-last,100):33;
      last=now;clock+=dt/1000;
      shape=easeMotion(shape,motionTarget(getInput()),dt);draw();
    }
    if(isActive(getInput().phase))raf=requestAnimationFrame(frame);
    else {shape=motionTarget(getInput());clock=0;draw();last=0;}
  }
  function cancel(){ if(raf)cancelAnimationFrame(raf);raf=0;last=0;}
  function wake(){
    if(disposed)return;
    if(document.hidden||!visible){cancel();return;}
    if(reduced.matches||!isActive(getInput().phase)){cancel();shape=motionTarget({...getInput(),level:0});clock=0;draw();return;}
    if(!raf)raf=requestAnimationFrame(frame);
  }
  const onResize=()=>{size();draw();wake();};
  const resize=new ResizeObserver(onResize);resize.observe(canvas);
  const intersection=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??false;wake();});
  intersection.observe(canvas);
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener('change',wake);
  size();draw();wake();
  return {wake,dispose(){disposed=true;cancel();resize.disconnect();intersection.disconnect();document.removeEventListener('visibilitychange',wake);reduced.removeEventListener('change',wake);}};
}
