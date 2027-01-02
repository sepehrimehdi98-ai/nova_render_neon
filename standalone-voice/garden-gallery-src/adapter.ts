import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {AfterimagePass} from 'three/addons/postprocessing/AfterimagePass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {createParticleInstancedField,applyInstancedLiveUniforms,uniform} from './ParticleField';
import {parsePalette} from './palettes';
import {Backdrop} from './Backdrop';
type Mode='original'|'white'|'optical';
export function mountGarden(canvas:HTMLCanvasElement,mode:Mode){
 const context=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 if(!context)throw new Error('WebGL2 unavailable');
 const renderer=new THREE.WebGLRenderer({canvas,context,alpha:false,antialias:false});
 renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,.5,400);
 const white=mode==='white';scene.background=new THREE.Color(white?0xffffff:0x0a0a0f);
 const count=mode==='original'?(canvas.clientWidth<420?24000:100000):24000;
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
 let t=0,last=0,energy=0,frame=0,alive=true,phase='listening',targetEnergy=0,previous=performance.now(),frames=0;
 const set=(p:string,l:number)=>{phase=p;targetEnergy=['listening','speaking'].includes(p)?Math.min(1,Math.max(0,l)):0;};
 const animate=(now:number)=>{
  if(!alive)return;const dt=last?Math.min(80,now-last):16;last=now;t+=dt/1000;
  energy+=(targetEnergy-energy)*(1-Math.exp(-dt/(targetEnergy>energy?48:125)));
  const w=Math.min(620,canvas.clientWidth),h=Math.min(390,canvas.clientHeight);
  if(canvas.width!==w||canvas.height!==h){renderer.setSize(w,h,false);composer?.setSize(w,h);}
  camera.aspect=w/h;
  const orbit=t*.05+.22;camera.position.set(Math.cos(orbit),.62+Math.sin(orbit*.7)*.06,Math.sin(orbit)).normalize().multiplyScalar(Math.max(120,55/(Math.tan(THREE.MathUtils.degToRad(26))*camera.aspect)));
  camera.lookAt(target);camera.updateProjectionMatrix();camera.getWorldPosition(eye);
  const processing=phase==='thinking'?.29:phase==='preparing_audio'?.15:0;
  applyInstancedLiveUniforms(field.material,{u_time:t,u_audioRMS:energy,u_colorShift:phase==='speaking'?.45:phase==='thinking'?.7:0,u_density:1+energy*.35,u_coherence:.88-processing,u_spectralCentroid:0,u_dominantFreq:0,u_beat:0},{dispersion:.7+energy*.045,particleSize:(mode==='original'?.6:1.5)+energy*.42,flowSpeed:1},eye);
  backdrop?.setOrbit(orbit);if(composer)composer.render();else renderer.render(scene,camera);
  frames++;if(now-previous>1000){canvas.dataset.fps=(frames*1000/(now-previous)).toFixed(1);frames=0;previous=now;}
  canvas.dataset.energy=energy.toFixed(3);canvas.dataset.frames=String(Number(canvas.dataset.frames??0)+1);if(Number(canvas.dataset.frames??0)<3)frame=requestAnimationFrame(animate);
 };frame=requestAnimationFrame(animate);
 return {set,dispose(){alive=false;cancelAnimationFrame(frame);field.dispose();backdrop?.dispose();composer?.dispose();renderer.dispose();}};
}