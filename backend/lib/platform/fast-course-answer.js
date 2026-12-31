'use strict';
// Exact, teacher-approved reference lookup. This is not an LLM completion.
// Only standalone definitions or requests for a single example of a named topic qualify.
const {normalize}=require('./retrieval-terms');
const {hash}=require('./local-course-evidence');
const clean=s=>normalize(s).replace(/[؟?!.,،:؛«»"()]/gu,' ').replace(/[–—−]/gu,'-').replace(/\s+/gu,' ').trim();
function request(question,purpose='auto'){
 if(!['auto','explanation','example'].includes(purpose)||typeof question!=='string'||question.length>180||/https?:|آزمون|امتحان|پاسخنامه|نمره|exam|test answer|answer key|quiz|my grade/iu.test(normalize(question)))return null;
 const raw=normalize(question).replace(/[−–]/g,'-').replace(/٫/g,'.').replace(/[،؟?]/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:بر اساس (?:درس|منابع دوره|منبع) )/u,'');
 const numeric=raw.match(/^اگر (?:نیروی خالص|نیرو) (-?\d+(?:\.\d+)?) (?:نیوتن|n) و جرم (\d+(?:\.\d+)?) (?:کیلوگرم|کیلو گرم|kg) باشد شتاب (?:چقدر است|چیست|چند است)$/u);
 if(numeric){const force=Number(numeric[1]),mass=Number(numeric[2]);if(mass>0&&mass<1e10&&Math.abs(force)<1e10&&Number.isFinite(force/mass))return {topic:'قانون دوم نیوتن',kind:'calculation',fa:true,force,mass};return null}
 if(/\d/u.test(raw))return null;
 if(/^(?:اسمز|اسموز) (?:چیست|چیه) و آیا (?:مستقیما |مستقیماً )?atp (?:مستقیما |مستقیماً )?مصرف می (?:کند|شود) ?$/u.test(raw))return {topic:'اسمز',kind:'definition',fa:true};
 const q=clean(question).replace(/^(?:لطفا |بر اساس (?:درس|منابع دوره|منبع) )/u,'').replace(/^(?:please |according to (?:the )?lesson )/u,'');
 let m;
 if((m=q.match(/^تفاوت (?:انتقال فعال و غیرفعال|انتقال غیرفعال و فعال) (?:چیست|چیه)(?: (?:یک|یه) مثال(?: کوتاه| ساده)? (?:بزن|بده|بگو))?$/u)))return {topic:'انتقال فعال و غیرفعال',kind:'comparison',fa:true,includeExample:/مثال/u.test(q)};
 if(/^what is the difference between active and passive transport$/u.test(q))return {topic:'active and passive transport',kind:'definition',fa:false};
 if((m=q.match(/^(.+?) (?:چیست|چیه|یعنی چه|را تعریف کن|را توضیح بده)$/u)))return {topic:m[1],kind:'definition',fa:true};
 if((m=q.match(/^(?:تعریف|مفهوم) (.+)$/u)))return {topic:m[1],kind:'definition',fa:true};
 if((m=q.match(/^(?:(?:یک|یه) )?مثال(?: ساده)? (?:از|برای) (.+?)(?: بزن| بده| بگو)?$/u)))return {topic:m[1],kind:'example',fa:true};
 if((m=q.match(/^(?:what is|define|explain) (?:the )?(.+)$/u)))return {topic:m[1],kind:'definition',fa:false};
 if((m=q.match(/^(?:give (?:me )?)?(?:an|one|a simple) example of (?:the )?(.+)$/u)))return {topic:m[1],kind:'example',fa:false};
 return null;
}
function quickAnswer({question,purpose,sources=[]}){
 const asked=request(question,purpose);if(!asked)return null;
 const topic=clean(asked.topic);if(!topic||topic.split(' ').length>6)return null;
 const matching=sources.filter(s=>{
  if(typeof s.title!=='string'||typeof s.body!=='string'||!s.id)return false;
  const [main,english]=s.title.split('|').map(clean);
  // Only the main title, or an explicit English topic alias (not related keywords).
  const aliases=[main];if(english&&/^[a-z][a-z -]*$/i.test(english)&&!asked.fa)aliases.push(english);
  // "اسموز" is a common alternate spelling of اسمز, not a fuzzy match.
  if(main==='اسمز')aliases.push('اسموز','osmosis');
  if(main==='آنزیم')aliases.push('enzyme','enzymes');
  const translations={'قانون دوم نیوتن':["newton's second law","newtons second law","newton’s second law"],'پیام عصبی':['nerve impulse','neural signal'],'نمودار مکان-زمان':['position-time graph','position time graph'],'نمودار سرعت-زمان':['velocity-time graph','velocity time graph'],'تبخیر و میعان':['evaporation and condensation']};if(!asked.fa&&translations[main])aliases.push(...translations[main]);
  return aliases.includes(topic);
 });
 if(matching.length!==1)return null;const s=matching[0];
 const lines=s.body.split(/\r?\n/u);
 if(asked.kind==='calculation'){
  const rule=lines.find(l=>/^قاعده:/u.test(l)&&/ΣF\s*=\s*ma|F\s*=\s*ma/u.test(l));if(!rule)return null;
  const acceleration=asked.force/asked.mass;const n=v=>Number(v.toPrecision(10)).toLocaleString('fa-IR',{useGrouping:false,maximumFractionDigits:10});
  const answer='اگر این نیرو، نیروی خالص باشد، طبق قانون دوم نیوتن برای جرم ثابت:\n\na = F / m = '+n(asked.force)+' ÷ '+n(asked.mass)+' = '+n(acceleration)+' m/s².\n\nشتاب '+n(acceleration)+' متر بر مجذور ثانیه است.';
  return {answer,mode:'source-quick',basis:'sources',needsTeacher:false,verification:'deterministic-calculation',webStatus:'not_requested',routing:{servedModel:'approved-course-calculation',providerCalls:0},sources:[{id:'source:'+s.id,sourceId:s.id,title:s.title,contentHash:hash(s.title,s.body),excerpt:rule.slice(0,400)}]};
 }
 
 const prefix=asked.fa?(asked.kind==='example'?'مثال تازه':null):'English recap';
 const row=prefix?lines.find(l=>l.startsWith(prefix+':')):lines.find(l=>/^(?:تعریف|قاعده|مراحل):/u.test(l));
 // The English recap does not necessarily contain an example. Let the real model handle it.
 if(!row||!asked.fa&&asked.kind==='example')return null;
 let answer=row.replace(/^(?:تعریف|قاعده|مراحل|مثال تازه|English recap):\s*/u,'').trim();
 if(asked.kind==='comparison'&&asked.includeExample){const example=lines.find(l=>l.startsWith('مثال تازه:'));if(!example)return null;answer+='\n\n'+example;}
 
 if(answer.length<25||answer.length>(asked.kind==='comparison'?1500:850))return null;
 return {answer,mode:'source-quick',basis:'sources',needsTeacher:false,verification:'approved-source-excerpt',webStatus:'not_requested',routing:{servedModel:'approved-course-source',providerCalls:0},sources:[{id:'source:'+s.id,sourceId:s.id,title:s.title,contentHash:hash(s.title,s.body),excerpt:answer.slice(0,400)}]};
}
module.exports={request,quickAnswer};
