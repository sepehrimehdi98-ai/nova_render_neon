'use strict';
const ULTRA='nvidia/nemotron-3-ultra-550b-a55b:free';
function configured(env=process.env){return env.AI_PROVIDER==='openrouter'?Boolean(env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_CONTENT_API_KEY||env.OPENROUTER_API_KEY):Boolean(env.LIARA_AI_API_KEY&&env.LIARA_AI_CHAT_MODEL);}
function contentTask(kind,input={}){return ['document','author','review','index'].includes(kind)||Boolean(input.documentIds?.length)||kind==='block'&&Boolean(input.intent==='proposal'||input.intent==='summary'||input.blockTypes?.length||input.target);}
function contentRequest(instruction,data={}){return require('./response-style').responseStyle(data.question,data.purpose).language==='Persian'||/^(Independently|Check source|Refine|Act as a teacher author)/.test(instruction)||data.intent==='proposal'||data.intent==='summary'||Boolean(data.blockTypes?.length||data.selectedDocuments?.length||data.document)||Boolean(Array.isArray(data.evidence)&&data.evidence.some(e=>e.documentId));}
function routedProvider(env,signal,create){
 if(env.AI_PROVIDER!=='openrouter'||!env.OPENROUTER_CHAT_API_KEY&&!env.OPENROUTER_CONTENT_API_KEY)return create(env,signal);
 const clients=new Map(),quotas=new Map(),pending=new Map(),cache=require('./ai-efficiency').validatedCache();
 function route(name){
  if(clients.has(name))return clients.get(name);
  // Student drafting and review share the existing chat account quota; teacher content stays separate.
  const specific=name==='reserve-chat'?env.OPENROUTER_CHAT_API_KEY:name==='reserve-content'?env.OPENROUTER_CONTENT_API_KEY:name==='tutor'?(env.OPENROUTER_TUTOR_API_KEY||env.OPENROUTER_CHAT_API_KEY):name==='content'?env.OPENROUTER_CONTENT_API_KEY:env.OPENROUTER_CHAT_API_KEY;
  const key=name==='ultra'?env.OPENROUTER_API_KEY:specific||env.OPENROUTER_API_KEY||env.OPENROUTER_CHAT_API_KEY||env.OPENROUTER_CONTENT_API_KEY;
  const model=['reserve-chat','reserve-content'].includes(name)?(env.OPENROUTER_FALLBACK_MODEL||ULTRA):name==='tutor'?(env.OPENROUTER_TUTOR_MODEL||env.OPENROUTER_FALLBACK_MODEL||ULTRA):name==='ultra'?(env.OPENROUTER_FALLBACK_MODEL||ULTRA):name==='content'?(env.OPENROUTER_CONTENT_MODEL||'nvidia/nemotron-3.5-super-vl:free'):(env.OPENROUTER_CHAT_MODEL||'nvidia/nemotron-3.5-lightning:free');
  const fingerprint=require('node:crypto').createHash('sha256').update(key).digest('hex');if(!quotas.has(fingerprint))quotas.set(fingerprint,{dailyUntil:0,minuteUntil:0});
  const client=create({...env,__novaQuotaState:quotas.get(fingerprint),OPENROUTER_API_KEY:key,OPENROUTER_CHAT_MODEL:model,OPENROUTER_FREE_FALLBACK:'off',__novaRouted:true},signal);
  const value={client,model,key};clients.set(name,value);return value;
 }
 // Validate configured routes at startup, including the free-only guard.
 route('chat');route('content');route('tutor');
 function requestRoute(task,instruction,data){const content=contentRequest(instruction,data);return ['ultra','reserve-chat','reserve-content'].includes(task)?task:task==='tutor-documents'?'tutor':task==='tutor'?(content?'tutor':'chat'):content?'content':task||'chat';}
 function view(task,scope,deadline=0){return {
  embeddingModel:route('chat').client.embeddingModel,
  embed:texts=>route('chat').client.embed(texts),
  search:topic=>route('chat').client.search(topic),
  forTask:(kind,input,scope)=>view(kind==='tutor'?(input.documentIds?.length?'tutor-documents':'tutor'):contentTask(kind,input)?'content':'chat',scope,input.resilient&&['tutor','conversation'].includes(kind)?Date.now()+12000:0),
  rememberValidated:(instruction,data,value)=>cache.put(cache.key(scope,instruction,data),value),
  invalidateResponse:(instruction,data)=>cache.delete(cache.key(scope,instruction,data)),
  async repairJson(instruction,data,online=false){
   if(env.OPENROUTER_FREE_FALLBACK==='off')return view(task,scope,deadline).json(instruction,data,online);
   const original=requestRoute(task,instruction,data),preferred=task?.startsWith('tutor')?'tutor-documents':env.OPENROUTER_API_KEY?'ultra':requestRoute(task,instruction,data);
   const result=await view(preferred,scope,deadline).json(instruction,{...data,repairRequested:true},online),copy={...result};Object.defineProperty(copy,'__routing',{value:{...result.__routing,requestedModel:route(original).model,route:original,usedFreeFallback:true,fallbackReason:'response_validation'},enumerable:false});return copy;
  },
  async json(instruction,data,online=false){
   if(online)throw Error('WEB_NOT_CONFIGURED');const cacheKey=cache.key(scope,instruction,data),cached=cache.get(cacheKey);if(cached)return cached;
   if(cacheKey&&pending.has(cacheKey))return pending.get(cacheKey).then(value=>{const copy={...value};if(value.__routing)Object.defineProperty(copy,'__routing',{value:{...value.__routing,coalesced:true},enumerable:false});return copy});
   const work=(async()=>{
   const name=requestRoute(task,instruction,data),primary=route(name);
   let lastError;const tried=new Set(),exhausted=new Set();
   for(const candidate of [name,...(env.OPENROUTER_FREE_FALLBACK==='off'?[]:['ultra','reserve-chat','reserve-content'])]){
    if(candidate==='ultra'&&!env.OPENROUTER_API_KEY||candidate==='reserve-chat'&&!env.OPENROUTER_CHAT_API_KEY||candidate==='reserve-content'&&!env.OPENROUTER_CONTENT_API_KEY)continue;
    const current=route(candidate),identity=current.key+'\0'+current.model;
    if(tried.has(identity)||exhausted.has(current.key))continue;
    tried.add(identity);
    try{
     if(deadline&&Date.now()>=deadline)throw Object.assign(Error('AI_TIMEOUT'),{name:'TimeoutError'});
     const result=await current.client.json(instruction,data,online,deadline);
     if(candidate===name)return result;
     const copy={...result};Object.defineProperty(copy,'__routing',{value:{...result.__routing,requestedModel:primary.model,route:name,usedFreeFallback:true,fallbackReason:lastError.message},enumerable:false});return copy;
    }catch(error){
     const retryable=['TimeoutError','AbortError'].includes(error.name)||['AI_DAILY_LIMIT','AI_CREDITS_REQUIRED','AI_RATE_LIMITED','AI_PROVIDER_UNAVAILABLE','AI_MODEL_UNAVAILABLE','INVALID_AI_RESPONSE'].includes(error.message);
     if(!retryable||signal?.aborted||deadline&&Date.now()>=deadline)throw error;
     if(['AI_DAILY_LIMIT','AI_CREDITS_REQUIRED'].includes(error.message))exhausted.add(current.key);lastError=error;
    }
   }
   throw lastError||Error('AI_NOT_CONFIGURED');
   })();if(cacheKey)pending.set(cacheKey,work);try{return await work}finally{if(cacheKey&&pending.get(cacheKey)===work)pending.delete(cacheKey)}
  }
 };}
 return view();
}
module.exports={configured,contentTask,contentRequest,routedProvider};
