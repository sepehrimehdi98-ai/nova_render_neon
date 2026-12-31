'use strict';
// OpenRouter paid text is explicitly opted in, never inferred from a credit balance.
// The provider's key limit is verified before billable generation. No secret is logged.
function isFree(model){return typeof model==='string'&&(model.endsWith(':free')||model==='openrouter/free');}
function positive(env,name){const raw=env[name];const v=typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN;if(!Number.isFinite(v)||v<=0)throw Error('PAID_AI_LIMITS_REQUIRED');return v;}
function paidPolicy(env,model){
 if(isFree(model))return null;
 if(env.OPENROUTER_FREE_ONLY!=='false')throw Error('FREE_MODEL_REQUIRED');
 if(!env.OPENROUTER_PAID_API_KEY||[env.OPENROUTER_CHAT_API_KEY,env.OPENROUTER_CONTENT_API_KEY,env.OPENROUTER_TUTOR_API_KEY,env.__novaLegacyKey].filter(Boolean).includes(env.OPENROUTER_PAID_API_KEY))throw Error('PAID_AI_SEPARATE_KEY_REQUIRED');
 if(!/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*(?::[a-z0-9_.-]+)?$/i.test(model)||model.startsWith('openrouter/'))throw Error('PAID_AI_EXACT_MODEL_REQUIRED');
 return {key:env.OPENROUTER_PAID_API_KEY,limit:positive(env,'OPENROUTER_PAID_KEY_LIMIT_USD'),maxPrice:{prompt:positive(env,'OPENROUTER_PAID_MAX_PROMPT_PER_MILLION'),completion:positive(env,'OPENROUTER_PAID_MAX_COMPLETION_PER_MILLION'),request:0}};
}
function guard(policy,state={},signal){
 if(!policy)return async()=>{};
 return async deadline=>{
  if(deadline&&Date.now()>=deadline)throw Object.assign(Error('AI_TIMEOUT'),{name:'TimeoutError'});
  if(state.paidVerifiedUntil>Date.now())return;
  if(state.paidBlockedUntil>Date.now())throw Error('AI_CREDITS_REQUIRED');
  if(!state.paidProbe){
   state.paidProbe=(async()=>{
    try{
     const ms=deadline?Math.max(1,Math.min(1500,deadline-Date.now())):1500;
     const r=await fetch('https://openrouter.ai/api/v1/key',{method:'GET',redirect:'error',headers:{authorization:'Bearer '+policy.key},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(ms)]):AbortSignal.timeout(ms)});
     if(!r.ok)throw Error('AI_CREDITS_REQUIRED');
     let n=0,parts=[];for await(const part of r.body||[]){n+=part.length;if(n>65536)throw Error('AI_CREDITS_REQUIRED');parts.push(Buffer.from(part));}
     const d=JSON.parse(Buffer.concat(parts).toString('utf8')).data;
     // All-time key cap, not an automatically replenished budget. Unknown fields fail closed.
     if(!d||!Number.isFinite(d.limit)||d.limit<=0||d.limit>policy.limit||!Number.isFinite(d.limit_remaining)||d.limit_remaining<=0||d.limit_reset!==null)throw Error('AI_CREDITS_REQUIRED');
     state.paidVerifiedUntil=Date.now()+30000;
    }catch{state.paidBlockedUntil=Date.now()+15000;throw Error('AI_CREDITS_REQUIRED');}
    finally{state.paidProbe=null;}
   })();
  }
  await state.paidProbe;
  if(deadline&&Date.now()>=deadline)throw Object.assign(Error('AI_TIMEOUT'),{name:'TimeoutError'});
 };
}
module.exports={isFree,paidPolicy,guard};
