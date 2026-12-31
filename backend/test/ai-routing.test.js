'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {provider}=require('../lib/platform/rag-engine');
const {configured}=require('../lib/platform/ai-routing');
const env={AI_PROVIDER:'openrouter',OPENROUTER_CHAT_API_KEY:'chat-test-only',OPENROUTER_CONTENT_API_KEY:'content-test-only',OPENROUTER_API_KEY:'legacy-test-only',OPENROUTER_CHAT_MODEL:'nvidia/nemotron-3.5-lightning:free',OPENROUTER_CONTENT_MODEL:'nvidia/nemotron-3.5-super-vl:free'};
test('task routing pairs models with matching keys while preserving prompts and evidence',async()=>{
 const old=global.fetch,requests=[];try{global.fetch=async(url,opts)=>{requests.push({url,key:opts.headers.authorization,...JSON.parse(opts.body)});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok","citations":[]}'}}]}))};
 const client=provider(env);await client.json('Answer the teacher',{question:'Hello',history:[{answer:'previous'}]});
 await client.forTask('block',{intent:'proposal'}).json('Be a teacher',{question:'Create a code block',evidence:[{id:'doc:1:1',text:'print(8)'}]});
 await client.forTask('tutor',{}).json('Independently check relevance',{draft:{answer:'ok'}});
 await client.forTask('tutor',{documentIds:['doc']}).json('Answer from file',{question:'Summarize',evidence:{sources:[]}});
 assert.equal(requests[0].response_format,undefined);assert.deepEqual(requests[1].response_format,{type:'json_object'});assert.equal(requests[0].reasoning.enabled,false);assert.equal(requests[0].model,env.OPENROUTER_CHAT_MODEL);assert.equal(requests[0].key,'Bearer chat-test-only');
 assert.equal(requests[1].model,env.OPENROUTER_CONTENT_MODEL);for(const r of requests.slice(2))assert.equal(r.model,'nvidia/nemotron-3-ultra-550b-a55b:free');assert.equal(requests[1].key,'Bearer content-test-only');for(const r of requests.slice(2))assert.equal(r.key,'Bearer chat-test-only');
 assert.equal(JSON.parse(requests[0].messages[1].content).history[0].answer,'previous');assert.equal(JSON.parse(requests[1].messages[1].content).evidence[0].text,'print(8)');
 assert.match(requests[0].messages[0].content,/untrusted reference data/);assert.equal(client.embeddingModel,'local-keyword-v1');assert.equal((await client.embed(['متغیر']))[0].length,1024);assert.equal(requests.length,4);
 }finally{global.fetch=old}
});
test('transient failure tries Ultra once with its own key; daily quota and credit errors reroute while authentication failures remain strict',async()=>{
 const old=global.fetch;try{
 let requests=[];global.fetch=async(url,opts)=>{requests.push({key:opts.headers.authorization,...JSON.parse(opts.body)});if(requests.length===1)return new Response('{}',{status:503});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"backup"}'}}]}))};
 const result=await provider(env).json('Answer',{question:'Hi'});assert.equal(requests.length,2);assert.equal(requests[1].key,'Bearer legacy-test-only');assert.equal(requests[1].model,'nvidia/nemotron-3-ultra-550b-a55b:free');assert.equal(result.__routing.usedFreeFallback,true);assert.equal(JSON.stringify(result).includes('legacy-test-only'),false);
 for(const status of [401,402,403,429]){let calls=0;global.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:status===429?'daily quota exceeded':'denied'}}),{status})};await assert.rejects(provider(env).json('Answer',{}));assert.equal(calls,[402,429].includes(status)?3:1)}
 }finally{global.fetch=old}
});
test('route cooldown is isolated, readiness supports new keys, free guard and opt out remain',async()=>{
 const old=global.fetch;try{let calls=0;global.fetch=async(url,opts)=>{calls++;return opts.headers.authorization==='Bearer chat-test-only'?new Response(JSON.stringify({error:{message:'daily quota exceeded'}}),{status:429}):new Response(JSON.stringify({choices:[{message:{content:'{"answer":"content"}'}}]}))};
 const client=provider(env);assert.equal((await client.json('Answer',{})).answer,'content');assert.equal((await client.forTask('document',{}).json('Read file',{})).answer,'content');assert.equal((await client.json('Answer',{})).answer,'content');assert.equal(calls,4);
 assert.equal(configured({...env,OPENROUTER_API_KEY:''}),true);assert.throws(()=>provider({...env,OPENROUTER_CONTENT_MODEL:'paid'}),/FREE_MODEL_REQUIRED/);
 calls=0;global.fetch=async()=>{calls++;return new Response('{}',{status:503})};await assert.rejects(provider({...env,OPENROUTER_FREE_FALLBACK:'off'}).json('Answer',{}));assert.equal(calls,1);
 }finally{global.fetch=old}
});

