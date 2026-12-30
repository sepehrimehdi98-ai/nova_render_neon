'use strict';
// Stage preflight: local checks only. NEVER print env values or request network.
function preflight(e){
 const failures=[];const m='nvidia/nemotron-3.5-super-vl:free';
 const required={AI_PROVIDER:'openrouter',OPENROUTER_CHAT_MODEL:m,OPENROUTER_CONTENT_MODEL:m,OPENROUTER_TUTOR_MODEL:m,OPENROUTER_FALLBACK_MODEL:m,OPENROUTER_FREE_ONLY:'true',OPENROUTER_FREE_FALLBACK:'off',AI_WEB_ENABLED:'false'};
 for(const [k,v] of Object.entries(required))if(e[k]!==v)failures.push(k+': invalid stage setting');
 if(!e.OPENROUTER_API_KEY)failures.push('OPENROUTER_API_KEY: missing stage credential');
 if(e.OPENROUTER_EMBEDDING_MODEL)failures.push('OPENROUTER_EMBEDDING_MODEL: must be unset in free-only stage');
 if(!e.DATABASE_URL)failures.push('DATABASE_URL: missing isolated stage database');
 if(e.NOVA_VOICE_ENABLED==='true'){
  const p=e.NOVA_VOICE_PROVIDER||'portable';
  if(!['portable','modal-stage'].includes(p))failures.push('NOVA_VOICE_PROVIDER: invalid');
  let u;try{u=new URL(e.NOVA_VOICE_ORIGIN)}catch{}
  if(!u||u.protocol!=='https:'||u.origin!==e.NOVA_VOICE_ORIGIN||u.username||u.password||u.port||!u.hostname.includes('.')||/^(?:localhost|\d+\.\d+\.\d+\.\d+)$/.test(u.hostname))failures.push('NOVA_VOICE_ORIGIN: invalid HTTPS origin');
  if(!/^[A-Za-z0-9_-]{32,128}$/.test(e.NOVA_VOICE_SHARED_SECRET||''))failures.push('NOVA_VOICE_SHARED_SECRET: missing or invalid');
  if(p==='modal-stage'&&(!u?.hostname.endsWith('.modal.run')||!/^[A-Za-z0-9_-]{8,256}$/.test(e.NOVA_MODAL_PROXY_KEY||'')||!/^[A-Za-z0-9_-]{16,256}$/.test(e.NOVA_MODAL_PROXY_SECRET||'')))failures.push('Modal proxy auth: missing or invalid');
  if(p==='portable'&&(e.NOVA_MODAL_PROXY_KEY||e.NOVA_MODAL_PROXY_SECRET))failures.push('Modal proxy auth: remove unused provider secrets');
 }else failures.push('NOVA_VOICE_ENABLED: disabled (expected before authorization)');
 return {ok:failures.length===0,failures};
}
if(require.main===module){const r=preflight(process.env);console.log(JSON.stringify(r));process.exitCode=r.ok?0:1;}
module.exports={preflight};
