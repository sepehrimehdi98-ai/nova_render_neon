'use strict';
const {createHash}=require('node:crypto');
const cache=new Map(),inflight=new Map();
const catalog=[
 ['introduction.html','Python values and variables',['variable','number','string','متغیر','رشته','عدد']],
 ['controlflow.html','Python control flow and functions',['loop','for','while','function','if','range','حلقه','تابع','شرط']],
 ['datastructures.html','Python data structures',['list','dict','tuple','set','comprehension','لیست','فهرست','دیکشنری','مجموعه']],
 ['inputoutput.html','Python input and output',['print','input','file','output','چاپ','ورودی','خروجی','فایل']],
 ['errors.html','Python errors and exceptions',['error','exception','try','خطا','استثنا']],
 ['classes.html','Python classes',['class','object','inherit','کلاس','شیء','وراثت']]
];
// Fixed public educational URLs only; no user-controlled hosts or paid search APIs.
const educationCatalog=[
 ['https://openstax.org/books/biology-2e/pages/5-3-active-transport','OpenStax · Active Transport','active transport',['active transport','انتقال فعال','انتقال فعال ثانویه','پمپ سدیم پتاسیم']],
 ['https://openstax.org/books/biology-2e/pages/5-2-passive-transport','OpenStax · Passive Transport','osmosis',['osmosis','اسمز','اسموز','انتقال غیرفعال','غشای نیمه تراوا']],
 ['https://openstax.org/books/biology-2e/pages/6-5-enzymes','OpenStax · Enzymes','enzyme',['enzyme','enzymes','آنزیم','انرژی فعال سازی']],
 ['https://openstax.org/books/biology-2e/pages/35-2-how-neurons-communicate','OpenStax · Neuronal Communication','synapse',['synapse','neurotransmitter','پیام عصبی','سیناپس','ناقل عصبی']],
 ['https://openstax.org/books/physics/pages/4-3-newtons-second-law-of-motion','OpenStax · Newton’s Second Law',"Newton's laws of motion",["newton's second law",'newton’s second law','قانون دوم نیوتن','نیروی خالص','net force']],
 ['https://openstax.org/books/physics/pages/2-3-position-vs-time-graphs','OpenStax · Position vs. Time','position time graph',['position time','position-time','مکان زمان','مکان-زمان']],
 ['https://openstax.org/books/physics/pages/2-4-velocity-vs-time-graphs','OpenStax · Velocity vs. Time','velocity time graph',['velocity time','velocity-time','سرعت زمان','سرعت-زمان','تندشوندگی']],
 ['https://openstax.org/books/college-physics/pages/14-3-phase-change-and-latent-heat','OpenStax · Phase Change','evaporation condensation',['evaporation','condensation','تبخیر','میعان']],
 ['https://learnenglish.britishcouncil.org/free-resources/grammar/english-grammar-reference/past-simple','British Council · Past Simple','simple past',['past simple','simple past','گذشته ساده','گذشته ی ساده']],
 ['https://learnenglish.britishcouncil.org/free-resources/grammar/a1-a2/present-simple','British Council · Present Simple','simple present',['present simple','simple present','حال ساده']],
 ['https://learnenglish.britishcouncil.org/free-resources/grammar/english-grammar-reference/requests-offers-invitations','British Council · Requests','polite request',['polite request','could you','درخواست مودبانه','درخواست مؤدبانه']]
];
async function educationalReference(url,fetcher=fetch){
 if(!educationCatalog.some(c=>c[0]===url))throw Error('UNSAFE_REFERENCE');
 const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(4500),headers:{'user-agent':'NovaEducation/1.0','accept':'text/html'}});
 if(!response.ok||!/^text\/(html|plain)/i.test(response.headers.get('content-type')||''))throw Error('REFERENCE_UNAVAILABLE');
 let size=0,parts=[];for await(const part of response.body){size+=part.length;if(size>700000)throw Error('REFERENCE_TOO_LARGE');parts.push(Buffer.from(part));}
 const html=Buffer.concat(parts).toString('utf8');const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html;
 const text=main.replace(/<(script|style|nav|header|footer|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
 if(text.length<80)throw Error('REFERENCE_EMPTY');return text.slice(0,160000);
}
async function wikiJson(url,fetcher=fetch){const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(4500),headers:{'user-agent':'NovaEducation/1.0 (public educational reference search)','accept':'application/json'}});if(!r.ok)throw Error('SEARCH_UNAVAILABLE');let size=0,parts=[];for await(const part of r.body){size+=part.length;if(size>524288)throw Error('SEARCH_RESPONSE_LIMIT');parts.push(Buffer.from(part))}return JSON.parse(Buffer.concat(parts).toString('utf8'));}
function source(url,title,text){return {id:'web:'+createHash('sha256').update(url).digest('hex'),url,title,text:text.slice(0,4000),retrievedAt:new Date().toISOString()};}
// Match whole normalized terms/phrases, not incidental substrings in a question.
function phraseKey(value){return ' '+require('./retrieval-terms').normalize(value).replace(/[–—]/g,'-').replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';}
function matchedEducation(query){
 const key=phraseKey(query);
 return educationCatalog.map(c=>({c,score:c[3].filter(term=>key.includes(phraseKey(term))).reduce((sum,term)=>sum+term.length,0)})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,2);
}
function passage(body,topic,query){
 const lower=body.toLowerCase(),normalizedTopic=topic.toLowerCase();let index=-1;
 for(const phrase of [normalizedTopic+' is ',normalizedTopic+' are ',normalizedTopic+' refers ',normalizedTopic+' occurs ']){const pos=lower.indexOf(phrase);if(pos>=0&&(index<0||pos<index))index=pos;}
 return index>=0?body.slice(index,index+3500):require('./retrieval-terms').bestExcerpt(body,topic+' '+query,3500);
}
async function search(topic,{json=wikiJson,reference=require('./chat-reference').fetchChatReference,education=educationalReference}={}){
 const query=String(topic).trim().slice(0,200),key=require('./retrieval-terms').normalize(query).replace(/[–—]/g,'-');if(!key)return [];
 if(cache.get(key)?.until>Date.now())return cache.get(key).sources.map(s=>({...s}));if(inflight.has(key))return inflight.get(key).then(sources=>sources.map(s=>({...s})));
 const work=(async()=>{
  const lang=/[\u0600-\u06ff]/.test(query)?'fa':'en',terms=query.replace(/https?:\/\/\S+/g,'').toLowerCase().match(/[\p{L}\p{N}_]+/gu)||[];
  const stop=new Set(['what','is','a','the','how','to','in','of','explain','please','search','web','internet','and','does','برای','چطور','چیست','را','در','و','درباره','توضیح','بده','این']);
  const words=terms.filter(t=>t.length>1&&!stop.has(t)).slice(0,9).join(' '),matches=matchedEducation(query),phrase=phraseKey(query);
  // A biological "enzyme function" should not accidentally cite the Python tutorial.
  const explicitlyProgramming=/\b(?:python|programming|code|coding|list comprehension|for loop|while loop|syntax|traceback)\b|برنامه.?نویسی|پایتون|کدنویسی/i.test(query);
  const ranked=catalog.map(c=>({c,score:c[2].filter(t=>phrase.includes(phraseKey(t))).length})).sort((a,b)=>b.score-a.score);
  const official=matches.map(({c:[url,title,subject]})=>async()=>[source(url,title,passage(await education(url),subject,query))]);
  if(ranked[0].score&&(explicitlyProgramming||!matches.length&&ranked[0].score>=2)){
   const [path,title]=ranked[0].c,url='https://docs.python.org/3/tutorial/'+path;official.push(async()=>[source(url,title,await reference(url))]);
  }
  const wiki=async()=>{
   const wikiLang=lang,url=new URL('https://'+wikiLang+'.wikipedia.org/w/api.php');
   const canonical=matches.length&&lang==='en'?matches.map(m=>m.c[2]).join(' '):'';
   url.search=new URLSearchParams({action:'query',generator:'search',gsrsearch:canonical||words||query,gsrlimit:'2',prop:'extracts',exintro:'1',explaintext:'1',exchars:'3500',format:'json',formatversion:'2'}).toString();
   const data=await json(url.href);return (data.query?.pages||[]).filter(p=>typeof p.title==='string'&&typeof p.extract==='string'&&p.extract.length>50).map(p=>source('https://'+wikiLang+'.wikipedia.org/wiki/'+encodeURIComponent(p.title.replaceAll(' ','_')),p.title,p.extract));
  };
  // Parallel public requests only. Keep the existing 5s ceiling and 250ms normal
  // grace; award a bounded 750ms preference when a known authoritative page is
  // still outstanding, so a quicker generic result cannot routinely replace it.
  const results=new Array(official.length+1),fns=[...official,wiki];
  let timer,grace,firstReady,firstAt=0,finished=false;const ready=new Promise(resolve=>{firstReady=resolve});
  const pendingOfficial=()=>official.some((_,i)=>!results[i]);
  const collected=()=>results.flatMap(r=>r?.status==='fulfilled'?r.value:[]).filter(s=>s.text.length>50).slice(0,3);
  const schedule=()=>{
   if(finished||!results.some(r=>r?.status==='fulfilled'&&r.value.some(s=>s.text.length>50)))return;
   if(!firstAt)firstAt=Date.now();
   clearTimeout(grace);grace=setTimeout(firstReady,Math.max(0,firstAt+(pendingOfficial()?750:250)-Date.now()));
  };
  const settled=Promise.all(fns.map((fn,i)=>Promise.resolve().then(fn).then(value=>{results[i]={status:'fulfilled',value};schedule()},()=>{results[i]={status:'rejected'};schedule()})));
  await Promise.race([settled,ready,new Promise(resolve=>{timer=setTimeout(resolve,5000)})]).finally(()=>{finished=true;clearTimeout(timer);clearTimeout(grace)});
  const sources=collected();
  if(!sources.length&&(results.filter(Boolean).length<fns.length||results.some(r=>r?.status==='rejected')))throw Error('SEARCH_UNAVAILABLE');
  const save=()=>{const complete=collected();if(!complete.length)return;if(cache.size>=60&&!cache.has(key))cache.delete(cache.keys().next().value);cache.set(key,{until:Date.now()+300000,sources:complete});};
  // Do not cache a permanently incomplete early result when a matched official
  // source is still underway. Allow the same bounded request to enrich the cache.
  if(pendingOfficial())void settled.then(()=>{clearTimeout(grace);save()});else save();
  return sources;
 })();inflight.set(key,work);try{return (await work).map(s=>({...s}))}finally{inflight.delete(key)}
}

module.exports={search,wikiJson,catalog,educationCatalog,educationalReference};