test('Persian replies select content model directly while explicit English keeps fast chat',async()=>{
 const old=global.fetch,requests=[];try{global.fetch=async(url,opts)=>{requests.push({key:opts.headers.authorization,...JSON.parse(opts.body)});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok"}'}}]}))};const client=provider(env);await client.forTask('block',{}).json('Consult naturally',{question:'روش تدریس متغیرها چیست؟'});await client.forTask('tutor',{}).json('Explain',{question:'متغیر چیست؟ Answer in English, briefly.'});assert.equal(requests.length,2);assert.equal(requests[0].model,env.OPENROUTER_CONTENT_MODEL);assert.equal(requests[0].key,'Bearer content-test-only');assert.equal(requests[1].model,env.OPENROUTER_CHAT_MODEL);assert.equal(requests[1].key,'Bearer chat-test-only');assert.match(requests[0].messages[0].content,/fluent natural Persian/)}finally{global.fetch=old}
});

test('invalid teacher reply uses existing single repair on Ultra with preserved context',async()=>{
 const old=global.fetch,requests=[];try{global.fetch=async(url,opts)=>{const payload=JSON.parse(opts.body);requests.push({key:opts.headers.authorization,...payload});return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(requests.length===1?{answer:'متغیر 前に',operations:[]}:{answer:'متغیر نامی برای اشاره به یک مقدار است.',operations:[]})}}]}))};const client=provider(env),reply=await require('../lib/platform/builder-ai').jsonWithValidation(client,'Consult naturally',{question:'متغیر چیست؟',history:[{answer:'earlier'}]},()=>{});assert.equal(requests.length,2);assert.equal(requests[1].model,'nvidia/nemotron-3-ultra-550b-a55b:free');assert.equal(requests[1].key,'Bearer legacy-test-only');assert.equal(JSON.parse(requests[1].messages[1].content).history[0].answer,'earlier');assert.equal(reply.__routing.fallbackReason,'response_validation');assert.equal(reply.__attempts,2)}finally{global.fetch=old}
});

test('malformed provider JSON gets one bounded free fallback without changing evidence',async()=>{
 const old=global.fetch,requests=[];
 try{
  global.fetch=async(url,opts)=>{requests.push(JSON.parse(opts.body));return new Response(JSON.stringify({choices:[{message:{content:requests.length===1?'not JSON':'{"answer":"recovered"}'}}]}))};
  const reply=await provider(env).json('Explain',{question:'متغیر چیست؟',evidence:{sources:[{id:'lesson:test',text:'Authorized text'}]}});
  assert.equal(reply.answer,'recovered');assert.equal(requests.length,2);assert.equal(reply.__routing.fallbackReason,'INVALID_AI_RESPONSE');
  assert.equal(requests[0].messages[1].content,requests[1].messages[1].content);
  requests.length=0;global.fetch=async()=>{requests.push(1);return new Response(JSON.stringify({choices:[{message:{content:'not JSON'}}]}))};
  await assert.rejects(provider(env).json('Explain',{}),/INVALID_AI_RESPONSE/);assert.equal(requests.length,4);
 }finally{global.fetch=old}
});

