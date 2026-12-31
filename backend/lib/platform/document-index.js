"use strict";
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
const {queryTerms,lexicalScore}=require('./retrieval-terms');
function extract(document){
 if(!document||!['text/plain','text/markdown'].includes(document.mime)||typeof document.text!=='string')throw Error('DOCUMENT_FORMAT_UNSUPPORTED');
 const text=document.text.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim();
 if(text.length<20||text.length>16000)throw Error('DOCUMENT_SIZE_INVALID');return text;
}
function chunks(body){const result=[];for(let start=0;start<body.length;start+=1600)result.push(body.slice(start,start+1800));return result;}
function cosine(a,b){if(a.length!==b.length)return 0;const norm=Math.hypot(...a)*Math.hypot(...b);return norm?a.reduce((s,x,i)=>s+x*b[i],0)/norm:0;}
function validate(vectors,count){if(!Array.isArray(vectors)||vectors.length!==count||vectors.some(v=>!Array.isArray(v)||!v.length||v.length>8192||v.length!==vectors[0].length||v.some(x=>!Number.isFinite(x))))throw Error('INVALID_EMBEDDINGS');}
async function syncSource(store,source,client){
 const allowed=await store.tx(q=>q.one("SELECT id FROM nova_ai_sources WHERE id=? AND course_id=? AND status='approved'",[source.id,source.course_id]));if(!allowed)return [];
 const model=client.embeddingModel||'configured',digest=hash(source.title+'\n'+source.body),parts=chunks(source.title+'\n'+source.body);
 const previous=await store.tx(q=>q.all('SELECT * FROM nova_ai_chunks WHERE source_id=? AND model=? AND content_hash=?',[source.id,model,digest]));
 if(previous.length===parts.length)return previous;
 const vectors=await client.embed(parts);validate(vectors,parts.length);
 return store.tx(async q=>{
  const current=await q.one('SELECT * FROM nova_ai_sources WHERE id=? AND course_id=?',[source.id,source.course_id]);
  if(!current||current.status!=='approved'||hash(current.title+'\n'+current.body)!==digest)return [];
  await q.run('DELETE FROM nova_ai_chunks WHERE source_id=?',[source.id]);const rows=[];
  for(let i=0;i<parts.length;i++){const row={id:hash(source.id+model+digest+i),course_id:source.course_id,source_id:source.id,content_hash:digest,model,body:parts[i],vector_json:JSON.stringify(vectors[i]),updated_at:new Date().toISOString()};await q.run('INSERT INTO nova_ai_chunks VALUES(?,?,?,?,?,?,?,?)',Object.values(row));rows.push(row);}return rows;
 });
}
// A lesson is explicitly chosen; preserve its most relevant text, not an unbounded JSON dump.
function lessonEvidence(lesson,question){
 if(!lesson)return null;
 const text=JSON.stringify(lesson),excerpt=require('./retrieval-terms').bestExcerpt(text,question,6200);
 return {id:'lesson:'+lesson.id+':'+lesson.version,title:lesson.title,text:excerpt,coverage:text===excerpt?'complete':'selected excerpts'};
}
function lexicalCandidates({courseId,sources,question,model='local-keyword-v1'}){
 const terms=queryTerms(question);
 const candidates=[];
 for(const source of sources){
  if(source.course_id!==courseId||source.status!=='approved')continue;
  const digest=hash(source.title+'\n'+source.body);
  chunks(source.title+'\n'+source.body).forEach((body,i)=>{
   const score=lexicalScore(body,terms);
   if(score>0)candidates.push({id:'source:'+source.id+':'+hash(source.id+model+digest+i),sourceId:source.id,contentHash:digest,title:source.title,text:body,score:score+0.35*lexicalScore(source.title,terms)});
  });
 }
 // At most two chunks per document; avoid redundant overlapping passages crowding out other sources.
 const counts=new Map(),best=candidates.reduce((n,c)=>Math.max(n,c.score),0);
 return candidates.filter(c=>c.score>=best*0.45).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).filter(c=>{const n=counts.get(c.sourceId)||0;if(n>=2)return false;counts.set(c.sourceId,n+1);return true;}).slice(0,5);
}
async function retrieve(store,{courseId,sources,lesson,question,client,studentVisible=false}){
 const main=lessonEvidence(lesson,question);
 // Local-keyword mode already has the authoritative approved source body in this request's
 // scoped database snapshot. Hash embeddings are noisy and index writes on the read path
 // unnecessarily multiply database round trips. Final worker authorization recheck covers revocation.
 if(client.embeddingModel==='local-keyword-v1'||!lesson){
  const ids=sources.filter(s=>s.course_id===courseId&&s.status==='approved').map(s=>s.id);
  const current=ids.length?await store.tx(q=>q.all("SELECT s.* FROM nova_ai_sources s "+(studentVisible?"JOIN nova_ai_visibility v ON v.source_id=s.id AND v.student_visible=1 ":"")+"WHERE s.course_id=? AND s.status='approved' AND s.id IN("+ids.map(()=>'?').join(',')+")",[courseId,...ids])):[];
  return [...(main?[main]:[]),...lexicalCandidates({courseId,sources:current,question,model:client.embeddingModel})];
 }
 const vectors=await client.embed([question]);validate(vectors,1);
 const terms=queryTerms(question),rank=text=>lexicalScore(text,terms)/(1+Math.max(1,[...terms.values()].reduce((a,b)=>a+b,0)));
 const hybrid=(body,vector)=>0.65*cosine(vectors[0],vector)+0.35*rank(body);
 const candidates=[];
 for(const source of sources){for(const row of await syncSource(store,{...source,course_id:courseId},client)){candidates.push({id:'source:'+source.id+':'+row.id,sourceId:source.id,contentHash:row.content_hash,title:source.title,text:row.body,score:hybrid(row.body,JSON.parse(row.vector_json))});}}
 return [...(main?[main]:[]),...candidates.filter(c=>c.score>0).sort((a,b)=>b.score-a.score).slice(0,5)];
}
module.exports={extract,chunks,syncSource,retrieve,validate,lexicalCandidates,lessonEvidence};
