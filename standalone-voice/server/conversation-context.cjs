'use strict';
// Local conversation routing: only a complete prior turn is considered context.
// Never invent a referent from an unrelated old subject or rewrite the transcript.
const norm=s=>String(s||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200d]/g,' ').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
const followPattern=/^(?:(?:خب|خوب|حالا|باشه|آره|بله|نه|پس|بعد|خودت|آفرین|لطفا)\s+)*(?:(?:با )?(?:یک |یه )?(?:مثال|نمونه)(?:ی| ساده)?(?: دیگر(?:ی)?| دیگه| بیشتر)?(?: بزن| بده| بگو| توضیح بده)?|مثالش را بگو|مثالش رو بگو|توضیحش بده|راجع بهش بیشتر بگو|بیشتر توضیح بده|بیشتر بگو|ادامه بده|ادامه ش بده|دوباره توضیح بده|ساده تر توضیح بده|ساده تر بگو|متوجه نشدم|نفهمیدم|منظورت چیه|یعنی چه|یعنی چی|چرا|چطور|چی|نه|خب|آره|بله|باشه|به انگلیسی بگو|به فارسی بگو|another example|give me another example|explain more|explain simply|why|how|what do you mean|say it in english|say it in persian|continue|yes|no)(?: لطفا)?$/iu;
const referPattern=/(?:این |همین |اون |آن )(?:فرایند|فرآیند|پدیده|انتقال|حالت|مبحث|مطلب|قانون|موضوع|واکنش|مورد|منبع|روش|مثال|مسئله)|(?:^|\s)(?:فرقش|دلیلش|چراش|مثالش|تفاوتش|فرمولش)(?:\s|$)|\bthis (?:process|phenomenon|mechanism|example|concept)|\bit (?:need|require|use|mean|work|happen)/iu;
// Persian conversational speech frequently omits the subject entirely. Only
// a narrow predicate-only follow-up is inherited; a new explicit subject keeps
// its own context and an unanswered intervening question still breaks scope.
const implicitPredicate=/^(?:(?:خب|پس|حالا) )?(?:(?:آیا|ایا) )?(?:به (?:جرم|دما|فشار|غلظت|انرژی) (?:وابسته (?:است|هست)|بستگی دارد)|(?:انرژی|atp) (?:مصرف می ?(?:کند|کنه)|لازم (?:دارد|داره)|نیاز (?:دارد|داره))|به (?:انرژی|atp) نیاز (?:دارد|داره)|غلظت ها (?:برابر (?:است|هست|می شوند)|یکسان (?:است|هست)))(?: ؟)?$/u;
// A trailing short-answer instruction changes presentation, not the subject.
function presentationIntent(question){
 return norm(question).replace(/\s+(?:فقط|در) (?:یک|یه) جمله(?: (?:کوتاه(?: و ساده)?|ساده(?: و کوتاه)?|کامل|روشن))?(?: بگو| پاسخ بده| توضیح بده)?$/u,'');
}
// Exact common spoken forms only. A second changing factor or a different
// explicit subject cannot be treated as an evaporation temperature question.
function temperatureFollowup(question){
 const q=presentationIntent(question);
 const m=q.match(/^(?:(?:خب|پس|حالا) )?اگر (?:(?:هوا|محیط) (گرم|سرد|خنک) تر (?:باشد|شود|بشه)|دما ((?:بالا|پایین)(?: ?تر)?) (?:برود|بره|شود|بشه)|دما (افزایش|کاهش) یابد) (?:(تبخیر(?: آب)?) )?(?:چه تغییری می کند|چه اتفاقی می افتد|چه می شود|چی می شه|چی می شود|چی)$/u);
 if(!m)return null;
 return {warmer:/گرم|بالا|افزایش/u.test(m[1]||m[2]||m[3]),explicit:!!m[4]};
}
function wetClothesQuestion(question){
 return /^(?:(?:خب|پس|حالا) )?چرا لباس(?: های)? (?:خیس|مرطوب)(?: در هوا| در آفتاب)? خشک می ?(?:شود|شوند|شه)$/u.test(presentationIntent(question));
}
function followKind(question){
 const intent=presentationIntent(question);
 const thermal=temperatureFollowup(intent);if(thermal&&!thermal.explicit)return 'referential';
 const distinctExample=/^(?:(?:حالا|بعد|خب|لطفا) )?(?:یک |یه )?(?:مثال|نمونه) (?:دیگر|دیگه|دیگری)(?: و متفاوت)?(?: بزن| بده| بگو)?$/u;
 return followPattern.test(intent)||distinctExample.test(intent)?'bare':referPattern.test(intent)||implicitPredicate.test(intent)?'referential':'new';
}
function previousSubject(history=[]){for(const m of history.filter(x=>x.role==='user'&&typeof x.content==='string').slice(-12).reverse()){if(followKind(m.content)==='new')return m.content;}return '';}
function language(question,history=[]){
 const q=String(question);
 if(/از این به بعد|از حالا به بعد|همیشه|from now on|always respond/iu.test(q)){
  if(/انگلیسی|english/iu.test(q)&&!/فارسی|persian|farsi/iu.test(q))return 'English';
  if(/فارسی|persian|farsi/iu.test(q)&&!/انگلیسی|english/iu.test(q))return 'Persian';
 }
 if(/(?:به زبان انگلیسی|به انگلیسی|پاسخ را انگلیسی|answer in english|respond in english|in english please)/iu.test(q))return 'English';
 if(/(?:به زبان فارسی|به فارسی|پاسخ را فارسی|answer in persian|respond in farsi|in persian please)/iu.test(q))return 'Persian';
 // Respect an explicitly lasting preference, not the language of a stale answer.
 for(const m of history.filter(x=>x.role==='user').slice(-12).reverse()){
  if(!/از این به بعد|از حالا به بعد|همیشه|from now on|always respond/iu.test(m.content))continue;
  if(/انگلیسی|english/iu.test(m.content)&&!/فارسی|persian|farsi/iu.test(m.content))return 'English';
  if(/فارسی|persian|farsi/iu.test(m.content)&&!/انگلیسی|english/iu.test(m.content))return 'Persian';
 }

 const letters=q.match(/\p{L}/gu)||[],fa=letters.filter(c=>/[\u0600-\u06ff]/u.test(c)).length;
 if(fa>0)return 'Persian';if(/[a-z]/i.test(q))return 'English';
 const last=history.filter(m=>m.role==='user').at(-1)?.content||'';return last&&last!==q?language(last,[]):'Persian';
}
// Keep recent paired turns within a bounded prompt. Preserve the latest
// substantive anchor when a legitimate follow-up would otherwise lose it.
function selectHistory(history=[],question=''){
 const turns=[];for(let i=0;i<history.length-1;i++){const a=history[i],b=history[i+1];if(a?.role==='user'&&b?.role==='assistant'&&typeof a.content==='string'&&typeof b.content==='string'){turns.push([a,b]);i++;}}
 const picked=[];let chars=0;for(let i=turns.length-1;i>=0&&picked.length<8;i--){const pair=turns[i],size=pair[0].content.length+pair[1].content.length;if(chars+size>12000&&picked.length)break;picked.unshift(pair);chars+=size;}
 if(followKind(question)!=='new'){const anchor=previousSubject(history);const pair=turns.findLast(p=>p[0].content===anchor);if(pair&&!picked.includes(pair)){const size=pair[0].content.length+pair[1].content.length;while(picked.length>=8||chars+size>12000&&picked.length>1){let removed=picked.shift();chars-=removed[0].content.length+removed[1].content.length;}if(chars+size<=16000)picked.unshift(pair);}}
 return picked.flat();
}
function contextFor(question,history=[],voice=false){
 const kind=followKind(question),prior=kind==='new'?'':previousSubject(history),lang=language(question,history);
 // Only a narrow, contextual hint for known high-confidence Vosk spellings.
 // The original query remains the sole user message and visible transcript.
 const q=norm(question),p=norm(previousSubject(history)),hints=[];
 if(voice&&/(?:^| )اسموز(?: |$)/u.test(q))hints.push('اسموز may mean اسمز (osmosis).');
 if(voice&&/چرخه آب|تبخیر|میعان/u.test(p)&&/(?:^| )چرخ باب(?: |$)/u.test(q))hints.push('In this water-cycle context, چرخ باب may mean چرخهٔ آب; ask if unsure.');
 const messages=selectHistory(history,question);
 return {kind,prior,lang,messages,hints,clarify:kind!=='new'&&!prior&&!messages.length};
}
module.exports={norm,presentationIntent,temperatureFollowup,wetClothesQuestion,followKind,previousSubject,language,selectHistory,contextFor};


