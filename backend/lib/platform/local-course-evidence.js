'use strict';
// CPU-only extractive retrieval. Never generates or asserts a new answer.
const {queryTerms,lexicalScore,normalize}=require('./retrieval-terms');
const {createHash}=require('node:crypto');
const hash=(title,body)=>createHash('sha256').update(String(title||'')+'\n'+String(body||'')).digest('hex');
const useful=new Set(['text','note','explanation','summary','heading','code','tip']);
const stop=new Set(['درس','متن','بخش','مبحث','منبع','مفهوم','مثال','تمرین','اطلاعات','مربوط','داده','نکته','lesson','example','examples','concept','topic','source','information','reference','است','هست','باشد','بود','هستند','شد','شده','شود','می','کن','کند','کنند','دارد','دارند','چیست','چه','چطور','چرا','کدام','چیزی','چیز','میشه','می‌شود','میتوان','میتونه']);
function windows(value){
 const text=String(value||'').trim();if(!text)return [];
 const result=[];for(const paragraph of text.split(/\n\s*\n|\n(?=[^\n]{1,90}\n)/u)){
  let body=paragraph.trim();while(body.length>1400){let at=Math.max(body.lastIndexOf('\n',1300),body.lastIndexOf(' ',1300));if(at<650)at=1300;result.push(body.slice(0,at).trim());body=body.slice(at).trim();}if(body)result.push(body);
 }return result;
}
function termsFor(question,prior=''){
 const raw=String(question||'').trim(),follow=/^(?:مثال(?:ی| های)? (?:دیگر|بیشتر|دیگه)|یک مثال(?: دیگر| دیگه)?|یه مثال|بیشتر توضیح بده|بیشتر بگو|یعنی چه|چرا\s*[؟?]?|another example|give (?:me )?(?:another|an) example|explain more|why\??)\s*[؟?!.]*$/iu.test(normalize(raw).trim());
 const terms=queryTerms(follow&&prior?prior+' '+raw:raw);for(const t of stop)terms.delete(t);return terms;
}
function chooseEvidence({question,prior='',lesson,doc,sources=[],documents=[]}){
 const terms=termsFor(question,prior),candidates=[];
 const add=(text,metadata,boost=0)=>{for(const [part,body] of windows(text).entries()){const wordScore=lexicalScore(body,terms),titleScore=lexicalScore(metadata.title,terms);if(wordScore<=0)continue;candidates.push({id:metadata.id+':'+part,body,score:wordScore+Math.min(titleScore,2)*0.3+boost,meta:{...metadata}});}};
 // Only public lesson explanatory text, never graded quiz keys, solution fields or private drafts.
 if(lesson&&doc){for(const b of doc.blocks||[])if(useful.has(b.kind)){add(b.body,{id:'lesson:'+lesson.id+':'+lesson.published_version+':'+b.id,title:(doc.title||'درس')+(b.title?' · '+b.title:''),lessonId:lesson.id,lessonVersion:lesson.published_version},0.35);}}
 for(const source of sources){add(source.body,{id:'source:'+source.id,sourceId:source.id,title:source.title,contentHash:hash(source.title,source.body)},0);}
 if(documents.length){for(const d of documents){let pages=[];try{pages=JSON.parse(d.pages_json)}catch{}for(const p of pages.slice(0,80)){add(p.text,{id:'doc:'+d.id+':'+p.page,documentId:d.id,title:d.name,page:p.page},0.25);}}}
 // Explicit document overview requests may use the first excerpt even without a topic keyword.
 if(!candidates.length&&documents.length&&/خلاصه|جمع.?بندی|summari[sz]|overview/i.test(question)){
  for(const d of documents.slice(0,3)){let pages=[];try{pages=JSON.parse(d.pages_json)}catch{}const p=pages[0],body=windows(p?.text)[0];if(body)candidates.push({id:'doc:'+d.id+':'+p.page+':0',body,score:1,meta:{id:'doc:'+d.id+':'+p.page,documentId:d.id,title:d.name,page:p.page}});}
 }
 const sorted=candidates.sort((a,b)=>b.score-a.score||a.body.length-b.body.length||a.id.localeCompare(b.id));
 const selected=[],seen=new Set();const minScore=(sorted[0]?.score||0)*0.60;let chars=0;for(const c of sorted){if(c.score<minScore)continue;const fingerprint=normalize(c.body).replace(/\s+/g,' ');if(seen.has(fingerprint)||selected.length>=3||chars+c.body.length>3600)continue;seen.add(fingerprint);selected.push(c);chars+=c.body.length;}
 const fa=/[\u0600-\u06ff]/u.test(question),heading=fa?'گزیده مستقیم منابع دوره · پاسخ تولیدشده با AI نیست':'Direct source excerpts · not an AI-generated answer';
 const noMatch=fa?'در منابع مجاز این دوره، بخش مرتبطی پیدا نشد. پرسش را با واژه‌ای دقیق‌تر بنویسید یا درس مرتبط را انتخاب کنید.':'No relevant excerpt was found in the authorized resources. Try a more specific term or select a related lesson.';
 const answer=heading+'\n\n'+(selected.length?selected.map(c=>c.body).join('\n\n'):noMatch);
 return{answer,sources:selected.map(c=>({...c.meta,id:c.id,excerpt:c.body.slice(0,400)})),mode:'local-excerpts',basis:selected.length?'sources':'no_matching_source'};
}
module.exports={chooseEvidence,hash,termsFor};
