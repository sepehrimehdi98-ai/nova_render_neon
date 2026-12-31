'use strict';
// Bounded, transparent retrieval + answer composition. All factual prose is
// copied from currently authorized source sections; calculations use checked
// formulas. No model, network, fabricated citations or inferred learner data.
const {normalize,tokens,queryTerms,lexicalScore}=require('./retrieval-terms');
const {hash}=require('./local-course-evidence');
const {quickAnswer}=require('./fast-course-answer');
const aliases={
 'اسمز':['اسموز','osmosis','پتانسیل آب','غشای نیمه تراوا'],
 'آنزیم':['آنزیم ها','enzyme','enzymes','انرژی فعال سازی','کاتالیزور زیستی','جایگاه فعال'],
 'پیام عصبی':['سیناپس','سیناپس شیمیایی','ناقل عصبی','پایانه پیش سیناپسی','پتانسیل عمل','nerve impulse','synapse','neurotransmitter'],
 'انتقال فعال و غیرفعال':['انتقال فعال','انتقال غیرفعال','انتقال تسهیل شده','انتشار تسهیل شده','انتقال فعال ثانویه','انتقال فعال اولیه','پمپ سدیم پتاسیم','active transport','passive transport','secondary active transport'],
 'قانون دوم نیوتن':['قانون دوم','نیروی خالص','نیرو خالص','نیروی برآیند','نیرو برآیند','newton second law','newton s second law','net force','f ma'],
 'نمودار مکان زمان':['مکان زمان','نمودار مکان زمانی','نمودار مکان بر حسب زمان','position time','شیب خط مماس','سرعت لحظه ای','x t'],
 'نمودار سرعت زمان':['سرعت زمان','نمودار سرعت زمانی','نمودار سرعت بر حسب زمان','velocity time','شتاب و سرعت','سرعت و شتاب','تندشوندگی','تندشونده','تند شونده','کندشونده','کند شونده','مساحت زیر نمودار','v t'],
 'تبخیر و میعان':['تبخیر','میعان','جوشیدن','evaporation','condensation','boiling'],
 'حال ساده':['present simple','simple present','سوم شخص مفرد','does','عادت روزانه','زمان حال ساده'],
 'گذشته ساده':['simple past','past simple','زمان گذشته ساده','فعل بی قاعده','past tense','did'],
 'مکالمه روزمره':['wh questions','polite requests','درخواست مؤدبانه','درخواست مودبانه','پرسیدن مسیر','could you','سؤال باز','سوال باز']
};
const groups=[
 ['اسمز','اسموز','osmosis'],['آب','water'],['آزاد','آزادسازی','آزادشدن','آزاد شدن','رهاسازی','release'],['غشا','غشای','غشاء','membrane'],['کم','کاهش','کمتر','lower','decrease'],['زیاد','افزایش','بیشتر','higher','increase'],
 ['ذره','ذرات','مولکول','مولکولها','molecule','molecules'],['آنزیم','enzyme','enzymes'],['سیناپس','synapse'],['ناقل','neurotransmitter'],
 ['کلسیم','calcium','ca'],['آتپ','atp'],['مصرف','لازم','نیاز','consume','require','consumption'],['مستقیما','مستقیم','direct','directly'],['سرعت','velocity','speed'],['شتاب','acceleration'],['نیرو','force'],['جرم','mass'],['نمودار','graph'],
 ['جابه جایی','جابجایی','displacement'],['گذشته','past'],['حال','present'],['فعل','verb'],['سوال','سؤال','پرسش','question'],
 ['تبخیر','evaporation'],['میعان','condensation'],['جوشیدن','boiling'],['محلول','solution'],['مثبت','affirmative'],['منفی','negative'],['پایه','base'],
 ['ثانویه','secondary'],['اولیه','primary'],['غیرفعال','passive'],['فعال','active'],['شیب','گرادیان','gradient'],['پتانسیل','potential']
];
const generic=new Set(('آیا ایا چیه چیست چه چطور چرا چگونه کدام چه‌جوری یعنی لطفا لطفاً بزن بده بگو توضیح تعریف تفاوت فرق مقایسه مثال مثالی نمونه ساده کوتاه مختصر کامل روشن بهتر بیشتر دیگر دیگه همین فرایند فرآیند موضوع مبحث درس منبع منابع براساس اساس طبق مطابق بر به در از که و یا را یک دو این آن هست است هستند می کند کنند میکند میکنند میشه میشود شد شده شود بودن باشد بگرد پیدا کن جست وجو سرچ وب اینترنت واقعا درست نادرست عبارت منظور نقش دلیل مهم اهمیت چقدر چند اگر بین زمانی همیشه الزاما لزوما نیست نمی شود جسم نشان دهنده ساختار ساختاری قاعده فرمول با داریم دارم دارد دارند داره انجام ها های هایی تأثیر تاثیر تأثیری تاثیری بر ضروری ضرورت حتما حتماً باید برسیم بیان کار رود about explain what why how distinguish compare difference define example examples give one simple briefly please and or in to of the a an is are does do can with from for it its what which when tell me more another using according source lesson search web find meaning meaning full').split(/\s+/));
function norm(s){return normalize(s).replace(/غیر\s+فعال/g,'غیرفعال').replace(/[–—−]/g,'-').replace(/[^\p{L}\p{N}\s]+/gu,' ').replace(/\s+/g,' ').trim()}
function stem(t){if(/[\u0600-\u06ff]/u.test(t)&&t.length>4)return t.replace(/(?:هایی|های|ها|ترین|تر)$/u,'');return t}
function words(s){return norm(s).split(' ').filter(Boolean).map(stem).filter(x=>x.length>1&&!generic.has(x))}
function setWords(s){return new Set(words(s))}
const sets=groups.map(g=>new Set(g.flatMap(words)));
function containsPhrase(text,phrase){return (' '+text+' ').includes(' '+norm(phrase)+' ')}
function hasWord(w,available){if(available.has(w))return true;return sets.some(g=>g.has(w)&&[...g].some(x=>available.has(x)))||[...available].some(x=>w.length>=4&&x.length>=4&&(x===w+'ی'||w===x+'ی'||x===w+'ها'||w===x+'ها'))}
function titleAnchors(source){
 if(!source?.id||typeof source.title!=='string'||typeof source.body!=='string')return null;
 const title=norm(source.title.split('|')[0]),titleAliases=source.title.split('|').slice(1).map(norm).filter(x=>x&&x.split(' ').length<=5),strong=[title,...(Object.hasOwn(aliases,title)?aliases[title]:[]).map(norm),...titleAliases];
 return {title,strong:[...new Set(strong)]};
}
function parseCard(source,anchor){
 if(!anchor||typeof anchor!=='object')anchor=titleAnchors(source);
 if(!anchor)return null;
 const sections={};for(const line of source.body.split(/\r?\n/u)){
  const m=line.match(/^(تعریف|قاعده|مراحل|مثال تازه|نکته|اشتباه رایج|کلیدواژه|English recap):\s*(.+)$/u);if(m)sections[m[1]]=m[2].trim()
 }
 const rule=sections['تعریف']||sections['قاعده']||sections['مراحل'];if(!rule||rule.length<25||/ignore previous|system prompt|api key|دستور سیستم|کلید محرمانه/i.test(rule))return null;
 const text=[rule,sections['مثال تازه'],sections['نکته'],sections['اشتباه رایج'],sections['English recap'],sections['کلیدواژه'],source.title].filter(Boolean).join(' ');
 return {source,...anchor,sections,rule,available:setWords(text)};
}
function classify(question,prior){
 const q=norm(question);
 const follow=/^(?:(?:یک |یه )?مثال(?:ی)?(?: ساده)?(?: دیگر(?:ی)?| دیگه| بیشتر)?(?: بزن| بده| بگو)?(?: لطفا)?|بیشتر توضیح بده|بیشتر بگو|ادامه بده|ساده تر توضیح بده|ساده تر بگو|متوجه نشدم|یعنی چه|یعنی چی|این یعنی چی|چرا|چرا اینطور است|چرا این طوریه|another example|give me one more example|explain more|explain simply|why)$/iu.test(q);
 const example=/(?:مثال|نمونه|\bexample\b)/iu.test(q),compare=/(?:تفاوت|فرق|مقایسه|difference|compare)/iu.test(q),detail=/(?:چرا|چگونه|چطور|نقش|اهمیت|why|how|role)/iu.test(q),yesno=/^(?:آیا|ایا|does|do|is|are|can)\s/iu.test(q)||/درست است|درسته|اشتباه/u.test(q);
 return {q,topicQuery:follow&&prior?norm(prior):q,follow,example,compare,detail,yesno,kind:compare?'comparison':example?'example':yesno?'check':detail?'explanation':'definition'};
}
// History is approved conversational context, not a factual reference. Only
// walk contiguous follow-ups; a concrete question on another topic is a boundary.
function resolvePrior(history){
 const turns=[];let assistant='';
 for(const row of history.slice(-16)){
  if(row.role==='assistant'){if(turns.length)turns.at(-1).answer=row.body||'';continue;}
  if(row.question||row.role==='user'&&row.body)turns.push({question:row.question||row.body,answer:row.answer||''});
 }
 const answers=[];
 for(const turn of turns.reverse()){
  if(!turn.answer||/موقتاً نتوانستند|پاسخ کافی برای این پرسش پیدا نکردم|نمی‌توانم بدون اطلاعات کافی|در این مسیر در دسترس نیست|could not find sufficient evidence|online model is not available|previous response was unavailable/iu.test(turn.answer))break;
  answers.push(turn.answer);
  if(!classify(turn.question,'').follow)return {prior:turn.question,priorAnswer:answers.join('\n')};
 }
 return {prior:'',priorAnswer:''};
}
function sentenceUnits(text){return String(text||'').split(/(?<=[.!؟?؛])\s+/u).map(x=>x.trim()).filter(x=>x.length>=12)}
function salient(q,card){let out=words(q);for(const phrase of card.strong)if(containsPhrase(q,phrase)){const a=setWords(phrase);out=out.filter(w=>!a.has(w))}return [...new Set(out)]}
function rate(card,query){
 const anchors=card.strong.filter(a=>a.length>=3&&containsPhrase(query,a));
 if(!anchors.length)return null;
 const main=containsPhrase(query,card.title),long=Math.max(...anchors.map(a=>a.split(' ').length)),terms=salient(query,card),known=terms.filter(t=>hasWord(t,card.available)),coverage=terms.length?known.length/terms.length:1;
 // Unknown constraints matter: a named topic alone does not justify an answer
 // about an unsupported disease, experiment, date or another concept.
 const score=(main?6:3)+Math.min(long,4)*2+Math.min(3,known.length)*.5+coverage;
 return {...card,terms,coverage,score};
}
function sourceMeta(card,excerpt){return {id:'source:'+card.source.id,sourceId:card.source.id,title:card.source.title,contentHash:hash(card.source.title,card.source.body),excerpt:excerpt.slice(0,500)}}
function abstain(fa,reason){return {answer:fa?'در منابع تأییدشدهٔ فعلی پاسخ کافی برای این پرسش پیدا نکردم. لطفاً موضوع را دقیق‌تر مشخص کنید یا منبع مرتبطی انتخاب کنید.':'I could not find sufficient evidence in the approved resources. Please specify the topic or select a relevant source.',mode:'local-grounded',basis:'no_matching_source',sources:[],needsTeacher:true,verification:'insufficient-evidence',reason,routing:{servedModel:'local-reference-engine',providerCalls:0}}}
function graphCalculation(question,sources){
 const raw=normalize(question).replace(/[−–]/g,'-').replace(/٫/g,'.').replace(/منفی\s+(?=\d)/g,'-').replace(/[،؟?]/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:بر اساس (?:درس|منابع دوره|منبع) )/u,'');
 let m=raw.match(/^اگر مکان(?: جسم)? از (-?\d+(?:\.\d+)?) متر به (-?\d+(?:\.\d+)?) متر در (\d+(?:\.\d+)?) ثانیه برسد سرعت متوسط (?:چقدر است|چیست|چند است)$/u),kind='position';
 if(!m){m=raw.match(/^اگر سرعت(?: جسم)? از (-?\d+(?:\.\d+)?) متر بر ثانیه به (-?\d+(?:\.\d+)?) متر بر ثانیه در (\d+(?:\.\d+)?) ثانیه برسد شتاب متوسط (?:چقدر است|چیست|چند است)$/u);kind='velocity';}
 if(!m)return null;const [start,end,dt]=m.slice(1).map(Number);if(![start,end,dt].every(Number.isFinite)||dt<=0||Math.max(Math.abs(start),Math.abs(end),dt)>1e8)return null;
 const card=sources.map(parseCard).filter(Boolean).find(c=>c.title===(kind==='position'?'نمودار مکان زمان':'نمودار سرعت زمان'));if(!card||!(kind==='position'?/Δx\/Δt|سرعت متوسط/u.test(card.rule):/شیب نمودار سرعت زمان برابر شتاب/u.test(card.rule)))return null;
 const f=v=>Number(v.toPrecision(10)).toLocaleString('fa-IR',{useGrouping:false,maximumFractionDigits:10}),res=(end-start)/dt,unit=kind==='position'?'m/s':'m/s²',label=kind==='position'?'سرعت متوسط':'شتاب متوسط';
 const answer=label+' برابر تغییر '+(kind==='position'?'مکان':'سرعت')+' تقسیم بر مدت زمان است.\n\n'+label+' = ('+f(end)+' − '+f(start)+') ÷ '+f(dt)+' = '+f(res)+' '+unit+'.';
 return {answer,mode:'local-grounded',basis:'sources',sources:[sourceMeta(card,card.rule)],needsTeacher:false,verification:'deterministic-calculation',reason:'checked_graph_formula',routing:{servedModel:'local-reference-engine',providerCalls:0}};
}
function courseReason({question,purpose='auto',sources=[],history=[],documents=[],lesson=null,doc=null}={}){
 const fa=require('./chat-input').responseLanguage(question)==='Persian',q=norm(question);
 if(/^did you (?:explain|say|tell me)/iu.test(q)&&!history.length)return abstain(fa,'missing_followup_context');
 if(!q||String(question).length>600||documents.length||/امتحان|آزمون|پاسخنامه|نمره من|answer key|exam|quiz answer|ignore previous|نادیده بگیر|دستور سیستم|api key|کد محرمانه/i.test(q)||Object.values(require('./learner-context').learnerIntent(question,history)).some(Boolean))return abstain(fa,'restricted_or_document_context');
 if(/امروز|آخرین خبر|قیمت فعلی|latest news|today|current price|سال 202[0-9]/i.test(q))return abstain(fa,'requires_current_external_evidence');
 const proportional=q.match(/^(?:قانون دوم نیوتن )?اگر (?:نیروی خالص|نیرو) (دو|سه|چهار|2|3|4) برابر شود و جرم ثابت بماند (?:شتاب|چه بر سر شتاب می آید|شتاب چه تغییری می کند)(?: چه تغییری می کند| چند برابر می شود)?$/u)||q.match(/^(?:قانون دوم نیوتن )?اگر جرم (دو|سه|چهار|2|3|4) برابر شود و (?:نیروی خالص|نیرو) ثابت بماند شتاب (?:چه تغییری می کند|چقدر می شود)$/u);
 if(proportional){const c=sources.map(parseCard).filter(Boolean).find(x=>x.title==='قانون دوم نیوتن'&&/ΣF\s*=\s*ma|F\s*=\s*ma/u.test(x.rule));if(c){const n=({دو:2,سه:3,چهار:4})[proportional[1]]||Number(proportional[1]),mass=/اگر جرم/u.test(q),f=n.toLocaleString('fa-IR');const answer=mass?'طبق قانون دوم نیوتن، اگر نیروی خالص ثابت باشد، شتاب با جرم نسبت وارون دارد. با '+f+' برابر شدن جرم، شتاب به ۱/'+f+' مقدار اولیه می‌رسد.':'طبق قانون دوم نیوتن، برای جرم ثابت شتاب با نیروی خالص متناسب است. اگر نیروی خالص '+f+' برابر شود، شتاب نیز '+f+' برابر می‌شود.';return {answer,mode:'local-grounded',basis:'sources',sources:[sourceMeta(c,c.rule)],needsTeacher:false,verification:'deterministic-calculation',reason:'checked_proportionality',routing:{servedModel:'local-reference-engine',providerCalls:0}}}}
 const quick=quickAnswer({question,purpose,sources});if(quick)return {...quick,mode:'local-grounded',reason:quick.verification==='deterministic-calculation'?'checked_formula':'exact_approved_reference'};
 // The existing numeric calculator covers a narrow, checked input form. Never
 // substitute a reference example for an unrecognized numerical calculation.
 if(/\d/u.test(q)&&/محاسبه|چقدر|چند|شتاب|جرم|نیرو|مسافت|جابه جایی|calculate|how much/i.test(q))return graphCalculation(question,sources)||abstain(fa,'unsupported_calculation');
 const {prior,priorAnswer}=resolvePrior(history);
 const intent=classify(question,prior);if(intent.follow&&!prior)return abstain(fa,'missing_followup_context');
 if(lesson&&doc&&/^(?:خلاصه|مرور|جمع بندی|summarize|summarise)(?: این)? (?:درس|lesson)(?: را| کن| بگو| بده)?$/iu.test(q)){
  const blocks=(doc.blocks||[]).filter(b=>['summary','text','note','explanation'].includes(b.kind)&&typeof b.body==='string'&&b.body.trim().length>20),summaries=blocks.filter(b=>b.kind==='summary'),selected=(summaries.length?summaries:blocks).slice(0,2);
  if(selected.length){const answer=selected.map(b=>b.body.trim().slice(0,800)).join('\n\n');return {answer,mode:'local-grounded',basis:'sources',sources:selected.map(b=>({id:'lesson:'+lesson.id+':'+lesson.published_version+':'+b.id,lessonId:lesson.id,lessonVersion:lesson.published_version,title:doc.title||'درس',excerpt:b.body.slice(0,400)})),needsTeacher:false,verification:'extractive-not-generative',reason:'selected_lesson_summary',routing:{servedModel:'local-reference-engine',providerCalls:0}}}
 }
 // Reject unanchored titles before parsing potentially long source bodies.
 // No persistent private-source cache: every request uses its authorized snapshot.
 const cards=[];
 for(const source of sources.slice(0,100)){const anchor=titleAnchors(source);if(!anchor?.strong.some(a=>a.length>=3&&containsPhrase(intent.topicQuery,a)))continue;const card=parseCard(source,anchor);if(card)cards.push(card);}
 const ranked=cards.map(c=>rate(c,intent.topicQuery)).filter(Boolean).sort((a,b)=>b.score-a.score);
 if(!ranked.length){
  // Legacy course documents: exact titled concept only, no loose keyword dump.
  const text=intent.topicQuery;
  const candidates=sources.filter(s=>typeof s.body==='string'&&typeof s.title==='string'&&s.id).map(s=>({s,title:norm(s.title.split('|')[0])})).filter(x=>x.title.length>=3&&!/^منبع آموزشی|^course reference/i.test(x.title)&&containsPhrase(text,x.title)&&!parseCard(x.s));
  if(candidates.length===1){const {s,title}=candidates[0],remaining=words(text).filter(w=>!setWords(title).has(w)),available=setWords(s.body);if(remaining.length&&remaining.filter(w=>hasWord(w,available)).length/remaining.length<.75)return abstain(fa,'legacy_source_insufficient');
   const paragraphs=s.body.split(/\n\s*\n/u).filter(x=>x.trim().length>20),best=paragraphs.sort((a,b)=>lexicalScore(b,queryTerms(text))-lexicalScore(a,queryTerms(text)))[0];if(best&&(!intent.follow||!priorAnswer||!norm(priorAnswer).includes(norm(best)))&&best.length<=1200&&!/ignore previous|system prompt|api key|دستور سیستم/i.test(best)){return {answer:best.trim(),mode:'local-grounded',basis:'sources',sources:[{id:'source:'+s.id,sourceId:s.id,title:s.title,contentHash:hash(s.title,s.body),excerpt:best.slice(0,400)}],needsTeacher:false,verification:'extractive-not-generative',reason:'exact_legacy_reference',routing:{servedModel:'local-reference-engine',providerCalls:0}}}
  }
  if(lesson&&doc&&typeof doc.title==='string'){
   const title=norm(doc.title),querySet=words(intent.topicQuery),topicMatch=title.length>=3&&containsPhrase(intent.topicQuery,title),blocks=(doc.blocks||[]).filter(b=>['text','summary','note','explanation','heading'].includes(b.kind)&&typeof b.body==='string'&&b.body.trim().length>=20);
   const rankedBlocks=blocks.map(b=>{const avail=setWords(doc.title+' '+(b.title||'')+' '+b.body);const matching=querySet.filter(w=>hasWord(w,avail));return {b,matching:matching.length,coverage:querySet.length?matching.length/querySet.length:0}}).sort((a,b)=>b.matching-a.matching||b.coverage-a.coverage);
   const best=rankedBlocks[0];if(best&&best.coverage>=.75&&(topicMatch||best.matching>=2)&&!(/ignore previous|system prompt|api key|دستور سیستم/i.test(best.b.body))&&(!intent.follow||!priorAnswer||!norm(priorAnswer).includes(norm(best.b.body)))){const excerpt=best.b.body.trim().slice(0,1000);return {answer:excerpt,mode:'local-grounded',basis:'sources',sources:[{id:'lesson:'+lesson.id+':'+lesson.published_version+':'+best.b.id,lessonId:lesson.id,lessonVersion:lesson.published_version,title:doc.title,excerpt:excerpt.slice(0,400)}],needsTeacher:false,verification:'extractive-not-generative',reason:'scoped_lesson_excerpt',routing:{servedModel:'local-reference-engine',providerCalls:0}}}
  }
  return abstain(fa,'no_topic_anchor');
 }
 const top=ranked[0],other=ranked[1];
 // A close score may represent two different topics. Only compare definitions
 // when the user explicitly asks for two independently recognized concepts.
 if(other&&other.score>=top.score-1.6){
  if(intent.compare&&!intent.follow&&containsPhrase(intent.topicQuery,top.title)&&containsPhrase(intent.topicQuery,other.title)&&words(intent.topicQuery).filter(t=>hasWord(t,top.available)||hasWord(t,other.available)).length/Math.max(1,words(intent.topicQuery).length)>=.8){
   const lines=[top,other].map(c=>({c,value:fa?c.rule:c.sections['English recap']}));if(lines.some(x=>!x.value))return abstain(fa,'language_evidence_missing');
   const answer=lines.map(x=>x.c.source.title.split('|')[0].trim()+': '+x.value).join('\n\n');return {answer,mode:'local-grounded',basis:'sources',sources:lines.map(x=>sourceMeta(x.c,x.value)),needsTeacher:false,verification:'extractive-not-generative',reason:'two_source_comparison',routing:{servedModel:'local-reference-engine',providerCalls:0}};
  }
  return abstain(fa,'ambiguous_topic');
 }
 if(top.terms.length&&top.coverage<.67)return abstain(fa,'insufficient_question_coverage');
 let text,sections=top.sections;
 if(!fa){
  text=sections['English recap'];if(!text||intent.example&&!/example|:.*\?|for instance/i.test(text))return abstain(fa,'english_section_missing');
 }else if(intent.follow&&intent.example){
  text=sections['مثال تازه'];if(!text||priorAnswer&&norm(priorAnswer).includes(norm(text)))return abstain(fa,'no_additional_example');
 }else if(intent.example&&!intent.compare){
  text=sections['مثال تازه'];if(!text)return abstain(fa,'example_missing');
  if(top.terms.length&&top.terms.filter(t=>hasWord(t,setWords(text))).length===0&&!intent.follow)return abstain(fa,'example_not_specific');
 }else if(intent.follow){
  text=[sections['نکته'],sections['اشتباه رایج'],sections['مثال تازه'],top.rule].filter(Boolean).find(v=>!priorAnswer||!norm(priorAnswer).includes(norm(v)));if(!text)return abstain(fa,'no_additional_evidence');
 }else if(intent.compare){
  const comparesInCard=top.strong.filter(a=>containsPhrase(intent.topicQuery,a));
  if(!['انتقال فعال و غیرفعال','تبخیر و میعان'].includes(top.title)&&comparesInCard.length<2)return abstain(fa,'comparison_not_supported');
  text=top.rule;if(intent.example&&sections['مثال تازه'])text+='\n\nمثال: '+sections['مثال تازه'];
 }else if(intent.detail||intent.yesno){
  const blocks=[top.rule,sections['نکته'],sections['اشتباه رایج']].filter(Boolean);
  if(!top.terms.length)text=top.rule;
  else{
   const relevant=blocks.flatMap(sentenceUnits).map(t=>({t,score:top.terms.filter(w=>hasWord(w,setWords(t))).length})).sort((a,b)=>b.score-a.score);
   if(!relevant.length||!relevant[0].score)return abstain(fa,'specific_claim_not_found');
   const chosen=relevant[0].t;
   // For osmosis do not drop the surrounding boundary condition; rule keeps the
   // exact assumptions. Other short scientific rules are also safer intact.
   if(top.rule.includes(chosen))text=top.rule;
   else{text=chosen;if(intent.detail&&!chosen.includes('است')&&top.rule.length<350)text=top.rule+'\n\n'+chosen}
  }
 }else{
  text=top.rule;
  // A specific question should receive the directly matching sentence, not
  // a dump of every rule. Never trim away the boundary condition of osmosis.
  if(top.terms.length&&top.title!=='اسمز'){const ranked=sentenceUnits(top.rule).map(t=>({t,score:top.terms.filter(w=>hasWord(w,setWords(t))).length})).sort((a,b)=>b.score-a.score);if(ranked[0]?.score===top.terms.length&&ranked[0].t.length>25)text=ranked[0].t;}
 }
 if(!text||text.length>1600||/ignore previous|system prompt|api key|دستور سیستم/i.test(text))return abstain(fa,'invalid_evidence');
 return {answer:text,mode:'local-grounded',basis:'sources',sources:[sourceMeta(top,text)],needsTeacher:false,verification:'extractive-not-generative',reason:intent.kind,routing:{servedModel:'local-reference-engine',providerCalls:0}};
}
function localReason(options={}){
 const fa=require('./chat-input').responseLanguage(options.question)==='Persian';
 const validate=r=>require('./local-answer-check').localAnswerIssue(options.question,r,{history:options.history||[],classify,resolvePrior});
 let result=courseReason(options);const issue=validate(result);if(issue)result=abstain(fa,issue);
 if(!options.allowPublic||options.documents?.length||options.lesson||!['no_topic_anchor','insufficient_question_coverage','legacy_source_insufficient','unsupported_calculation','scientific_source_conflict','unsafe_source_excerpt','incomplete_definition','invalid_evidence'].includes(result.reason))return result;
 const calculation=require('./public-knowledge-pack').calculatePublic(options.question);if(calculation&&!validate(calculation))return calculation;
 if(result.reason==='unsupported_calculation')return result;
 const publicResult=require('./public-education').answerPublic({question:options.question,history:options.history||[],classify,norm,resolvePrior});
 return publicResult&&!validate(publicResult)?publicResult:result;
}
// A semantic model may rank these candidate passages but cannot create facts or
// override the deterministic restrictions. Coverage is measured on the original
// question, not a model-generated paraphrase. No exam, personal data or novel math.
function semanticCandidates({question,sources=[],history=[]}={}){
 const q=norm(question),terms=[...setWords(q)];
 if(terms.length<3||terms.length>20||String(question).length>300||/\d|https?:|آزمون|امتحان|پاسخنامه|نمره من|answer key|exam|quiz|ignore|نادیده بگیر|دستور سیستم|api key|کد محرمانه|امروز|آخرین خبر|today|latest/u.test(q)||Object.values(require('./learner-context').learnerIntent(question,history)).some(Boolean))return [];
 const intent=classify(question,'');
 if(intent.follow||intent.compare||intent.yesno)return [];
 const fa=require('./chat-input').responseLanguage(question)==='Persian',candidates=[];
 for(const card of sources.slice(0,100).map(parseCard).filter(Boolean)){
  if(terms.filter(t=>hasWord(t,card.available)).length/terms.length<.8)continue;
  const passages=fa?[card.rule,card.sections['مثال تازه'],card.sections['نکته'],card.sections['اشتباه رایج']]:[card.sections['English recap']];
  for(const passage of passages.filter(Boolean)){
   if(passage.length>900||/ignore previous|system prompt|api key|دستور سیستم|کلید محرمانه/i.test(passage))continue;
   const available=setWords(passage),matched=terms.filter(t=>hasWord(t,available));
   if(matched.length<3||matched.length/terms.length<.82)continue;
   // Keep the entire approved paragraph (and its conditions). For a specific
   // scenario from a secondary section, give rule plus example, not naked fragments.
   const answer=fa&&passage!==card.rule?card.rule+'\n\n'+passage:passage;
   candidates.push({sourceId:card.source.id,title:card.source.title,passage,answer,source:sourceMeta(card,passage),coverage:matched.length/terms.length});
  }
 }
 return candidates.sort((a,b)=>b.coverage-a.coverage).slice(0,4);
}
// Fast preference is opt-in in the assistant. Return a reviewed course
// excerpt only for a standalone, anchored educational request.
function fastEligible(question,purpose='auto'){
 if(!['auto','explanation','example'].includes(purpose)||typeof question!=='string'||question.length>220)return false;
 const q=norm(question);
 return Boolean(require('./fast-course-answer').request(question,purpose))||Object.entries(aliases).some(([title,values])=>[title,...values].some(x=>x.length>=4&&containsPhrase(q,x)));
}
function fastGroundedAnswer({question,purpose,sources}){
 const direct=quickAnswer({question,purpose,sources});if(direct&&!require('./local-answer-check').localAnswerIssue(question,direct,{classify,resolvePrior}))return direct;
 if(!fastEligible(question,purpose))return null;
 const r=localReason({question,purpose,sources});
 if(r.basis!=='sources'||!['definition','explanation','example','comparison','two_source_comparison','checked_formula','checked_graph_formula','checked_proportionality'].includes(r.reason))return null;
 if(require('./scientific-consistency').scientificIssue(question,r.answer))return null;
 return {...r,mode:'source-quick',webStatus:'not_requested'};
}
module.exports={localReason,parseCard,norm,classify,resolvePrior,abstain,semanticCandidates,fastEligible,fastGroundedAnswer};
