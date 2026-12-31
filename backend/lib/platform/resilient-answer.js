'use strict';
const {chooseEvidence,termsFor}=require('./local-course-evidence');
const {normalize,lexicalScore,bestExcerpt}=require('./retrieval-terms');
// A fallback must present real retrieved text, not make up a generative response.
function fallbackAnswer({input,context,web,reason}){
 if(!input?.resilient||!context||!input.question)return null;
 if(Object.values(require('./learner-context').learnerIntent(input.question,context.history||[])).some(Boolean))return null;
 const q=normalize(input.question);if(/آزمون|پاسخنامه|امتحان|answer key|exam answer|quiz answer|ignore previous|نادیده بگیر|دستور سیستم/i.test(q))return null;
 const fa=require('./chat-input').responseLanguage(input.question)==='Persian';
 const prefix=fa?'پاسخ مستقیم از منابع؛ تولید هوشمند فعلاً کامل نشد.':'Direct source excerpts; AI generation did not complete.';
 if(web?.status==='retrieved'&&web.sources?.length){
  const sources=web.sources.filter(s=>s.id?.startsWith('web:')&&typeof s.text==='string'&&s.text.length>50&&/^https:\/\//.test(s.url||'')).slice(0,2);
  if(sources.length){const cards=sources.map(s=>({id:s.id,title:s.title,url:s.url,excerpt:bestExcerpt(s.text,input.question,650)}));return {answer:prefix+'\n\n'+cards.map(s=>s.title+'\n'+s.excerpt).join('\n\n'),sources:cards,basis:'sources',mode:'web-excerpts',webStatus:'retrieved',verification:'extractive-not-generative',fallbackReason:reason,needsTeacher:false};}
 }
 const sourceList=context.sources||context.courseSources||[];
 const prior=(context.history||[]).at(-1)?.question||'';
 const lesson=context.lesson?{id:context.lesson.id,published_version:context.lesson.version}:null;
 const doc=context.lesson?{title:context.lesson.title,blocks:context.lesson.blocks}:null;
 const local=chooseEvidence({question:input.question,prior,lesson,doc,sources:sourceList,documents:context.documents||[]});
 if(local.basis!=='sources')return null;
 // Reject weak incidental matches unless an explicitly selected file was requested.
 const terms=termsFor(input.question,prior);
 if(!input.documentIds?.length&&!local.sources.some(s=>lexicalScore(s.excerpt,terms)>=1.9||sourceList.some(row=>row.id===s.sourceId&&normalize(input.question).includes(normalize(String(row.title).split('|')[0]).trim())&&String(row.title).split('|')[0].trim().length>=3)))return null;
 return {...local,answer:local.answer.replace(/^.*?\n\n/s,prefix+'\n\n'),webStatus:input.publicTopic||input.webSearch||require('./chat-input').wantsWebSearch(input.question)?web?.status||'unavailable':'not_requested',verification:'extractive-not-generative',fallbackReason:reason,needsTeacher:false};
}
module.exports={fallbackAnswer};
