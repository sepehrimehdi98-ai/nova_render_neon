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
async function search(topic,{json=wikiJson,reference=require('./chat-reference').fetchChatReference,education=educationalReference}={}){
 const query=String(topic).trim().slice(0,200),key=require('./retrieval-terms').normalize(query).replace(/[–—]/g,'-');if(!key)return [];
 if(cache.get(key)?.until>Date.now())return cache.get(key).sources.map(s=>({...s}));if(inflight.has(key))return inflight.get(key);
 const work=(async()=>{const lang=/[\u0600-\u06ff]/.test(query)?'fa':'en';const terms=query.replace(/https?:\/\/\S+/g,'').toLowerCase().match(/[\p{L}\p{N}_]+/gu)||[];const stop=new Set(['what','is','a','the','how','to','in','of','explain','please','search','web','internet','and','does','برای','چطور','چیست','را','در','و','درباره','توضیح','بده','این']);const words=terms.filter(t=>t.length>1&&!stop.has(t)).slice(0,9).join(' ');
 const educationMatch=educationCatalog.map(c=>({c,score:c[3].filter(term=>key.includes(require('./retrieval-terms').normalize(term))).reduce((sum,term)=>sum+term.length,0)})).sort((a,b)=>b.score-a.score)[0];const wiki=(async()=>{const wikiLang=educationMatch?.score&&lang==='en'?'en':lang;const url=new URL('https://'+wikiLang+'.wikipedia.org/w/api.php');url.search=new URLSearchParams({action:'query',generator:'search',gsrsearch:educationMatch?.score&&lang==='en'?educationMatch.c[2]:words||query,gsrlimit:'2',prop:'extracts',exintro:'1',explaintext:'1',exchars:'3500',format:'json',formatversion:'2'}).toString();const d=await json(url.href);return (d.query?.pages||[]).filter(p=>typeof p.title==='string'&&typeof p.extract==='string'&&p.extract.length>50).map(p=>source('https://'+lang+'.wikipedia.org/wiki/'+encodeURIComponent(p.title.replaceAll(' ','_')),p.title,p.extract));})();
 const ranked=catalog.map(c=>({c,score:c[2].filter(t=>t.length<=3?/^[a-z]+$/i.test(t)?new RegExp('\\b'+t+'\\b','i').test(key):key.includes(t):key.includes(t)).length})).sort((a,b)=>b.score-a.score);const docs=(async()=>{if(!ranked[0].score)return [];const [path,title]=ranked[0].c,url='https://docs.python.org/3/tutorial/'+path;return [source(url,title,await reference(url))]})();
 const educational=(async()=>{if(!educationMatch?.score)return [];const [url,title,topic]=educationMatch.c;const body=await education(url);const normalizedTopic=topic.toLowerCase(),lower=body.toLowerCase();const candidates=[normalizedTopic+' is ',normalizedTopic+' are ',normalizedTopic+' refers ',normalizedTopic+' occurs '];let index=-1;for(const phrase of candidates){const pos=lower.indexOf(phrase);if(pos>=0&&(index<0||pos<index))index=pos;}const excerpt=index>=0?body.slice(index,index+3500):require('./retrieval-terms').bestExcerpt(body,topic+' '+query,3500);return [source(url,title,excerpt)]})();
 const results=[];let timer,grace,firstReady;const ready=new Promise(resolve=>{firstReady=resolve});const settled=Promise.all([educational,docs,wiki].map((p,i)=>p.then(value=>{results[i]={status:'fulfilled',value};if(value.length&&!grace)grace=setTimeout(firstReady,250)},()=>{results[i]={status:'rejected'}})));await Promise.race([settled,ready,new Promise(resolve=>{timer=setTimeout(resolve,5000)})]).finally(()=>{clearTimeout(timer);clearTimeout(grace)});const sources=results.flatMap(r=>r.status==='fulfilled'?r.value:[]).filter(s=>s.text.length>50).slice(0,3);if(!sources.length&&(results.filter(Boolean).length<3||results.some(r=>r?.status==='rejected')))throw Error('SEARCH_UNAVAILABLE');if(cache.size>=60)cache.delete(cache.keys().next().value);if(sources.length)cache.set(key,{until:Date.now()+300000,sources});return sources;})();inflight.set(key,work);try{return (await work).map(s=>({...s}))}finally{inflight.delete(key)}
}
module.exports={search,wikiJson,catalog,educationCatalog,educationalReference};
