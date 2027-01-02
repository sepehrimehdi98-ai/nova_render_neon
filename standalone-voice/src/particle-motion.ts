/** Nova's visual signature: a continuous, audio-reactive particle field. No voice control side effects. */
export type MotionInput={phase:string;level:number};
type Shape={energy:number;loop:number;direction:number;spread:number;opacity:number;listen:number;speak:number};
const clamp=(n:number,min:number,max:number)=>Number.isFinite(n)?Math.max(min,Math.min(max,n)):min;
const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
export function motionTarget({phase,level}:MotionInput):Shape{
 const energy=phase==='listening'||phase==='speaking'?Math.pow(clamp(level,0,1),.68):0;
 if(phase==='listening')return {energy,loop:0,direction:-1,spread:.14,opacity:.81,listen:1,speak:0};
 if(phase==='speaking')return {energy,loop:0,direction:1,spread:.28,opacity:.94,listen:0,speak:1};
 if(phase==='thinking'||phase==='preparing_audio')return {energy:0,loop:phase==='thinking'?1:.86,direction:0,spread:phase==='thinking'?.17:.09,opacity:.81,listen:0,speak:0};
 if(phase==='loading'||phase==='transcribing')return {energy:0,loop:.65,direction:0,spread:.12,opacity:.65,listen:.12,speak:0};
 return {energy:0,loop:0,direction:0,spread:.06,opacity:.61,listen:0,speak:0};
}
export function easeMotion(previous:Shape,target:Shape,ms:number):Shape{
 const dt=clamp(ms,0,250),k=1-Math.exp(-dt/165);
 // The visual envelope follows syllables, not the much slower shape morph.
 // Faster attack tracks the actual audio onset; release bridges short gaps.
 const envelope=1-Math.exp(-dt/(target.energy>previous.energy?48:125));
 return {energy:mix(previous.energy,target.energy,envelope),loop:mix(previous.loop,target.loop,k),direction:mix(previous.direction,target.direction,k),spread:mix(previous.spread,target.spread,k),opacity:mix(previous.opacity,target.opacity,k),listen:mix(previous.listen,target.listen,k),speak:mix(previous.speak,target.speak,k)};
}
export type Particle={x:number;y:number;r:number;alpha:number;color:string;cluster:number};
const colors=['#16877e','#25b69e','#68c9ce','#588dc5','#8880c9','#ad8ccd','#df9e83'];
const fract=(x:number)=>x-Math.floor(x);
const rand=(i:number,j:number)=>fract(Math.sin(i*127.1+j*311.7+19.2)*43758.5453);
const seeds=Array.from({length:360},(_,i)=>({u:rand(i,1),v:rand(i,2),z:rand(i,3),a:rand(i,4),b:rand(i,5),c:rand(i,6)}));
export function particleFrame(w:number,h:number,t:number,s:Shape,travel=t*.027*s.direction):Particle[]{
 if(w<=0||h<=0)return [];
 const size=Math.min(w*.90,h*.91),span=Math.min(w*.94,h*1.48),cx=w*.5,cy=h*.49,tau=2*Math.PI;
 return seeds.map((p,i)=>{
  // A: airy orb. B: organic inward and outward flow. C: regrouping constellation.
  const a=p.u*tau+t*.10,rr=Math.sqrt(p.v)*size*.43;
  const orbX=cx+Math.cos(a)*rr*(.84+.16*Math.sin(a*3+t*.34)),orbY=cy+Math.sin(a)*rr*(.87+.13*Math.cos(a*2-t*.25));
  const flow=fract(p.u+travel),side=p.b<.5?-1:1,x=side*flow,env=Math.pow(Math.max(0,1-x*x),.57),lane=(p.v-.5)*2;
  const listeningX=cx+x*span*.48, listeningY=cy+size*(Math.sin(x*4.25+t*.8)*.032+lane*(.022+.19*Math.pow(Math.abs(x),.9)))*(1+s.energy*.42)+Math.sin(p.a*tau+t*.55)*size*.012;
  const speakingX=cx+x*span*(.46+.035*s.energy);
  const speakingY=cy+size*(Math.sin(x*6.4-t*1.85+p.a*.9)+.34*Math.sin(x*10.4+t*1.1))*env*(.045+s.energy*.18)+lane*size*env*(.036+.077*s.energy);
  const cluster=i%5,angle=cluster*tau/5+t*.14;
  const orbit=size*(.20+s.spread*.53+.038*Math.sin(t*.57+cluster*1.3));
  const localAngle=p.a*tau-t*.38,localRadius=Math.sqrt(p.b)*size*(.055+s.spread*.10+.023*Math.sin(t*.63+cluster));
  const clusterX=cx+Math.cos(angle)*orbit+Math.cos(localAngle)*localRadius,clusterY=cy+Math.sin(angle)*orbit*.86+Math.sin(localAngle)*localRadius;
  const motionX=orbX+(listeningX-orbX)*s.listen+(speakingX-orbX)*s.speak+(clusterX-orbX)*s.loop;
  const motionY=orbY+(listeningY-orbY)*s.listen+(speakingY-orbY)*s.speak+(clusterY-orbY)*s.loop;
  const radius=clamp(size*.00635*(.55+p.z*.8)*(1+.24*s.energy),.8,2.6);
  return {x:clamp(motionX,3,w-3),y:clamp(motionY,3,h-3),r:radius,alpha:clamp(s.opacity*(.52+.48*p.c)*(.88+.12*Math.sin(t*.7+p.a*tau))*(1-clamp(s.listen+s.speak,0,1)*Math.max(Math.pow(Math.abs(x),8),.9*Math.pow(1-Math.abs(x),18))),0,1),color:colors[Math.min(colors.length-1,Math.floor(p.u*colors.length))],cluster};
 });
}
const isActive=(phase:string)=>!['idle','unavailable','stopped'].includes(phase);
export function mountParticleWave(canvas:HTMLCanvasElement,getInput:()=>MotionInput){
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)return {wake:()=>{},dispose:()=>{}};
  let raf=0,last=0,clock=0,travel=0,disposed=false,visible=true,w=0,h=0,scale=1;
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
    const points=particleFrame(w,h,clock,shape,travel);
    // Sparse links only while regrouping: no fake reasoning graph or audio visualization.
    if(shape.loop>.15){ctx!.lineWidth=.65;for(let i=0;i<points.length-5;i+=7){const a=points[i],b=points[i+5];if(Math.hypot(a.x-b.x,a.y-b.y)<Math.min(w,h)*.15){ctx!.globalAlpha=.16*shape.loop;ctx!.strokeStyle=a.color;ctx!.beginPath();ctx!.moveTo(a.x,a.y);ctx!.lineTo(b.x,b.y);ctx!.stroke();}}}
    for(const p of points){
      ctx!.globalAlpha=p.alpha;ctx!.fillStyle=p.color;ctx!.beginPath();ctx!.arc(p.x,p.y,p.r,0,Math.PI*2);ctx!.fill();
    }
    ctx!.globalAlpha=1;
  }
  function frame(now:number){
    raf=0;
    if(disposed||document.hidden||!visible||reduced.matches)return;
    if(!last||now-last>=16){
      const dt=last?Math.min(now-last,100):17;
      last=now;clock+=dt/1000;
      shape=easeMotion(shape,motionTarget(getInput()),dt);
      // Integrate direction continuously, so phase changes never teleport the wave.
      travel=fract(travel+dt/1000*.027*shape.direction*(.5+shape.energy*1.5));draw();
    }
    if(isActive(getInput().phase))raf=requestAnimationFrame(frame);
    else {shape=motionTarget(getInput());clock=0;travel=0;draw();last=0;}
  }
  function cancel(){ if(raf)cancelAnimationFrame(raf);raf=0;last=0;}
  function wake(){
    if(disposed)return;
    if(document.hidden||!visible){cancel();return;}
    if(reduced.matches||!isActive(getInput().phase)){cancel();shape=motionTarget({...getInput(),level:0});clock=0;travel=0;draw();return;}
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
