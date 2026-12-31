'use strict';
// PostgreSQL-only batched persistence: keep course lock, per-user lock, access, source
// hash, hourly/job/thread limits and the chat throttle, with fewer network round trips.
const {randomUUID,createHash}=require('node:crypto');
async function persistFastGeneral({q,u,cid,data,question,purpose,publicTopic='',fail,id,lesson=null}){
 const general=data.contextMode==='general'&&!data.lessonId,scopedLesson=data.contextMode==='lesson'&&lesson?.id===data.lessonId&&lesson.course_id===cid&&lesson.status==='published'&&lesson.published_version;
 if(!q.postgres||u.role!=='student'||!general&&!scopedLesson||!Array.isArray(data.documentIds??[])||(data.documentIds||[]).length)return null;
 const fast=data.fastAnswer===true&&!publicTopic&&!require('./chat-input').wantsWebSearch(question);
 const greeting=fast?require('./ai-efficiency').localGreeting('tutor',{question,purpose}):null;
 const sourceLookup=fast&&!greeting&&require('./local-reasoner').fastEligible(question,purpose);
 // Online general questions use the same atomic enqueue path, with no needless
 // source payload if there isn't an eligible instant answer. Lesson requests
 // continue on the previous path unless the explicit fast preference applies.
 if(!general&&!greeting&&!sourceLookup)return null;
 const threadId=data.threadId?id(data.threadId):data.createThread===true?randomUUID():null;if(!threadId)return null;
 const lessonId=scopedLesson?lesson.id:null,lessonVersion=scopedLesson?lesson.published_version:null,isNew=!data.threadId,at=new Date().toISOString(),now=Date.now(),key=createHash('sha256').update('student-chat:'+u.id).digest('hex');
 if(!await q.one('SELECT id FROM nova_users WHERE id=? AND active=1 FOR UPDATE',[u.id]))fail(403,'دسترسی نامعتبر است.');
 const row=await q.one(`SELECT
  (SELECT COUNT(*) FROM nova_student_threads WHERE user_id=? AND course_id=?) AS threads,
  (SELECT COUNT(*) FROM nova_student_threads WHERE id=? AND user_id=? AND course_id=?) AS allowed,
  (SELECT COUNT(*) FROM nova_student_turns WHERE thread_id=?) AS turns,
  (SELECT COUNT(*) FROM nova_ai_jobs WHERE user_id=? AND status IN('queued','running')) AS pending,
  (SELECT COUNT(*) FROM nova_ai_jobs WHERE user_id=? AND created_at>?) AS recent,
  (SELECT failures FROM nova_throttles WHERE key_hash=?) AS failures,
  (SELECT window_at FROM nova_throttles WHERE key_hash=?) AS window_at,
  (SELECT content_json::json->>'title' FROM nova_versions WHERE lesson_id=? AND version=?) AS lesson_title,
  CASE WHEN ?::boolean THEN (SELECT COALESCE(json_agg(s),'[]'::json) FROM (SELECT a.id,a.title,a.body FROM nova_ai_sources a JOIN nova_ai_visibility v ON v.source_id=a.id WHERE a.course_id=? AND a.status='approved' AND v.student_visible=1 ORDER BY a.created_at DESC LIMIT 100) s) ELSE '[]'::json END AS sources`,
  [u.id,cid,threadId,u.id,cid,threadId,u.id,u.id,new Date(now-3600000).toISOString(),key,key,lessonId,lessonVersion,sourceLookup,cid]);
 if(scopedLesson&&!row.lesson_title)return null;
 const result=greeting||(sourceLookup?require('./local-reasoner').fastGroundedAnswer({question,purpose,sources:row.sources||[]}):null);if(!result&&!general)return null;
 if(!isNew&&!Number(row.allowed))fail(404,'گفت‌وگو پیدا نشد.');
 if(isNew&&Number(row.threads)>=100)fail(409,'حداکثر صد گفت‌وگو در هر دوره.');
 if(Number(row.turns)>=200)fail(409,'این گفت‌وگو به سقف ۲۰۰ پیام رسیده؛ گفت‌وگوی جدید بسازید.');
 if(Number(row.pending)>=3)fail(429,'لطفاً منتظر پردازش درخواست‌های قبلی بمانید.');
 if(Number(row.recent)>=30)fail(429,'سقف درخواست ساعتی');
 const fresh=row.window_at===null||row.window_at===undefined||now-Number(row.window_at)>3600000;if(!fresh&&Number(row.failures)>=30)fail(429,'درخواست زیاد است؛ کمی بعد تلاش کنید.');
 const jid=randomUUID(),input={question,lessonId,lessonVersion,contextMode:general?'general':'lesson',threadId,publicTopic,focusBlockId:'',purpose,resilient:data.resilient===true,documentIds:[]},context={lessonId,lessonVersion,contextMode:general?'general':'lesson',lessonTitle:row.lesson_title||'پرسش عمومی',documents:[]},status=result?'completed':'queued';
 // Each referenced CTE performs exactly one insert. Existing threads are touched
 // only when owned, new threads already have the correct timestamp. No external calls.
 await q.run(`WITH new_thread AS (
  INSERT INTO nova_student_threads(id,user_id,course_id,title,created_at,updated_at)
  SELECT ?,?,?,?,?,? WHERE ?::boolean RETURNING id
 ), throttle AS (
  INSERT INTO nova_throttles(key_hash,failures,window_at) VALUES(?,?,?)
  ON CONFLICT(key_hash) DO UPDATE SET failures=excluded.failures,window_at=excluded.window_at RETURNING key_hash
 ), new_job AS (
  INSERT INTO nova_ai_jobs(id,user_id,course_id,lesson_id,kind,input_json,status,result_json,lease_id,lease_until,created_at)
  SELECT ?,?,?,?,'tutor',?,?,?,NULL,NULL,? FROM throttle RETURNING id
 ), new_turn AS (
  INSERT INTO nova_student_turns(id,thread_id,job_id,question,answer,context_json,status,created_at)
  SELECT ?,?,j.id,?,'',?,?,? FROM new_job j
  WHERE NOT ?::boolean OR EXISTS(SELECT 1 FROM new_thread) RETURNING id
 )
 UPDATE nova_student_threads SET updated_at=? WHERE id=? AND user_id=? AND NOT ?::boolean`,
 [threadId,u.id,cid,'گفت‌وگوی جدید',at,at,isNew,key,fresh?1:Number(row.failures)+1,fresh?now:Number(row.window_at),jid,u.id,cid,lessonId,JSON.stringify(input),status,JSON.stringify(result||{}),at,randomUUID(),threadId,question,JSON.stringify(context),status,at,isNew,at,threadId,u.id,isNew]);
 return {id:jid,status,...(isNew?{threadId}:{}),...(result?{result:require('./student-result-access').safeResult(result)}:{})};
}
module.exports={persistFastGeneral};
