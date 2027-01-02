'use strict';
// Server-side, showcase-only, one-shot public benchmark. No user text, model
// selector, keys, private source material or paid requests enter the results.
const {createHash}=require('node:crypto');
const MODELS=Object.freeze(['nvidia/nemotron-3-ultra-550b-a55b:free','nvidia/nemotron-3.5-lightning:free','google/gemma-4-26b-a4b-it:free']);
const CASES=Object.freeze([
 {id:'projectile',question:'در بالاترین نقطهٔ پرتاب عمودی رو به بالا (بدون مقاومت هوا، نزدیک سطح زمین)، سرعت لحظه‌ای جسم چقدر است و بزرگی و جهت شتاب آن چیست؟ در یک جمله هر دو را بیان کن.'},
 {id:'conduction',question:'چرا فلزها معمولاً گرما را بهتر از چوب منتقل می‌کنند؟ در دو جمله کوتاه پاسخ بده.'}
]);
const MAX=MODELS.length*CASES.length;
const benchmarkVersion=2;
function oracle(id,answer){
 const text=String(answer||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک');
 if(!text.trim()||/[\u0400-\u052f\u0590-\u05ff\u0900-\u097f\u3040-\u9fff\ufffd]/u.test(text)||/molekul|complexe|sinnapto/i.test(text))return false;
 if(id==='projectile'){
  const t=text.replace(/\u200c/g,' ').replace(/[\u064b-\u065f]/gu,'').replace(/\s+/gu,' ').trim();
  // Both quantities are now explicitly requested; mere co-occurrence of
  // "speed", "acceleration", and "zero" is not sufficient.
  const velocity=/سرعت(?: لحظه ای| جسم| آن| عمودی| در اوج| در بالاترین نقطه| در نقطه اوج){0,4}(?: برابر(?: با)?| به)?\s*(?:صفر|۰|0)(?!\s*(?:نیست|نمی شود|نمی رسد))/u.test(t);
  const downward=/شتاب[^.!؟؛]{0,80}(?:رو به پایین|به سمت پایین|به طرف پایین|به سوی زمین|به سمت زمین|رو به زمین)/u.test(t);
  const gravity=/(?:گرانش|جاذبه|۹[٫.]۸|9[.]8|\bg\b)/iu.test(t);
  const bad=/شتاب(?: جسم| در اوج| در بالاترین نقطه){0,2}(?: برابر(?: با)?| به)?\s*(?:صفر|۰|0)\s*(?:است|می شود|می رسد)|شتاب[^.!؟؛،]{0,35}(?:رو به بالا|به سمت بالا)|سرعت(?: جسم| آن| لحظه ای| عمودی| در اوج| در بالاترین نقطه| در نقطه اوج){0,4}\s*(?:صفر|۰|0)\s*(?:نیست|نمی شود)/u.test(t);
  return velocity&&downward&&gravity&&!bad;
 }
 return /الکترون/u.test(text)&&/(?:آزاد|متحرک|رسانش|انتقال)/u.test(text)&&/(?:حرارت|گرما|انرژی حرارتی)/u.test(text)&&!/(?:چوب مولکول ندارد|الکترون‌ها به‌صورت گرما و الکتریسیته حرکت)/u.test(text);
}
async function boundedJSON(response,max=3000000){
 let n=0,buf=[];for await(const chunk of response.body||[]){n+=chunk.length;if(n>max)throw Error('response_limit');buf.push(Buffer.from(chunk));}
 return JSON.parse(Buffer.concat(buf).toString('utf8'));
}
function eligibleConfig(env,runId,showcase){
 return showcase===true&&env.NOVA_SHOWCASE_ACTIVE==='true'&&env.AI_PROVIDER==='openrouter'&&env.OPENROUTER_FREE_ONLY!=='false'&&typeof runId==='string'&&/^[a-z0-9-]{8,40}$/u.test(runId)&&Boolean(env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_API_KEY);
}
async function runBenchmark({env=process.env,fetcher=global.fetch,emit=()=>{},clock=Date.now}={}){
 const key=env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_API_KEY;
 if(!key||env.AI_PROVIDER!=='openrouter'||env.OPENROUTER_FREE_ONLY==='false')return {status:'disabled',requests:0};
 let catalog;const catalogStarted=clock();
 try{const response=await fetcher('https://openrouter.ai/api/v1/models',{redirect:'error',signal:AbortSignal.timeout(6000)});if(!response.ok)throw Error('catalog');catalog=(await boundedJSON(response,9000000)).data;}catch{emit({event:'nova_ai_benchmark_summary',benchmarkVersion,status:'catalog_unavailable',requests:0,catalogMs:Math.max(0,clock()-catalogStarted)});return {status:'catalog_unavailable',requests:0};}
 const catalogMs=Math.max(0,clock()-catalogStarted);
 const candidates=new Map((Array.isArray(catalog)?catalog:[]).filter(m=>MODELS.includes(m.id)&&m.id.endsWith(':free')&&String(m.pricing?.prompt)==='0'&&String(m.pricing?.completion)==='0'&&(m.pricing?.request==null||Number(m.pricing.request)===0)).map(m=>[m.id,m]));
 let requests=0,rows=[];let stop=false;
 // Each model receives the same fixed input in the same order, with
 // one completion per model/case. No retries on errors or quota exhaustion.
 for(const item of CASES){for(const model of MODELS){if(stop||requests>=MAX)break;if(!candidates.has(model))continue;
  const meta=candidates.get(model),params=new Set(meta.supported_parameters||[]),payload={model,messages:[{role:'system',content:'You are an educational tutor. Answer in natural Persian, accurately and very concisely. Use ordinary scientific terms, no unrelated English, no citations and no markdown; return exactly one JSON object with answer:string.'},{role:'user',content:item.question}],max_tokens:200,temperature:0,provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0}}};
  if(params.has('response_format'))payload.response_format={type:'json_object'};
  if(params.has('reasoning'))payload.reasoning=model.includes('ultra')?{effort:'none'}:{enabled:false};
  const started=clock();requests++;let row;let headersMs=null,bodyMs=null,validationMs=null;
  try{
   const response=await fetcher('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(6500)});
   headersMs=Math.max(0,clock()-started);
   if(!response.ok){row={model,questionId:item.id,status:'http_'+response.status,ms:clock()-started,pass:false};if([401,402,403,429].includes(response.status))stop=true;}
   else{
    const bodyStarted=clock();const body=await boundedJSON(response,1000000);bodyMs=Math.max(0,clock()-bodyStarted);
    const validationStarted=clock(),choice=body.choices?.[0],raw=String(choice?.message?.content||'');
    let answer='';try{const parsed=JSON.parse(raw);answer=typeof parsed.answer==='string'?parsed.answer:'';}catch{}
    const exact=body.model===model||body.model===model.replace(/:free$/,'');const cost=typeof body.usage?.cost==='number'?body.usage.cost:null;
    const formatPass=Boolean(choice?.finish_reason==='stop'&&answer&&exact&&(cost===null||cost===0)),scientificPass=Boolean(oracle(item.id,answer));
    validationMs=Math.max(0,clock()-validationStarted);
    row={model,servedModel:typeof body.model==='string'?body.model.slice(0,100):null,questionId:item.id,status:formatPass?'complete':'invalid',ms:clock()-started,pass:formatPass&&scientificPass,formatPass,scientificPass,answer:answer.slice(0,700),cost};
    if(cost!==null&&cost!==0)stop=true;
   }
  }catch(error){row={model,questionId:item.id,status:error?.name==='TimeoutError'||error?.name==='AbortError'?'timeout':'unavailable',ms:clock()-started,pass:false};}
  row.phaseMs={headers:headersMs,bodyAndDecode:bodyMs,validation:validationMs};
  rows.push(row);const {answer:_,...safeLog}=row;emit({event:'nova_ai_benchmark',benchmarkVersion,...safeLog});
 }if(stop)break;}
 const result={status:stop?'stopped':'complete',requests,available:candidates.size,catalogMs,rows};emit({event:'nova_ai_benchmark_summary',benchmarkVersion,status:result.status,requests,available:candidates.size,catalogMs,passed:rows.filter(r=>r.pass).length});return result;
}
async function runOnce({store,env=process.env,fetcher,emit=console.info}={}){
 const runId=env.NOVA_AI_BENCHMARK_ONCE;
 if(!eligibleConfig(env,runId,store?.showcaseActive))return {status:'disabled',requests:0};
 // Use a dedicated opaque marker, only on the already-isolated showcase database.
 // Commit BEFORE requests, so restart/deploy cannot repeat the six-call budget.
 const marker=createHash('sha256').update('nova-ai-benchmark:'+runId).digest('hex');
 const claimed=await store.tx(q=>q.one('INSERT INTO nova_throttles(key_hash,failures,window_at) VALUES(?,1,?) ON CONFLICT(key_hash) DO NOTHING RETURNING key_hash',[marker,Date.now()]));
 if(!claimed)return {status:'already_run',requests:0};
 return runBenchmark({env,fetcher,emit:event=>emit(JSON.stringify({...event,runId}))});
}
module.exports={MODELS,CASES,oracle,eligibleConfig,runBenchmark,runOnce};
