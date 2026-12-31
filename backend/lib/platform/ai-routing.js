'use strict';
const {isFree,paidPolicy}=require('./paid-ai-policy');
const ULTRA='nvidia/nemotron-3-ultra-550b-a55b:free';
function configured(env=process.env){return env.AI_PROVIDER==='openrouter'?Boolean(env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_CONTENT_API_KEY||env.OPENROUTER_API_KEY||env.OPENROUTER_FREE_ONLY==='false'&&env.OPENROUTER_PAID_API_KEY):Boolean(env.LIARA_AI_API_KEY&&env.LIARA_AI_CHAT_MODEL);}
function contentTask(kind,input={}){return ['document','author','review','index'].includes(kind)||Boolean(input.documentIds?.length)||kind==='block'&&Boolean(input.intent==='proposal'||input.intent==='summary'||input.blockTypes?.length||input.target);}
function contentRequest(instruction,data={}){return require('./response-style').responseStyle(data.question,data.purpose).language==='Persian'||/^(Independently|Check source|Refine|Act as a teacher author)/.test(instruction)||data.intent==='proposal'||data.intent==='summary'||Boolean(data.blockTypes?.length||data.selectedDocuments?.length||data.document)||Boolean(Array.isArray(data.evidence)&&data.evidence.some(e=>e.documentId));}
function taskDeadline(kind,input={},policy={}){
 // An opt-in interactive budget, not a blanket limit on teacher authoring/index jobs.
 // Web and selected-file requests need genuine retrieval and review time.
 if(!input.resilient||!['tutor','conversation'].includes(kind))return 0;
 const detailed=require('./response-style').responseStyle(input.question,input.purpose).detail==='detailed';
 const normal=Date.now()+(input.webSearch||input.publicTopic||input.links?.length||input.documentIds?.length||detailed?22000:12000);
 return policy.localReady===true&&Number.isFinite(policy.deadline)?Math.min(normal,policy.deadline):normal;
}
function transient(error){return ['TimeoutError','AbortError'].includes(error?.name)||['AI_PROVIDER_UNAVAILABLE','AI_MODEL_UNAVAILABLE'].includes(error?.message);}
function timeout(){return Object.assign(Error('AI_TIMEOUT'),{name:'TimeoutError'});}
function singleView(client,signal){
 const cache=require('./ai-efficiency').validatedCache(),pending=new Map();let outageUntil=0;
 function view(scope,deadline=0,localReady=false){return {
  embeddingModel:client.embeddingModel,embed:client.embed.bind(client),search:client.search.bind(client),
  forTask:(kind,input,scope,policy={})=>view(scope,taskDeadline(kind,input,policy),policy.localReady===true),
  rememberValidated:(instruction,data,value)=>cache.put(cache.key(scope,instruction,data),value),
  invalidateResponse:(instruction,data)=>cache.delete(cache.key(scope,instruction,data)),
  async json(instruction,data,online=false){
   if(online)throw Error('WEB_NOT_CONFIGURED');
   const key=cache.key(scope,instruction,data),hit=cache.get(key);if(hit)return hit;
   if(deadline&&Date.now()>=deadline)throw timeout();
   if(deadline&&Date.now()<outageUntil)throw Object.assign(Error('AI_PROVIDER_UNAVAILABLE'),{fallbackReason:'local_circuit_open'});
   // Do not share an in-flight call across unequal interactive budgets.
   const pendingKey=key&&key+':'+deadline;
   if(pendingKey&&pending.has(pendingKey))return pending.get(pendingKey).then(value=>{const copy={...value};if(value.__routing)Object.defineProperty(copy,'__routing',{value:{...value.__routing,coalesced:true},enumerable:false});return copy});
   const request=(async()=>{try{const result=await client.json(instruction,data,online,deadline,{localReady});outageUntil=0;return result}catch(error){if(deadline&&transient(error)&&!signal?.aborted&&!(localReady&&['TimeoutError','AbortError'].includes(error?.name)))outageUntil=Date.now()+30000;throw error;}})();
   if(pendingKey)pending.set(pendingKey,request);try{return await request}finally{if(pendingKey&&pending.get(pendingKey)===request)pending.delete(pendingKey)}
  }
 };}
 return view();
}
function routedProvider(env,signal,create){
 if(env.AI_PROVIDER!=='openrouter'||!env.OPENROUTER_CHAT_API_KEY&&!env.OPENROUTER_CONTENT_API_KEY)return singleView(create(env,signal),signal);
 if(env.OPENROUTER_FALLBACK_MODEL&&!isFree(env.OPENROUTER_FALLBACK_MODEL))throw Error('FREE_MODEL_REQUIRED');
 const clients=new Map(),quotas=new Map(),pending=new Map(),outages=new Map(),cache=require('./ai-efficiency').validatedCache();
 function route(name){
  if(clients.has(name))return clients.get(name);
  // Student drafting and review share the existing chat account quota; teacher content stays separate.
  const specific=name==='alternate'?(env.OPENROUTER_API_KEY||env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_CONTENT_API_KEY):name==='reserve-chat'?env.OPENROUTER_CHAT_API_KEY:name==='reserve-content'?env.OPENROUTER_CONTENT_API_KEY:name==='tutor'?(env.OPENROUTER_TUTOR_API_KEY||env.OPENROUTER_CHAT_API_KEY):name==='content'?env.OPENROUTER_CONTENT_API_KEY:env.OPENROUTER_CHAT_API_KEY;
  let key=name==='ultra'?env.OPENROUTER_API_KEY:specific||env.OPENROUTER_API_KEY||env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_CONTENT_API_KEY;
  const model=name==='alternate'?env.OPENROUTER_ALTERNATE_MODEL:['reserve-chat','reserve-content'].includes(name)?(env.OPENROUTER_FALLBACK_MODEL||ULTRA):name==='tutor'?(env.OPENROUTER_TUTOR_MODEL||env.OPENROUTER_FALLBACK_MODEL||ULTRA):name==='ultra'?(env.OPENROUTER_FALLBACK_MODEL||ULTRA):name==='content'?(env.OPENROUTER_CONTENT_MODEL||'nvidia/nemotron-3.5-super-vl:free'):(env.OPENROUTER_CHAT_MODEL||'nvidia/nemotron-3.5-lightning:free');
  const policy=paidPolicy({...env,__novaLegacyKey:env.OPENROUTER_API_KEY},model);if(policy)key=policy.key;
  if(!key)throw Error('AI_NOT_CONFIGURED');
  const fingerprint=require('node:crypto').createHash('sha256').update(key).update(isFree(model)?':free':':paid').digest('hex');if(!quotas.has(fingerprint))quotas.set(fingerprint,{dailyUntil:0,minuteUntil:0});
  const client=create({...env,__novaQuotaState:quotas.get(fingerprint),__novaLegacyKey:env.OPENROUTER_API_KEY||'',OPENROUTER_API_KEY:key,OPENROUTER_CHAT_MODEL:model,OPENROUTER_FREE_FALLBACK:'off',__novaRouted:true},signal);
  const value={client,model,key};clients.set(name,value);return value;
 }
 // Validate configured routes at startup, including the free-only guard.
 route('chat');route('content');route('tutor');if(env.OPENROUTER_ALTERNATE_MODEL)route('alternate');
 function requestRoute(task,instruction,data){const content=contentRequest(instruction,data);return ['alternate','ultra','reserve-chat','reserve-content'].includes(task)?task:task==='tutor-documents'?'tutor':task==='tutor'?(content?'tutor':'chat'):content?'content':task||'chat';}
 function view(task,scope,deadline=0,localReady=false){return {
  embeddingModel:route('chat').client.embeddingModel,
  embed:texts=>route('chat').client.embed(texts),
  search:topic=>route('chat').client.search(topic),
  forTask:(kind,input,scope,policy={})=>view(kind==='tutor'?(input.documentIds?.length?'tutor-documents':'tutor'):contentTask(kind,input)?'content':'chat',scope,taskDeadline(kind,input,policy),policy.localReady===true),
  rememberValidated:(instruction,data,value)=>cache.put(cache.key(scope,instruction,data),value),
  invalidateResponse:(instruction,data)=>cache.delete(cache.key(scope,instruction,data)),
  async repairJson(instruction,data,online=false){
   if(env.OPENROUTER_FREE_FALLBACK==='off')return view(task,scope,deadline,localReady).json(instruction,data,online);
   const original=requestRoute(task,instruction,data);let preferred=deadline&&env.OPENROUTER_ALTERNATE_MODEL?'alternate':task?.startsWith('tutor')?'tutor-documents':env.OPENROUTER_API_KEY?'ultra':requestRoute(task,instruction,data);
   if(!isFree(route(preferred).model)&&preferred!==original)preferred=original;
   const result=await view(preferred,scope,deadline,localReady).json(instruction,{...data,repairRequested:true},online),copy={...result};Object.defineProperty(copy,'__routing',{value:{...result.__routing,requestedModel:route(original).model,route:original,usedFreeFallback:isFree(route(preferred).model)&&preferred!==original,fallbackReason:'response_validation'},enumerable:false});return copy;
  },
  async json(instruction,data,online=false){
   if(online)throw Error('WEB_NOT_CONFIGURED');const cacheKey=cache.key(scope,instruction,data),cached=cache.get(cacheKey);if(cached)return cached;
   const pendingKey=cacheKey&&cacheKey+':'+deadline;if(pendingKey&&pending.has(pendingKey))return pending.get(pendingKey).then(value=>{const copy={...value};if(value.__routing)Object.defineProperty(copy,'__routing',{value:{...value.__routing,coalesced:true},enumerable:false});return copy});
   const work=(async()=>{
   const name=requestRoute(task,instruction,data),primary=route(name);
   let lastError;const tried=new Set(),exhausted=new Set();let circuitSkipped=0;
   const candidates=[name,...(env.OPENROUTER_FREE_FALLBACK==='off'?[]:[...(deadline&&env.OPENROUTER_ALTERNATE_MODEL?['alternate']:[]),'ultra','reserve-chat','reserve-content'])].filter(candidate=>!(candidate==='ultra'&&!env.OPENROUTER_API_KEY||candidate==='reserve-chat'&&!env.OPENROUTER_CHAT_API_KEY||candidate==='reserve-content'&&!env.OPENROUTER_CONTENT_API_KEY));
   const eligible=candidates.filter(candidate=>candidate===name||isFree(route(candidate).model));
   const identities=new Set(eligible.map(candidate=>{const c=route(candidate);return c.key+'\0'+c.model}));
   for(const candidate of eligible){
    const current=route(candidate),identity=current.key+'\0'+current.model;
    if(tried.has(identity)||exhausted.has(current.key))continue;
    tried.add(identity);
    if(deadline&&(outages.get(identity)||0)>Date.now()){circuitSkipped++;lastError=Object.assign(Error('AI_PROVIDER_UNAVAILABLE'),{fallbackReason:'local_circuit_open'});if(localReady)throw lastError;continue;}
    try{
     if(deadline&&Date.now()>=deadline)throw timeout();
     // Leave a bounded opportunity for a distinct backup route, rather than letting a
     // stalled primary spend the entire interactive deadline. No parallel inference.
     const left=deadline-Date.now(),attemptDeadline=deadline&&candidate===name&&identities.size>1&&left>7000?Date.now()+Math.max(5000,left-3500):deadline;
     const result=await current.client.json(instruction,data,online,attemptDeadline,{localReady});outages.delete(identity);
     if(candidate===name)return result;
     const copy={...result};Object.defineProperty(copy,'__routing',{value:{...result.__routing,requestedModel:primary.model,route:name,usedFreeFallback:true,fallbackReason:lastError.message},enumerable:false});return copy;
    }catch(error){
     const retryable=['TimeoutError','AbortError'].includes(error.name)||['AI_DAILY_LIMIT','AI_CREDITS_REQUIRED','AI_RATE_LIMITED','AI_PROVIDER_UNAVAILABLE','AI_MODEL_UNAVAILABLE','INVALID_AI_RESPONSE'].includes(error.message);
     if(deadline&&transient(error)&&!signal?.aborted&&!(localReady&&['TimeoutError','AbortError'].includes(error?.name)))outages.set(identity,Date.now()+30000);
     if(localReady||!retryable||signal?.aborted||deadline&&Date.now()>=deadline)throw error;
     if(['AI_DAILY_LIMIT','AI_CREDITS_REQUIRED'].includes(error.message))exhausted.add(current.key);lastError=error;
    }
   }
   if(circuitSkipped&&circuitSkipped===tried.size)throw Object.assign(Error('AI_PROVIDER_UNAVAILABLE'),{fallbackReason:'local_circuit_open'});throw lastError||Error('AI_NOT_CONFIGURED');
   })();if(pendingKey)pending.set(pendingKey,work);try{return await work}finally{if(pendingKey&&pending.get(pendingKey)===work)pending.delete(pendingKey)}
  }
 };}
 return view();
}
module.exports={configured,contentTask,contentRequest,routedProvider,taskDeadline};
