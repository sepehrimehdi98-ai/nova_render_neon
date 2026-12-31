'use strict';
// An early path is available ONLY when a complete, scoped, locally verifiable
// answer already exists. Internet research, files, personal records, authoring
// and uncertain topics keep their ordinary online/review budget.
function prepareLocalDeadline({kind,input,context,queuedAt,clock=Date.now}={}){
 if(process.env.NOVA_EARLY_LOCAL_ENABLED==='false'||!['tutor','conversation'].includes(kind)||!input?.resilient||!context||!input.question)return null;
 const q=String(input.question);
 if(input.publicTopic||input.webSearch||input.links?.length||input.documentIds?.length||context.documents?.length||require('./chat-input').wantsWebSearch(q)||require('./chat-input').parseChatInput(q).links.length||!['auto','explanation','example'].includes(input.purpose||'auto')||/\b(?:create|generate|design|draft|write|code|programming|quiz|exam|test)\b|(?:بساز|طراحی کن|بنویس|طرح کن|تولید کن|کد|آزمون|امتحان|پاسخنامه)/iu.test(q))return null;
 const candidate=require('./resilient-answer').fallbackAnswer({input,context,reason:'LOCAL_RESPONSE_DEADLINE'});
 if(candidate?.basis!=='sources'||candidate.needsTeacher||candidate.mode!=='local-grounded'||!Array.isArray(candidate.sources)||!candidate.sources.length||typeof candidate.answer!=='string'||candidate.answer.length>2200||require('./scientific-consistency').scientificIssue(q,candidate.answer))return null;
 if(!['extractive-not-generative','approved-source-excerpt','deterministic-calculation','public-reference-extractive','reviewed-public-reference'].includes(candidate.verification))return null;
 // Job time includes the queue/context; soft provider budget is at most 3.2s.
 // Never artificially wait: if the provider has already failed, use the answer immediately.
 const now=clock(),queued=Date.parse(queuedAt),end=Number.isFinite(queued)&&queued<=now?Math.min(now+3200,queued+5000):now+3200;
 return {candidate,policy:{localReady:true,deadline:end}};
}
function deadlineError(){return Object.assign(Error('LOCAL_RESPONSE_DEADLINE'),{name:'TimeoutError'});}
module.exports={prepareLocalDeadline,deadlineError};
