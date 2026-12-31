'use strict';
const guard=require('./student-result-access');
const {hash}=require('./local-course-evidence');
function parse(value){try{return JSON.parse(value||'{}')}catch{return null}}
const sameIds=(a,b)=>a.length===b.length&&[...a].sort().every((id,i)=>id===[...b].sort()[i]);
// One bounded, indexed query. Local follow-ups should not jump across an
// unresolved turn. Online recall may retain older authorized user facts;
// both views are computed from the same rows and permission snapshot.
async function scopedStudentHistory(q,u,cid,{threadId,contextMode='general',lessonId=null,lessonVersion=null,documentIds=[],before=null,authorizedSources=null,withContinuity=false}={}){
 const empty=()=>withContinuity?{history:[],localHistory:[]}:[];
 if(!threadId)return empty();
 const rows=await q.all('SELECT t.question,t.answer,t.context_json,t.status,t.job_id,j.status AS job_status,j.result_json,j.input_json,j.lesson_id,j.user_id AS job_user,j.course_id AS job_course FROM nova_student_turns t JOIN nova_student_threads th ON th.id=t.thread_id LEFT JOIN nova_ai_jobs j ON j.id=t.job_id WHERE t.thread_id=? AND th.user_id=? AND th.course_id=?'+(before?' AND COALESCE(j.created_at,t.created_at)<?':'')+' ORDER BY t.created_at DESC,t.id DESC LIMIT 16',[threadId,u.id,cid,...(before?[before]:[])]);
 const candidates=[];let contiguous=true;
 for(const row of rows){
  const ctx=parse(row.context_json),priorInput=row.job_id?parse(row.input_json):null;
  if(!ctx||row.job_id&&!priorInput){contiguous=false;if(withContinuity)continue;break;}
  // Explicit context is authoritative; legacy lesson jobs can prove the
  // thread/course/lesson from the stored job, but not a historical draft.
  const mode=ctx.contextMode||priorInput?.contextMode||(row.job_id&&row.lesson_id?'lesson':null),priorLesson=ctx.lessonId??priorInput?.lessonId??row.lesson_id??null;
  const priorDocs=Array.isArray(ctx.documents)?ctx.documents.map(d=>d.id):priorInput?.documentIds||[];
  if(mode!==contextMode||priorLesson!==lessonId||!sameIds(priorDocs,documentIds))break;
  if(row.job_id&&(row.job_user!==u.id||row.job_course!==cid||row.job_status!=='completed'||(row.lesson_id||null)!==lessonId)||!row.job_id&&row.status!=='completed'){contiguous=false;if(withContinuity)continue;break;}
  if(row.job_id&&(!sameIds(priorInput.documentIds||[],documentIds)||priorInput.contextMode&&priorInput.contextMode!==contextMode)){contiguous=false;if(withContinuity)continue;break;}
  const result=row.job_id?parse(row.result_json):{answer:row.answer,sources:ctx.localSources||[],basis:ctx.localBasis,needsTeacher:ctx.localNeedsTeacher,verification:ctx.localVerification};
  if(!result||result.error||result.verification==='withheld'||result.verification==='insufficient-evidence'||result.basis==='no_matching_source'||result.needsTeacher||!result.answer||!row.question){contiguous=false;if(withContinuity)continue;break;}
  const refs=[...(result.sources||[]),...(result.accessSourceRefs||[])];
  if(refs.some(s=>s.lessonId&&(s.lessonId!==lessonId||String(s.lessonVersion)!==String(lessonVersion)))||refs.some(s=>s.documentId&&!documentIds.includes(s.documentId))){contiguous=false;if(withContinuity)continue;break;}
  const knownVersion=ctx.lessonVersion??priorInput?.lessonVersion??'';
  if(lessonId&&String(knownVersion)!==String(lessonVersion)&&!refs.some(s=>s.lessonId===lessonId&&String(s.lessonVersion)===String(lessonVersion))){
   // Never trust an old lesson answer with absent revision provenance.
   // Preserve only user-authored recall from an otherwise unreferenced
   // legacy turn in the same private lesson/thread, for online recall.
   contiguous=false;
   if(withContinuity){if(knownVersion===''&&!refs.length&&!documentIds.length)candidates.push({question:row.question,answer:'',result:{sources:[]},refs:[],contiguous:false});continue;}
   break;
  }
  candidates.push({question:row.question,answer:result.answer,result,refs,contiguous});
 }
 if(!candidates.length)return empty();
 const sourceIds=[...new Set(candidates.flatMap(r=>r.refs.filter(s=>s.sourceId).map(s=>s.sourceId)))];
 const hashes=authorizedSources||new Map();
 if(!authorizedSources&&sourceIds.length){for(const s of await q.all("SELECT s.id,s.title,s.body FROM nova_ai_sources s JOIN nova_ai_visibility v ON v.source_id=s.id WHERE s.course_id=? AND s.status='approved' AND v.student_visible=1 AND s.id IN("+sourceIds.map(()=>'?').join(',')+")",[cid,...sourceIds]))hashes.set(s.id,hash(s.title,s.body));}
 const documents=new Set(documentIds.length?(await q.all('SELECT id FROM nova_documents WHERE user_id=? AND course_id=? AND id IN('+documentIds.map(()=>'?').join(',')+')',[u.id,cid,...documentIds])).map(d=>d.id):[]);
 const selected=[],local=[];let localOpen=true;
 for(const c of candidates){if(!guard.permitted(c.result,{hashes,documents},documentIds)){localOpen=false;if(withContinuity)continue;break;}const value={question:c.question,answer:c.answer};selected.push(value);if(localOpen&&c.contiguous)local.push(value);else localOpen=false;}
 return withContinuity?{history:selected.reverse(),localHistory:local.reverse()}:selected.reverse();
}
module.exports={scopedStudentHistory};
