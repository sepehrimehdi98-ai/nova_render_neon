'use strict';
// Only fetch the learner's records when the question actually asks for them.
function learnerIntent(question,history=[]){
 const q=String(question||'').normalize('NFKC').replace(/\u200c/g,' ');const follow=/^(?:و |پس )?(?:چقدر|چطوره|چطور بود|چرا|بیشتر بگو|ادامه|what about|how much|what else|why)\s*[؟?!.]*$/i.test(q.trim());
 const topic=q+(follow?' '+(history.at(-1)?.question||''):'');
 const personal=/\b(?:my|me)\b.{0,30}\b(?:progress|grade|score|results?|rank|attendance|performance|schedule|planner|profile|feedback|submission|exercise|practice|completed)\b|\b(?:progress|grade|score|results?|rank|attendance|performance|schedule|planner|profile|feedback|submission|exercise|practice)\b.{0,30}\b(?:my|me)\b|\b(?:did I|how did I)\b.{0,20}\b(?:score|do|perform)\b|(?:پیشرفت|عملکرد|نمره|نتیجه|آزمون|کارنامه|رتبه|برنامه|فعالیت|پروفایل|تمرین|پاسخ|بازخورد|کلاس)(?:\s*های)?\s*(?:من|ام|خودم)|(?:من|امروز من)\s*.{0,14}(?:نمره|عملکرد|پیشرفت|تمرین|برنامه|کلاس|رتبه)/iu.test(topic);
 const broad=personal&&/progress|performance|پیشرفت|عملکرد|کارنامه|فعالیت/iu.test(topic);
 return{progress:broad||personal&&/completed|attendance|تکمیل|مطالعه|حضور/iu.test(topic),exams:broad||personal&&/grade|score|exam|result|rank|نمره|آزمون|کارنامه|رتبه|نتیجه/iu.test(topic),plans:personal&&/schedule|planner|class|برنامه|کلاس/iu.test(topic),feedback:personal&&/feedback|submission|exercise|practice|بازخورد|تمرین|پاسخ/iu.test(topic),profile:personal&&/profile|پروفایل/iu.test(topic)};
}
async function learnerRecord(q,u,cid,title,intent){
 const learner={name:u.name,courseTitle:title};if(u.role!=='student')return learner;
 if(intent.profile){const p=JSON.parse((await q.one('SELECT fields_json FROM nova_profile_extended WHERE user_id=?',[u.id]))?.fields_json||'{}');learner.profile={displayName:p.displayName||'',interest:p.interest||'',about:p.about||''};}
 if(intent.plans)learner.plans=await q.all("SELECT title,starts_at,ends_at,status FROM nova_planner WHERE user_id=? AND (course_id=? OR course_id IS NULL) AND status='pending' ORDER BY starts_at LIMIT 6",[u.id,cid]);
 if(intent.progress)learner.completedLessons=Number((await q.one("SELECT COUNT(*) AS n FROM nova_progress p JOIN nova_lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND l.course_id=? AND l.status='published' AND p.version=l.published_version AND p.completed_at IS NOT NULL",[u.id,cid])).n);
 if(intent.exams)learner.examResults=(await q.all("SELECT x.title,x.questions_json,a.answers_json,a.score,a.submitted_at FROM nova_exam_attempts a JOIN nova_exams x ON x.id=a.exam_id LEFT JOIN nova_exam_settings s ON s.exam_id=x.id WHERE a.user_id=? AND x.course_id=? AND x.status='published' AND a.submitted_at IS NOT NULL AND COALESCE(s.show_results,1)=1 ORDER BY a.submitted_at DESC LIMIT 5",[u.id,cid])).map(({questions_json,answers_json,...row})=>{const r=require('./assessment-review').assessmentReview(JSON.parse(questions_json),JSON.parse(answers_json),{releaseKey:false});return{...row,correct:r.correct,wrong:r.wrong,unanswered:r.unanswered,total:r.total}});
 return learner;
}
module.exports={learnerIntent,learnerRecord};