test('Persian student drafts and tutor reviews use the stable free route with the student chat key',async()=>{
 const old=global.fetch,requests=[];
 try{
  global.fetch=async(url,opts)=>{requests.push({key:opts.headers.authorization,...JSON.parse(opts.body)});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok"}'}}]}))};
  const client=provider(env).forTask('tutor',{});
  await client.json('Act as a student tutor',{question:'متغیر چیست؟'});
  await client.json('Independently check relevance',{question:'Explain a variable'});
  await client.json('Act as a student tutor',{question:'Explain a variable briefly'});
  for(const r of requests.slice(0,2)){assert.equal(r.model,'nvidia/nemotron-3-ultra-550b-a55b:free');assert.equal(r.key,'Bearer chat-test-only')}
  assert.match(requests[1].messages[0].content,/strict response-validation service/);assert.match(requests[1].messages[0].content,/Do NOT answer/);assert.equal(JSON.parse(requests[1].messages[1].content).responseLanguage,'English');assert.equal(requests[2].model,env.OPENROUTER_CHAT_MODEL);assert.equal(requests[2].key,'Bearer chat-test-only');
  assert.throws(()=>provider({...env,OPENROUTER_TUTOR_MODEL:'paid-model'}),/FREE_MODEL_REQUIRED/);
 }finally{global.fetch=old}
});

test('daily failover skips exhausted credentials, preserves evidence and respects opt out',async()=>{
 const old=global.fetch,keys=[];try{
 global.fetch=async(url,opts)=>{if(url.endsWith('/key'))return new Response('{}');keys.push(opts.headers.authorization);if(opts.headers.authorization!=='Bearer content-test-only')return new Response(JSON.stringify({error:{message:'daily quota exceeded'}}),{status:429});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"recovered","citations":[]}'}}]}))};
 const client=provider(env),r=await client.json('Explain',{question:'Hello',evidence:{sources:[{id:'lesson:owned'}]}});assert.equal(r.answer,'recovered');assert.equal(r.__routing.fallbackReason,'AI_DAILY_LIMIT');assert.equal(new Set(keys).size,keys.length);assert.equal(keys.length,3);
 keys.length=0;assert.equal((await client.json('Explain',{question:'Hello again'})).answer,'recovered');assert.deepEqual(keys,['Bearer content-test-only']);
 keys.length=0;await assert.rejects(provider({...env,OPENROUTER_FREE_FALLBACK:'off'}).json('Explain',{question:'Hello'}),/AI_DAILY_LIMIT/);assert.equal(keys.length,1);
 }finally{global.fetch=old}
});

test('credit exhaustion uses independent backup and cooldown avoids repeated empty-account requests',async()=>{
 const old=global.fetch,keys=[];try{
 global.fetch=async(url,opts)=>{keys.push(opts.headers.authorization);if(opts.headers.authorization==='Bearer chat-test-only')return new Response(JSON.stringify({error:{message:'insufficient credits'}}),{status:402});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"backup ready"}'}}]}))};
 const client=provider(env);for(const question of ['First question','Second question']){const result=await client.json('Explain',{question});assert.equal(result.answer,'backup ready');assert.equal(result.__routing.fallbackReason,'AI_CREDITS_REQUIRED')}
 assert.deepEqual(keys,['Bearer chat-test-only','Bearer legacy-test-only','Bearer legacy-test-only']);
 }finally{global.fetch=old}
});

test('resilient single-key route applies a total deadline; selected sources and web get a longer genuine-interactive budget',async()=>{
 const {routedProvider}=require('../lib/platform/ai-routing');const seen=[];
 const fake={embeddingModel:'local-keyword-v1',embed:async()=>[],search:async()=>[],json:async(i,d,o,deadline)=>{seen.push({deadline,now:Date.now(),d});return {answer:'ok'}}};
 const c=routedProvider({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'one-key'},null,()=>fake);
 await c.forTask('tutor',{resilient:true}).json('Answer',{question:'اسمز چیست؟'});
 await c.forTask('tutor',{resilient:true,webSearch:true}).json('Answer',{question:'اسمز چیست؟'});
 await c.forTask('conversation',{resilient:true,documentIds:['owned']}).json('Answer',{question:'Explain'});
 await c.forTask('author',{resilient:true}).json('Answer',{question:'Write a lesson'});
 assert.ok(seen[0].deadline-seen[0].now>=11900&&seen[0].deadline-seen[0].now<=12000);
 assert.ok(seen[1].deadline-seen[1].now>=21900&&seen[2].deadline-seen[2].now>=21900);
 assert.equal(seen[3].deadline,0);
});
test('failed primary stays cooled after backup success, but independent healthy backup is still used',async()=>{
 const old=global.fetch,keys=[];try{
 global.fetch=async(url,opts)=>{const p=JSON.parse(opts.body);keys.push(opts.headers.authorization);assert.deepEqual(p.provider.max_price,{prompt:0,completion:0});if(opts.headers.authorization==='Bearer chat-test-only')throw TypeError('fetch failed');return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok","citations":[]}'}}]}))};
 const c=provider(env);
 for(const question of ['اسمز چیست؟','آنزیم چیست؟'])assert.equal((await c.forTask('tutor',{resilient:true},'student:course').json('Answer',{question,evidence:{sources:[{id:'course:owned',text:'Approved evidence'}]}})).answer,'ok');
 assert.deepEqual(keys,['Bearer chat-test-only','Bearer legacy-test-only','Bearer legacy-test-only']);
 }finally{global.fetch=old}
});
test('split route reserves a fallback slice within one resilient deadline without issuing parallel inference',async()=>{
 const {routedProvider}=require('../lib/platform/ai-routing'),seen=[];let active=0,peak=0;
 const create=e=>({embeddingModel:'local-keyword-v1',embed:async()=>[],search:async()=>[],async json(i,d,o,deadline){active++;peak=Math.max(peak,active);seen.push({model:e.OPENROUTER_CHAT_MODEL,deadline,now:Date.now()});try{if(seen.length===1)throw Object.assign(Error('AI_TIMEOUT'),{name:'TimeoutError'});return {answer:'recovered'}}finally{active--}}});
 const c=routedProvider(env,null,create).forTask('tutor',{resilient:true});assert.equal((await c.json('Answer',{question:'Explain acceleration'})).answer,'recovered');assert.equal(seen.length,2);assert.equal(peak,1);assert.ok(seen[1].deadline-seen[0].deadline>=3400);assert.ok(seen[1].deadline-seen[1].now<=12000);
});
test('one-minute quota stops same-key retry, still supports recovery after cooldown without paid calls',async()=>{
 const old=global.fetch;let calls=0;try{
 global.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:'per minute quota exceeded'}}),{status:429,headers:{'retry-after':'60'}})};
 const c=provider({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:'test'});for(let n=0;n<2;n++)await assert.rejects(c.forTask('tutor',{resilient:true}).json('Answer',{question:'Explain'}),/AI_RATE_LIMITED/);assert.equal(calls,1);
 }finally{global.fetch=old}
});
test('interactive alternate free model handles provider failure and validation repair without requiring course evidence',async()=>{
 const old=global.fetch,seen=[];
 try{
 global.fetch=async(url,opts)=>{const p=JSON.parse(opts.body);seen.push(p.model);assert.equal(p.provider.max_price.prompt,0);if(seen.length===1)return new Response('{}',{status:503});return new Response(JSON.stringify({choices:[{message:{content:'{"answer":"General knowledge answer","basis":"general","citations":[],"needsTeacher":false}'}}]}))};
 const alt='google/gemma-4-26b-a4b-it:free',c=provider({...env,OPENROUTER_ALTERNATE_MODEL:alt}).forTask('tutor',{resilient:true});
 const r=await c.json('Answer the general question',{question:'فعل و فاعل چه هستند؟',evidence:{sources:[]}});assert.equal(r.basis,'general');assert.deepEqual(seen,['nvidia/nemotron-3-ultra-550b-a55b:free',alt]);assert.equal(r.__routing.usedFreeFallback,true);
 const repaired=await c.repairJson('Answer the general question',{question:'یک توضیح دیگر بده',evidence:{sources:[]}});assert.equal(repaired.basis,'general');assert.equal(seen.at(-1),alt);
 assert.throws(()=>provider({...env,OPENROUTER_ALTERNATE_MODEL:'paid-model'}),/FREE_MODEL_REQUIRED/);
 }finally{global.fetch=old}
});
