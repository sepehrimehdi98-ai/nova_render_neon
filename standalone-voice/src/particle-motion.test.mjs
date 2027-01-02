import test from 'node:test';
import assert from 'node:assert/strict';
import {motionTarget,easeMotion,particleFrame} from './particle-motion.ts';
test('listening and speaking react to measured level; non-audio phases ignore stale samples',()=>{
 for(const phase of ['listening','speaking']){
  assert.equal(motionTarget({phase,level:0}).energy,0);
  assert.ok(motionTarget({phase,level:.8}).energy>motionTarget({phase,level:.2}).energy);
  assert.equal(motionTarget({phase,level:NaN}).energy,0);
  assert.equal(motionTarget({phase,level:2}).energy,1);
 }
 for(const phase of ['idle','thinking','preparing_audio','transcribing','loading','stopped','unavailable'])assert.equal(motionTarget({phase,level:1}).energy,0);
});
test('listening and playback travel in opposite directions and processing has distinct loop',()=>{
 assert.equal(motionTarget({phase:'listening',level:0}).direction,-1);
 assert.equal(motionTarget({phase:'speaking',level:0}).direction,1);
 assert.ok(motionTarget({phase:'thinking',level:0}).loop>motionTarget({phase:'preparing_audio',level:0}).loop);
});
test('smooth attack and release; no abrupt amplitude step',()=>{
 const calm=motionTarget({phase:'listening',level:0}),peak=motionTarget({phase:'speaking',level:1});
 const next=easeMotion(calm,peak,33);
 assert.ok(next.energy>0&&next.energy<1);
 assert.ok(easeMotion(next,calm,33).energy<next.energy);
});
test('bounded geometry and particle cost in mobile and desktop states',()=>{
 for(const w of [250,320,360,600,1000])for(const h of [52,120,240,350])for(const phase of ['idle','listening','thinking','preparing_audio','speaking','stopped','unavailable'])for(const level of [0,.5,1]){
  const points=particleFrame(w,h,8.2,motionTarget({phase,level}));
  assert.ok(points.length<=360&&points.length>=200);
  assert.ok(points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h&&p.alpha<=1&&p.r>0));
 }
});
test('genuine level changes the wave geometry and no-level remains subdued',()=>{
 const quiet=particleFrame(600,120,1,motionTarget({phase:'speaking',level:0}));
 const loud=particleFrame(600,120,1,motionTarget({phase:'speaking',level:1}));
 const extent=p=>Math.max(...p.map(a=>a.y))-Math.min(...p.map(a=>a.y));
 assert.ok(extent(loud)>extent(quiet)*2);
 assert.notDeepEqual(quiet,loud);
});

test('motion smoothly morphs between the selected listening, constellation and speaking states',()=>{
 const listening=motionTarget({phase:'listening',level:.2}),thinking=motionTarget({phase:'thinking',level:1}),speaking=motionTarget({phase:'speaking',level:.8});
 assert.equal(listening.listen,1);assert.equal(thinking.loop,1);assert.equal(thinking.energy,0);assert.equal(speaking.speak,1);
 const midway=easeMotion(listening,thinking,33);assert.ok(midway.listen<1&&midway.listen>0&&midway.loop>0&&midway.loop<1);
 for(const state of [listening,thinking,speaking,midway])assert.equal(particleFrame(400,270,2,state).length,360);
 assert.notDeepEqual(particleFrame(400,270,2,listening),particleFrame(400,270,2,thinking));
});

test('envelope tracks a short syllable within 100ms and releases independently of shape',()=>{
 const zero=motionTarget({phase:'speaking',level:0}),peak=motionTarget({phase:'speaking',level:1});
 let s=zero;for(let i=0;i<6;i++)s=easeMotion(s,peak,17);
 assert.ok(s.energy>.85,'audio onset must respond within 102ms');
 const after=easeMotion(s,zero,125);assert.ok(after.energy<.38&&after.energy>.25);
 assert.ok(easeMotion(after,zero,250).energy<.06);
});
test('direction transition preserves particle positions at identical travel',()=>{
 const a=motionTarget({phase:'speaking',level:.6}),b={...a,direction:-1};
 assert.deepEqual(particleFrame(400,220,10,a,.22),particleFrame(400,220,10,b,.22));
});

test('audio particles travel inward and outward on both sides of the axis',()=>{
 const s=motionTarget({phase:'speaking',level:.5}),before=particleFrame(600,280,2,s,.1),after=particleFrame(600,280,2,s,.14);
 const away=before.filter((p,i)=>p.alpha>.3&&after[i].alpha>.3&&Math.abs(after[i].x-300)>Math.abs(p.x-300));
 assert.ok(away.length>200);assert.ok(away.some(p=>p.x<300));assert.ok(away.some(p=>p.x>300));
});
test('preparing audio uses a smaller constellation than thinking',()=>{
 const a=motionTarget({phase:'thinking',level:1}),b=motionTarget({phase:'preparing_audio',level:1});
 assert.ok(b.spread<a.spread);assert.equal(b.energy,0);
 const radius=points=>points.reduce((sum,p)=>sum+Math.hypot(p.x-300,p.y-137.2),0)/points.length;
 assert.ok(radius(particleFrame(600,280,2,b))<radius(particleFrame(600,280,2,a)));
});
