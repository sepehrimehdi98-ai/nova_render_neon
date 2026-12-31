'use strict';
const {hash}=require('./local-course-evidence');
const references=result=>[...(result?.sources||[]),...(result?.accessSourceRefs||[])];
// Only source bodies that a stored response actually used are loaded, in batches.
async function snapshot(q,u,cid,results){
 const refs=[...new Set(results.flatMap(r=>references(r).filter(s=>s.sourceId).map(s=>s.sourceId)))];
 const hashes=new Map();for(let i=0;i<refs.length;i+=200){const ids=refs.slice(i,i+200);for(const row of await q.all("SELECT s.id,s.title,s.body FROM nova_ai_sources s JOIN nova_ai_visibility v ON v.source_id=s.id WHERE s.course_id=? AND s.status='approved' AND v.student_visible=1 AND s.id IN("+ids.map(()=>'?').join(',')+")",[cid,...ids]))hashes.set(row.id,hash(row.title,row.body));}
 const documents=new Set((await q.all('SELECT id FROM nova_documents WHERE user_id=? AND course_id=?',[u.id,cid])).map(d=>d.id));return {hashes,documents};
}
function permitted(result,access,documentIds=[]){return documentIds.every(id=>access.documents.has(id))&&references(result).every(ref=>(!ref.sourceId||access.hashes.has(ref.sourceId)&&(!ref.contentHash||ref.contentHash===access.hashes.get(ref.sourceId)))&&(!ref.documentId||access.documents.has(ref.documentId)));}
function safeResult(result){const {accessSourceRefs,...body}=result||{};if(body.sources)body.sources=body.sources.map(({contentHash,...s})=>s);return body;}
module.exports={snapshot,permitted,safeResult};
