'use strict';
const {randomUUID}=require('node:crypto');
async function ragRoutes({q,u,route,req,data,scope,lessonScope,send,res,fail,id,text}){
 const m=route.match(/^\/courses\/([^/]+)\/ai\/(sources|jobs|approve|revoke|extract)$/);if(!m)return null;
 const cid=id(m[1]);const teacher=u.role!=='student';const fastGeneral=q.postgres&&!teacher&&m[2]==='jobs'&&req.method==='POST'&&data.fastAnswer===true&&data.contextMode==='general'&&!data.lessonId;
 // The join authorizes enrollment in the same statement that locks the course.
 if(fastGeneral){if(!await q.one("SELECT c.id FROM nova_courses c JOIN nova_enrollments e ON e.course_id=c.id AND e.user_id=? AND e.status='active' WHERE c.id=? AND c.status='published' FOR UPDATE OF c",[u.id,cid]))fail(403,'ثبت‌نام فعال در این دوره ندارید.');}else await scope(q,u,cid);let userLocked=false;async function lockUser(){if(q.postgres&&!userLocked){await q.one('SELECT id FROM nova_users WHERE id=? FOR UPDATE',[u.id]);userLocked=true;}}
 if(m[2]==='extract'){
 if(req.method!=='POST')fail(405,'روش مجاز نیست.');const question=text(data.question,4000,1),lesson=await lessonScope(q,u,id(data.lessonId));if(lesson.course_id!==cid)fail(403,'درس مربوط به این دوره نیست.');const docs=await require('./teacher-conversation').selectedDocuments(q,u,cid,data.documentIds||[],fail,id);if(!docs.length)fail(400,'فایل خود را انتخاب کنید.');const sources=require('./builder-ai').documentEvidence(docs,question).slice(0,6);return send(res,200,{answer:sources.map(s=>s.text).join('\n\n'),sources:sources.map(({text,...s})=>({...s,excerpt:text})),verification:'extractive-not-generative',mode:'local'});
 }

 if(m[2]==='sources'){
  if(!teacher)fail(403,'فقط مدرس و مدیر');
  if(req.method==='GET')return send(res,200,{sources:await q.all('SELECT * FROM nova_ai_sources WHERE course_id=? ORDER BY created_at DESC LIMIT 100',[cid])});
  if(req.method==='POST'){
   const sid=randomUUID(),title=text(data.title,200,1);let body;try{body=data.referenceUrl?await require('./reference-document').fetchReference(data.referenceUrl):data.document?require('./document-index').extract(data.document):text(data.body,16000,20);}catch{fail(400,data.referenceUrl?'دریافت مرجع ممکن نشد؛ لینک HTTPS مستندات پشتیبانی‌شده یا فایل متنی وارد کنید.':'فقط متن یا Markdown بین ۲۰ تا ۱۶۰۰۰ نویسه پذیرفته می‌شود.');}
   await q.run('INSERT INTO nova_ai_sources VALUES(?,?,?,?,?,?,?,?)',[sid,cid,u.id,title,body,'pending','{}',new Date().toISOString()]);
   await q.run('INSERT INTO nova_ai_visibility VALUES(?,?)',[sid,0]);await enqueue('review',{sourceId:sid});return send(res,201,{id:sid});
  }
 }
 if(m[2]==='approve'&&req.method==='POST'){
  if(!teacher)fail(403,'فقط مدرس و مدیر');
  const source=await q.one('SELECT * FROM nova_ai_sources WHERE id=? AND course_id=?',[id(data.sourceId),cid]);
  if(!source||source.status!=='reviewed')fail(409,'ابتدا بررسی موفق منبع لازم است.');
  await q.run("UPDATE nova_ai_sources SET status='approved' WHERE id=?",[source.id]);await q.run('INSERT INTO nova_ai_visibility VALUES(?,?) ON CONFLICT(source_id) DO UPDATE SET student_visible=excluded.student_visible',[source.id,data.studentVisible===true?1:0]);await enqueue('index',{sourceId:source.id});return send(res,200,{approved:true});
 }
 if(m[2]==='revoke'&&req.method==='POST'){
  if(!teacher)fail(403,'فقط مدرس و مدیر');
  const sid=id(data.sourceId);const source=await q.one('SELECT id FROM nova_ai_sources WHERE id=? AND course_id=?',[sid,cid]);if(!source)fail(404,'منبع یافت نشد');
  await q.run("UPDATE nova_ai_sources SET status='revoked' WHERE id=?",[sid]);await q.run('DELETE FROM nova_ai_chunks WHERE source_id=?',[sid]);return send(res,200,{revoked:true});
 }
 if(m[2]==='jobs'){
  if(req.method==='GET'){const jobId=new URL(req.url,'http://local').searchParams.get('jobId'),jobs=await q.all('SELECT id,kind,lesson_id,input_json,status,result_json,created_at FROM nova_ai_jobs WHERE course_id=? AND user_id=?'+(jobId?' AND id=?':'')+' ORDER BY created_at DESC LIMIT 30',jobId?[cid,u.id,id(jobId)]:[cid,u.id]);
   if(!teacher){const complete=jobs.filter(j=>j.status==='completed');if(complete.length){const guard=require('./student-result-access'),access=await guard.snapshot(q,u,cid,complete.map(j=>JSON.parse(j.result_json))),lessons=new Map();for(const j of complete){const result=JSON.parse(j.result_json),input=JSON.parse(j.input_json);if(j.lesson_id&&!lessons.has(j.lesson_id)){try{await lessonScope(q,u,j.lesson_id);lessons.set(j.lesson_id,true)}catch{lessons.set(j.lesson_id,false)}}if(j.lesson_id&&!lessons.get(j.lesson_id)||!guard.permitted(result,access,input.documentIds||[])){j.status='blocked';j.result_json=JSON.stringify({error:'ACCESS_REVOKED'});}else j.result_json=JSON.stringify(guard.safeResult(result));}}}
   return send(res,200,{jobs});}
  if(req.method==='POST'){
   const general=!teacher&&data.contextMode==='general';if(general&&data.lessonId)fail(400,'در حالت عمومی، درس انتخاب نمی‌شود.');const question=text(data.question,4000,1),lessonId=general?null:id(data.lessonId);const {purpose}=require('./chat-input').parseChatInput(question,data.purpose||'auto');const lesson=general?null:await lessonScope(q,u,lessonId);if(lesson&&lesson.course_id!==cid)fail(403,'درس متعلق به این دوره نیست.');
   const publicTopic=data.publicTopic?text(data.publicTopic,200,3):'';
   if(q.postgres&&!teacher&&(general||data.fastAnswer===true)){const fast=await require('./fast-persist').persistFastGeneral({q,u,cid,data,question,purpose,publicTopic,fail,id,lesson});if(fast)return send(res,202,fast);}
   const documents=await require('./teacher-conversation').selectedDocuments(q,u,cid,data.documentIds||[],fail,id);
   const focusBlockId=teacher&&data.focusBlockId?text(data.focusBlockId,80,1):'';if(focusBlockId&&!JSON.parse(lesson.draft_json).blocks.some(b=>b.id===focusBlockId))fail(400,'بلوک انتخاب‌شده در پیش‌نویس نیست.');
   let threadId=!teacher&&data.threadId?id(data.threadId):'';let thread;const chats=require('./student-chats');
   if(!teacher&&!threadId&&data.createThread===true){await lockUser();const count=await q.one('SELECT COUNT(*) AS n FROM nova_student_threads WHERE user_id=? AND course_id=?',[u.id,cid]);if(Number(count.n)>=100)fail(409,'حداکثر صد گفت‌وگو در هر دوره.');threadId=randomUUID();const at=new Date().toISOString();await q.run('INSERT INTO nova_student_threads VALUES(?,?,?,?,?,?)',[threadId,u.id,cid,'گفت‌وگوی جدید',at,at]);thread={id:threadId};}
   if(threadId){if(!thread)thread=await chats.ownThread(q,u,cid,threadId,fail);await lockUser();await chats.room(q,threadId,u.id,fail,{locked:userLocked});}
   let immediate=!teacher&&data.fastAnswer===true?require('./ai-efficiency').localGreeting('tutor',{question,purpose,documentIds:documents.map(d=>d.id),publicTopic}):null;
   if(!immediate&&!teacher&&data.fastAnswer===true&&!publicTopic&&!documents.length&&!require('./chat-input').wantsWebSearch(question)&&require('./local-reasoner').fastEligible(question,purpose)){
    const sources=await q.all("SELECT s.id,s.title,s.body FROM nova_ai_sources s JOIN nova_ai_visibility v ON v.source_id=s.id WHERE s.course_id=? AND s.status='approved' AND v.student_visible=1 ORDER BY s.created_at DESC LIMIT 100",[cid]);immediate=require('./local-reasoner').fastGroundedAnswer({question,purpose,sources});
   }
   const jid=await enqueue(teacher?'author':'tutor',{question,lessonId,lessonVersion:general?null:lesson.published_version,contextMode:general?'general':'lesson',threadId,publicTopic,focusBlockId,purpose,resilient:!teacher&&data.resilient===true,documentIds:documents.map(d=>d.id),...(teacher?{draft:JSON.parse(lesson.draft_json),draftRev:lesson.draft_rev}:{})},immediate);if(thread){const version=general?null:await q.one('SELECT content_json FROM nova_versions WHERE lesson_id=? AND version=?',[lessonId,lesson.published_version]);await q.run('INSERT INTO nova_student_turns VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),threadId,jid,question,'',JSON.stringify({lessonId,lessonVersion:general?null:lesson.published_version,contextMode:general?'general':'lesson',lessonTitle:version?JSON.parse(version.content_json).title:'پرسش عمومی',documents:documents.map(d=>({id:d.id,name:d.name,mime:d.mime,bytes:d.bytes}))}),immediate?'completed':'queued',new Date().toISOString()]);await chats.touch(q,thread,question);}return send(res,202,{id:jid,...(data.createThread===true&&threadId?{threadId}:{}),...(immediate?{status:'completed',result:require('./student-result-access').safeResult(immediate)}:{})});
  }
 }
 fail(405,'روش مجاز نیست.');
 async function enqueue(kind,input,immediate=null){
  await lockUser();
  const counts=await q.one("SELECT (SELECT COUNT(*) FROM nova_ai_jobs WHERE user_id=? AND status IN('queued','running')) AS pending,(SELECT COUNT(*) FROM nova_ai_jobs WHERE user_id=? AND created_at>?) AS recent",[u.id,u.id,new Date(Date.now()-3600000).toISOString()]);
  if(Number(counts.pending)>=3)fail(429,'لطفاً منتظر پردازش درخواست‌های قبلی بمانید.');
  if(Number(counts.recent)>=30)fail(429,'سقف درخواست ساعتی');
  const jid=randomUUID();await q.run('INSERT INTO nova_ai_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)',[jid,u.id,cid,input.lessonId||null,kind,JSON.stringify(input),immediate?'completed':'queued',JSON.stringify(immediate||{}),null,null,new Date().toISOString()]);return jid;
 }
}
module.exports={ragRoutes};
