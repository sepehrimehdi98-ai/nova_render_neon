'use strict';
// Optional local Qwen3 embedding service. This does not generate answer prose.
// An unavailable or low-confidence model must not weaken the existing fallback.
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {semanticCandidates}=require('./local-reasoner');
const MODEL='qwen3-embedding-0.6b-local', cache=new Map(), MAX_CACHE=256;
let busy=false,backoffUntil=0;
function cosine(a,b){if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||!a.length)return -1;let dot=0,aa=0,bb=0;for(let i=0;i<a.length;i++){if(!Number.isFinite(a[i])||!Number.isFinite(b[i]))return -1;dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}return aa&&bb?dot/Math.sqrt(aa*bb):-1;}
function config(env){if(env.NOVA_LOCAL_QWEN_ENABLED!=='true')return null;try{const u=new URL(env.NOVA_LOCAL_QWEN_URL||'http://127.0.0.1:17891/v1/embeddings');if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.username||u.password||u.search||u.hash||u.pathname!=='/v1/embeddings'||!u.port)return null;return {url:u.href,timeout:Math.max(300,Math.min(2500,Number(env.NOVA_LOCAL_QWEN_TIMEOUT_MS)||1800)),key:env.NOVA_LOCAL_QWEN_KEY||''};}catch{return null;}}
function keyOf(cfg,s){return createHash('sha256').update(cfg.url+'\n'+MODEL+'\n'+s).digest('hex')}
async function embeddings(inputs,cfg,signal,fetcher){
 const out=new Map(),missing=[];
 for(const input of [...new Set(inputs)]){const k=keyOf(cfg,input);if(cache.has(k))out.set(input,cache.get(k));else missing.push(input);}
 if(missing.length){
  const r=await fetcher(cfg.url,{method:'POST',redirect:'error',headers:{'content-type':'application/json',...(cfg.key?{authorization:'Bearer '+cfg.key}:{})},body:JSON.stringify({model:MODEL,input:missing,encoding_format:'float'}),signal});
  if(!r.ok)throw Error('LOCAL_EMBEDDING_UNAVAILABLE');
  const chunks=[];let size=0;for await(const chunk of r.body||[]){size+=chunk.length;if(size>400000)throw Error('LOCAL_EMBEDDING_LIMIT');chunks.push(Buffer.from(chunk));}
  const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8')),rows=parsed.data;
  if(!Array.isArray(rows)||rows.length!==missing.length)throw Error('LOCAL_EMBEDDING_SHAPE');
  const indices=new Set();
  for(const row of rows){const a=row.embedding,i=row.index;if(!Number.isInteger(i)||i<0||i>=missing.length||indices.has(i)||!Array.isArray(a)||a.length<64||a.length>4096||a.some(x=>!Number.isFinite(x))||cosine(a,a)<.99)throw Error('LOCAL_EMBEDDING_SHAPE');indices.add(i);const input=missing[i];out.set(input,a);}
  // Cache only source passages, never student questions. Key includes content.
  for(const input of missing.slice(1)){if(input.startsWith('Instruct:'))continue;const k=keyOf(cfg,input);cache.set(k,out.get(input));if(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value);}
 }
 return inputs.map(x=>out.get(x));
}
async function refineLocalAnswer({question,sources,history=[],base,env=process.env,fetcher=global.fetch}={}){
 const cfg=config(env);
 if(!cfg||busy||Date.now()<backoffUntil||base?.mode!=='local-grounded'||base.basis!=='no_matching_source'||base.reason!=='no_topic_anchor')return base;
 const candidates=semanticCandidates({question,sources,history});if(!candidates.length)return base;
 const query='Instruct: Retrieve a passage that directly answers the educational question.\nQuery: '+question;
 const texts=candidates.map(c=>c.title+'\n'+c.passage);
 const start=performance.now();busy=true;
 try{
  const [q,...vectors]=await embeddings([query,...texts],cfg,AbortSignal.timeout(cfg.timeout),fetcher);
  const ranked=candidates.map((c,i)=>({...c,score:cosine(q,vectors[i])})).sort((a,b)=>b.score-a.score);
  const chosen=ranked[0],other=ranked.find(x=>x.sourceId!==chosen?.sourceId);
  if(!chosen||chosen.score<.57||other&&chosen.score-other.score<.04)return base;
  if(require('./local-answer-check').localAnswerIssue(question,{basis:'sources',answer:chosen.answer,sources:[chosen.source],verification:'model-selected-extractive'},{history}))return base;
  return {...base,answer:chosen.answer,basis:'sources',sources:[chosen.source],needsTeacher:false,verification:'model-selected-extractive',reason:'local_semantic_evidence',routing:{servedModel:MODEL,providerCalls:0,localModelMs:Math.round(performance.now()-start)}};
 }catch{backoffUntil=Date.now()+15000;return base;}finally{busy=false;}
}
module.exports={refineLocalAnswer,cosine,config};
