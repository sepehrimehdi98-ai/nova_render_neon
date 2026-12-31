'use strict';
const guard=require('./student-result-access');
const {hash}=require('./local-course-evidence');
const parse=s=>{try{return JSON.parse(s||'{}')}catch{return null}};
const sameIds=(a,b)=>a.length===b.length&&[...a].sort().every((id,i)=>id===[...b].sort()[i]);
// Only adjacent, completed user/assistant pairs with matching persisted
// turn identifiers, course, lesson revision and attached-document scope.
async function scopedTeacherHistory(q,u,cid,{threadId,lessonId=null,draftRev=null,documentIds=[],before=null,authorizedSources=null}={}){
 if(!threadId||u.role==='student')return [];
 const rows=await q.all('SELECT m.role,m.body,m.context_json,m.mode FROM nova_teacher_messages m JOIN nova_teacher_threads t ON t.id=m.thread_id WHERE t.id=? AND t.course_id=? AND t.user_id=? AND m.user_id=?'+(before?' AND m.created_at<?':'')+' ORDER BY m.created_at DESC,m.id DESC LIMIT 32',[threadId,cid,u.id,u.id,...(before?[before]:[])]);
 const pairs=[];
 for(let i=0;i+1<rows.length;i+=2){
  const a=rows[i],b=rows[i+1],ac=parse(a.context_json),bc=parse(b.context_json);
  if(a.role!=='assistant'||b.role!=='user'||!ac||!bc||!a.body||!b.body||!ac.turnKey||ac.turnKey!==bc.turnKey)break;
  if((bc.lessonId||null)!==lessonId||lessonId&&String(bc.draftRev??'')!==String(draftRev)||!sameIds(bc.documentIds||[],documentIds)||ac.error||ac.needsTeacher||ac.basis==='no_matching_source'||['withheld','insufficient-evidence'].includes(ac.verification))break;
  const refs=[...(ac.sources||[]),...(ac.accessSourceRefs||[])];
  if(refs.some(s=>s.lessonId&&(s.lessonId!==lessonId||String(s.lessonVersion)!=='draft-'+draftRev)||s.documentId&&!documentIds.includes(s.documentId)))break;
  pairs.push({user:b.body,answer:a.body,result:ac,refs});
 }
 if(!pairs.length)return [];
 const sourceIds=[...new Set(pairs.flatMap(r=>r.refs.filter(s=>s.sourceId).map(s=>s.sourceId)))],hashes=authorizedSources||new Map();
 if(!authorizedSources&&sourceIds.length)for(const s of await q.all("SELECT id,title,body FROM nova_ai_sources WHERE course_id=? AND status='approved' AND id IN("+sourceIds.map(()=>'?').join(',')+")",[cid,...sourceIds]))hashes.set(s.id,hash(s.title,s.body));
 const documents=new Set(documentIds.length?(await q.all('SELECT id FROM nova_documents WHERE user_id=? AND course_id=? AND id IN('+documentIds.map(()=>'?').join(',')+')',[u.id,cid,...documentIds])).map(d=>d.id):[]);
 const selected=[];
 for(const pair of pairs){if(!guard.permitted(pair.result,{hashes,documents},documentIds))break;selected.push(pair)}
 return selected.reverse().flatMap(p=>[{role:'user',body:p.user},{role:'assistant',body:p.answer}]);
}
module.exports={scopedTeacherHistory};
