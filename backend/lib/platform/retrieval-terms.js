'use strict';
// Small, auditable vocabulary expansion. This is lexical retrieval, not a semantic model.
const groups=[
 ['variable','variables','متغیر','متغیرها'],
 ['assignment','assign','assigned','reassignment','مقداردهی','انتساب','تخصیص'],
 ['equality','equal','equals','comparison','compare','برابری','مقایسه'],
 ['loop','loops','iteration','iterate','repetition','repeat','repeats','حلقه','حلقه‌ها','تکرار'],
 ['function','functions','تابع','توابع'],
 ['list','lists','فهرست','لیست'],
 ['dictionary','dictionaries','mapping','دیکشنری','واژه‌نامه'],
 ['condition','conditional','شرط','شرطی'],
 ['output','print','display','خروجی','چاپ'],
 ['input','ورودی'],['error','errors','exception','خطا','اشکال'],
 ['stomata','stoma','روزنه','روزنه‌ها'],['osmosis','اسمز'],['diffusion','پخش','انتشار'],['membrane','membranes','غشا','غشاء'],
 ['enzyme','enzymes','آنزیم'],['neuron','neurons','نورون'],['synapse','synapses','سیناپس'],['mitochondria','mitochondrion','میتوکندری'],
 ['photosynthesis','فتوسنتز'],['respiration','تنفس'],['meiosis','میوز'],['mitosis','میتوز'],
 ['acceleration','شتاب'],['velocity','speed','سرعت'],['force','forces','نیرو'],['net','خالص','برآیند'],['mass','جرم'],
 ['displacement','جابه‌جایی','جابجایی'],['friction','اصطکاک'],['momentum','تکانه'],['gravity','گرانش'],
 ['tense','زمان دستوری'],['past','گذشته','ماضی'],['present','حال'],['future','آینده'],['verb','verbs','فعل'],['noun','nouns','اسم'],['pronoun','pronouns','ضمیر'],['plural','جمع'],
 ['mascot','نماد'],['count','total','تعداد','مجموع'],
];
const stop=new Set('the and this that file document selected uploaded according from what please only summarize summarise summary important points about review says say does content details explain how is are a an to in of for my your it do did me you we with answer این آن فایل سند اساس براساس لطفا لطفاً خلاصه نکات مهم جمع بندی بررسی متن بگو چیست چطور چگونه را از به در و که یک من شما برای است هست باشد بود شده شود می کند کنند دارد دارند چه چرا کدام'.split(' '));
function normalize(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x06f0)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x0660)).replace(/\u200c/g,' ');}
function tokens(value){const raw=normalize(value).match(/[\p{L}\p{N}_]+/gu)||[];return [...new Set(raw.flatMap(t=>t.includes('_')?[t,...t.split('_')]:[t]).filter(t=>t.length>1&&!stop.has(t)))];}
const vocabulary=groups.map(g=>new Set(g.flatMap(tokens)));
function queryTerms(question){const original=tokens(question).slice(0,32),weights=new Map(original.map(t=>[t,1]));for(const group of vocabulary)if(original.some(t=>group.has(t)))for(const t of group)if(!weights.has(t))weights.set(t,0.45);return weights;}
function lexicalScore(text,terms){const present=new Set(tokens(text));let score=0;for(const [term,weight] of terms)if(present.has(term))score+=weight;return score;}
function bestExcerpt(text,question,limit=2200){text=String(text||'');if(text.length<=limit)return text;const terms=queryTerms(question);let best=0,score=-1;for(let i=0;i<text.length;i+=Math.max(1,Math.floor(limit*0.75))){const value=lexicalScore(text.slice(i,i+limit),terms);if(value>score){score=value;best=i}}return text.slice(best,best+limit);}
module.exports={normalize,tokens,queryTerms,lexicalScore,bestExcerpt};
