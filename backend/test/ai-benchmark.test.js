'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {MODELS,CASES,oracle,eligibleConfig,runBenchmark,runOnce}=require('../lib/platform/ai-benchmark');
const env={AI_PROVIDER:'openrouter',OPENROUTER_FREE_ONLY:'true',OPENROUTER_CHAT_API_KEY:'test-placeholder',NOVA_SHOWCASE_ACTIVE:'true',NOVA_AI_BENCHMARK_ONCE:'speed-run-2026'};
const catalog=MODELS.map((id,i)=>({id,pricing:{prompt:'0',completion:'0',request:'0'},supported_parameters:i===2?['response_format']:['reasoning']}));
const json=data=>new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
test('benchmark is fixed, caps six zero-price calls, validates output, never accepts a paid model',async()=>{
 const requests=[],logs=[];
 const result=await runBenchmark({env,emit:r=>logs.push(r),fetcher:async(url,options)=>{
 if(url.endsWith('/models'))return json({data:[...catalog,{id:'paid-model',pricing:{prompt:'1',completion:'1'}}]});
 const p=JSON.parse(options.body);requests.push(p);assert.ok(MODELS.includes(p.model));assert.equal(p.provider.allow_fallbacks,false);assert.deepEqual(p.provider.max_price,{prompt:0,completion:0,request:0});assert.ok(CASES.some(c=>c.question===p.messages[1].content));
 const q=p.messages[1].content,answer=q.includes('پرتاب')?'خیر، سرعت در اوج صفر است اما شتاب گرانش رو به پایین و ثابت است.':'الکترون‌های آزاد فلز انتقال انرژی حرارتی را سریع‌تر می‌کنند.';
 return json({model:p.model,choices:[{finish_reason:'stop',message:{content:JSON.stringify({answer})}}],usage:{cost:0}});
 }});
 assert.equal(result.requests,6);assert.equal(result.rows.filter(x=>x.pass).length,6);
 assert.ok(requests.filter(p=>p.model.includes('gemma')).every(p=>p.response_format.type==='json_object'));
 assert.ok(requests.filter(p=>!p.model.includes('gemma')).every(p=>!p.response_format));
 assert.doesNotMatch(JSON.stringify(logs),/test-placeholder|سرعت در اوج صفر است|در بالاترین نقطهٔ پرتاب/);
 assert.ok(result.rows.every(r=>r.formatPass&&r.scientificPass&&Object.values(r.phaseMs).every(v=>Number.isFinite(v)&&v>=0)));
 assert.ok(Number.isFinite(result.catalogMs)&&result.catalogMs>=0);
 assert.equal(oracle('projectile','شتاب جسم صفر است و سرعت صفر است.'),false);
 assert.equal(oracle('conduction','فلز به دلیل اینکه molekul‌های آن فرق دارد گرم می‌شود.'),false);
});
test('benchmark refuses paid metadata, stops on quota error, and has a persistent one-shot gate',async()=>{
 let count=0;const r=await runBenchmark({env,fetcher:async(url)=>url.endsWith('/models')?json({data:catalog.map((m,i)=>i===0?{...m,pricing:{prompt:'0.01',completion:'0'}}:m)}):(count++,new Response('{}',{status:429}))});
 assert.equal(count,1);assert.equal(r.status,'stopped');assert.equal(r.requests,1);
 assert.equal(eligibleConfig(env,env.NOVA_AI_BENCHMARK_ONCE,false),false);
 assert.equal(eligibleConfig({...env,OPENROUTER_FREE_ONLY:'false'},env.NOVA_AI_BENCHMARK_ONCE,true),false);
 let claimed=false,network=0;const store={showcaseActive:true,tx:async fn=>fn({one:async()=>{if(claimed)return null;claimed=true;return {key_hash:'test'}}})},fetcher=async()=>{network++;return new Response('{}',{status:503})};
 assert.equal((await runOnce({store,env,fetcher,emit:()=>{}})).status,'catalog_unavailable');
 assert.equal((await runOnce({store,env,fetcher,emit:()=>{}})).status,'already_run');
 assert.equal(network,1);
});

test('projectile benchmark explicitly requests both quantities, validates positive and false claims separately',()=>{
 assert.match(CASES[0].question,/سرعت.*شتاب/);
 assert.equal(oracle('projectile','خیر، در بالاترین نقطه شتاب برابر با شتاب گرانش (g) به سمت پایین است.'),false);
 assert.equal(oracle('projectile','سرعت صفر است و شتاب برابر با g رو به پایین است.'),true);
 assert.equal(oracle('projectile','سرعت آن صفر است و شتاب برابر با g، به سمت پایین است.'),true);
 assert.equal(oracle('projectile','سرعت آن صفر نیست و شتاب گرانش رو به پایین است.'),false);
 assert.equal(oracle('projectile','سرعت جسم صفر نیست و شتاب گرانش رو به پایین است.'),false);
 assert.equal(oracle('projectile','سرعت جسم صفر است؛ شتاب رو به بالا و برابر با g است.'),false);
 assert.equal(oracle('projectile','سرعت صفر است؛ شتاب جسم صفر است و گرانش رو به پایین است.'),false);
});
test('phase metrics distinguish network headers, body decode and validation, never log prompt or generated text',async()=>{
 let now=0;const logs=[];const r=await runBenchmark({env,clock:()=>now++,emit:event=>logs.push(event),fetcher:async(url)=>url.endsWith('/models')?json({data:catalog.slice(0,1)}):json({model:catalog[0].id,choices:[{finish_reason:'stop',message:{content:JSON.stringify({answer:'سرعت صفر است و شتاب گرانش رو به پایین است.'})}}],usage:{cost:0}})});
 assert.ok(r.catalogMs>0);assert.equal(r.rows.length,2);assert.ok(r.rows.every(x=>x.phaseMs.headers>0&&x.phaseMs.bodyAndDecode>0&&x.phaseMs.validation>0));assert.equal(r.rows[0].formatPass,true);assert.equal(r.rows[0].scientificPass,true);assert.equal(r.rows[1].formatPass,true);assert.equal(r.rows[1].scientificPass,false);assert.ok(logs.filter(l=>l.event==='nova_ai_benchmark').every(l=>l.benchmarkVersion===2&&!('answer' in l)&&!('question' in l)));assert.doesNotMatch(JSON.stringify(logs),/سرعت صفر است|test-placeholder/);
});
