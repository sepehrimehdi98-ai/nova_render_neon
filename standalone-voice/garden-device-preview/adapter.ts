import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {AfterimagePass} from 'three/addons/postprocessing/AfterimagePass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {createParticleInstancedField,applyInstancedLiveUniforms,uniform} from '../garden-gallery-src/ParticleField';
import {parsePalette} from '../garden-gallery-src/palettes';
import {Backdrop} from '../garden-gallery-src/Backdrop';
type Mode='original'|'white'|'optical';
export function mountGarden(canvas:HTMLCanvasElement,mode:Mode,{count:configuredCount=24000,dpr=.8}={}){
 const context=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 if(!context)throw new Error('WebGL2 unavailable');
 const renderer=new THREE.WebGLRenderer({canvas,context,alpha:false,antialias:false});
 renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,.5,400);
 const white=mode==='white';scene.background=new THREE.Color(white?0xffffff:0x0a0a0f);
 const count=configuredCount;let scale=dpr;let adaptive=true;let windowFrames=0,windowStart=0;
 const field=createParticleInstancedField(count,count);scene.add(field.mesh);
 const palette=parsePalette(white?'#123458,#007f82,#148d8c,#613ac6':'aurora')!;
 palette.forEach((c,i)=>uniform(field.material,'uPal'+i).value.setRGB(...c));
 if(white){field.material.blending=THREE.NormalBlending;field.material.fragmentShader=field.material.fragmentShader.replace('float a = soft * vAlpha;','float a = min(0.83,soft * vAlpha * 3.2);');field.material.needsUpdate=true;}
 const eye=new THREE.Vector3(),target=new THREE.Vector3(0,-5,0);
 const composer=white?null:new EffectComposer(renderer);
 const pass=white?null:new UnrealBloomPass(new THREE.Vector2(canvas.clientWidth,canvas.clientHeight),.95,.45,.28);
 if(composer&&pass){composer.addPass(new RenderPass(scene,camera));composer.addPass(new AfterimagePass(.8));composer.addPass(pass);composer.addPass(new OutputPass());}
 let backdrop:Backdrop|null=null;
 if(mode==='original'){backdrop=new Backdrop();backdrop.bake(renderer,canvas.clientWidth,canvas.clientHeight);scene.add(backdrop.mesh);}
 let t=0,last=0,energy=0,frame=0,alive=true,phase='listening',targetEnergy=0,previous=performance.now(),frames=0;let samples:number[]=[];let measure=false;let begin=0;let previousMeasure=0;let paused=false;
 const set=(p:string,l:number)=>{phase=p;targetEnergy=['listening','speaking'].includes(p)?Math.min(1,Math.max(0,l)):0;};
 const animate=(now:number)=>{
  if(!alive||paused)return;const dt=last?Math.min(100,now-last):16;last=now;t+=dt/1000;
  if(measure){if(previousMeasure)samples.push(now-previousMeasure);previousMeasure=now;}
  if(!windowStart)windowStart=now;windowFrames++;if(now-windowStart>=1800){const cadence=windowFrames*1000/(now-windowStart);if(adaptive&&cadence<25&&scale>.45)scale=Math.max(.45,scale-.1);windowStart=now;windowFrames=0;canvas.dataset.scale=scale.toFixed(2);}
  energy+=(targetEnergy-energy)*(1-Math.exp(-dt/(targetEnergy>energy?48:125)));
  const w=Math.max(2,Math.round(Math.min(620,canvas.clientWidth)*scale)),h=Math.max(2,Math.round(Math.min(390,canvas.clientHeight)*scale));
  if(canvas.width!==w||canvas.height!==h){renderer.setSize(w,h,false);composer?.setSize(w,h);}
  camera.aspect=w/h;
  const orbit=t*.05+.22;camera.position.set(Math.cos(orbit),.94+Math.sin(orbit*.7)*.06,Math.sin(orbit)).normalize().multiplyScalar(Math.max(112,56/(Math.tan(THREE.MathUtils.degToRad(26))*camera.aspect)));
  camera.lookAt(target);camera.updateProjectionMatrix();camera.getWorldPosition(eye);
  const processing=phase==='thinking'?.29:phase==='preparing_audio'?.15:0;
  applyInstancedLiveUniforms(field.material,{u_time:t,u_audioRMS:energy,u_colorShift:phase==='speaking'?.45:phase==='thinking'?.7:0,u_density:1+energy*.35,u_coherence:.88-processing,u_spectralCentroid:0,u_dominantFreq:0,u_beat:0},{dispersion:.7+energy*.045,particleSize:(1.55*Math.pow(24000/count,.31))+energy*.42,flowSpeed:1},eye);
  backdrop?.setOrbit(orbit);if(composer)composer.render();else renderer.render(scene,camera);
  frames++;if(now-previous>1000){canvas.dataset.fps=(frames*1000/(now-previous)).toFixed(1);frames=0;previous=now;}
  canvas.dataset.energy=energy.toFixed(3);canvas.dataset.frames=String(Number(canvas.dataset.frames??0)+1);frame=requestAnimationFrame(animate);
 };frame=requestAnimationFrame(animate);
 return {set,setAdaptive(on:boolean){adaptive=on;},setScale(next:number){scale=Math.max(.45,Math.min(1,next));canvas.dataset.scale=scale.toFixed(2);},pause(){paused=true;cancelAnimationFrame(frame);last=0;},resume(){if(paused&&alive){paused=false;last=0;windowStart=0;windowFrames=0;frame=requestAnimationFrame(animate);}},startBenchmark(){samples=[];begin=performance.now();previousMeasure=0;measure=true;},finishBenchmark(){measure=false;const elapsed=performance.now()-begin;const sorted=[...samples].sort((a,b)=>a-b);return {count,scale,elapsed,frames:samples.length,actualFps:samples.length*1000/elapsed,p50:sorted[Math.floor(sorted.length*.5)]??0,p95:sorted[Math.floor(sorted.length*.95)]??0};},dispose(){alive=false;cancelAnimationFrame(frame);field.dispose();backdrop?.dispose();composer?.dispose();renderer.dispose();}};
}