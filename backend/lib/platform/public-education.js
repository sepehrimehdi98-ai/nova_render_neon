'use strict';
// Original reviewed Persian educational explanations, not retrieved web pages.
// Public reference cards are intentionally narrow and never override course material.
const cards=[
 {id:'projectile',title:'OpenStax · College Physics 2e, 3.4 Projectile Motion',url:'https://openstax.org/books/college-physics-2e/pages/3-4-projectile-motion',topics:['حرکت پرتابی','پرتاب عمودی','پرتابه'],rule:'با صرف‌نظر از مقاومت هوا و در نزدیکی سطح زمین، شتاب جسم پرتاب‌شده همواره رو به پایین و تقریباً برابر g است. در حرکت پرتابی، مؤلفهٔ افقی سرعت ثابت می‌ماند و مؤلفهٔ عمودی سرعت تغییر می‌کند.',detail:'در بالاترین نقطهٔ مسیر پرتابه، مؤلفهٔ عمودی سرعت صفر است، اما شتاب همچنان رو به پایین است. اگر پرتاب عمودی نباشد، سرعت افقی صفر نیست.',example:'توپی که با زاویه به بالا پرتاب می‌شود، در اوج مسیر هنوز سرعت افقی دارد. توپی که کاملاً عمودی پرتاب شود در اوج لحظه‌ای سرعت صفر دارد.'},
 {id:'heat-capacity',title:'OpenStax · College Physics 2e, 14.2 Heat Capacity',url:'https://openstax.org/books/college-physics-2e/pages/14-2-temperature-change-and-heat-capacity',topics:['گرمای ویژه','ظرفیت گرمایی ویژه'],rule:'گرمای ویژه مقدار انرژی لازم برای افزایش دمای یک کیلوگرم از ماده به اندازهٔ یک درجهٔ سلسیوس است. در نبود تغییر فاز، رابطهٔ Q = mcΔT برقرار است، اگر گرمای ویژه در این بازه تقریباً ثابت باشد.',detail:'گرمای ویژه به جرم نمونه وابسته نیست، اما ظرفیت گرمایی کل جسم برابر mc است و با جرم افزایش می‌یابد.',example:'اگر جرم دو نمونه از یک ماده متفاوت باشد، برای افزایش مساوی دمای نمونهٔ سنگین‌تر باید انرژی بیشتری منتقل شود.'},
 {id:'conduction',title:'OpenStax · College Physics 2e, 14.5 Conduction',url:'https://openstax.org/books/college-physics-2e/pages/14-5-conduction',topics:['رسانش گرمایی','رسانش گرما','هدایت گرمایی'],rule:'رسانش گرمایی انتقال انرژی گرمایی در اثر اختلاف دما، بدون جابه‌جایی کلی ماده است. در بسیاری از جامدات انتقال انرژی از طریق برهم‌کنش ذرات و در فلزات همچنین الکترون‌های آزاد صورت می‌گیرد.',detail:'در یک لایهٔ یکنواخت و در حالت پایدار، نرخ انتقال گرما با رسانندگی گرمایی، سطح مقطع و اختلاف دما نسبت مستقیم دارد و با ضخامت نسبت وارون دارد.',example:'دستهٔ فلزی قاشقی که در آب داغ قرار گرفته گرم می‌شود؛ روکش عایق می‌تواند سرعت انتقال گرما به دست را کاهش دهد.'},
 {id:'atom-number',title:'OpenStax · Chemistry 2e, 2.3 Atomic Structure and Symbolism',url:'https://openstax.org/books/chemistry-2e/pages/2-3-atomic-structure-and-symbolism',topics:['عدد اتمی','عدد جرمی','ایزوتوپ','ایزوتوپ ها'],rule:'عدد اتمی تعداد پروتون‌های هسته است و نوع عنصر را مشخص می‌کند. عدد جرمی مجموع تعداد پروتون‌ها و نوترون‌هاست. ایزوتوپ‌های یک عنصر عدد اتمی یکسان و تعداد نوترون‌های متفاوت دارند.',detail:'عدد جرمی یک عدد صحیح است؛ جرم اتمی میانگین یک عنصر در جدول تناوبی ممکن است اعشاری باشد، زیرا میانگین وزنی جرم ایزوتوپ‌های طبیعی آن است.',example:'کربن-۱۲ و کربن-۱۳ هر دو ۶ پروتون دارند، اما به ترتیب ۶ و ۷ نوترون دارند.'},
 {id:'logarithm',title:'OpenStax · Algebra and Trigonometry 2e, 6.3 Logarithmic Functions',url:'https://openstax.org/books/algebra-and-trigonometry-2e/pages/6-3-logarithmic-functions',topics:['لگاریتم','تابع لگاریتمی','logarithm'],rule:'لگاریتم پاسخ این پرسش است که پایه را به چه توانی برسانیم تا به عدد مورد نظر برسیم. اگر b مثبت و مخالف ۱ و x مثبت باشد، log_b(x) = y دقیقاً زمانی برقرار است که b^y = x.',detail:'لگاریتم تابع وارون تابع نمایی با همان پایه است؛ در اعداد حقیقی لگاریتم فقط برای ورودی مثبت تعریف می‌شود.',example:'log₂(8) = 3، زیرا ۲ به توان ۳ برابر ۸ است.'},
 {id:'meiosis',title:'OpenStax · Biology 2e, 11 Chapter Summary',url:'https://openstax.org/books/biology-2e/pages/11-chapter-summary',topics:['میوز','میتوز','تقسیم میوز','تقسیم میتوز'],rule:'میتوز یک تقسیم هسته‌ای است که معمولاً تعداد مجموعه‌های کروموزومی را حفظ می‌کند. میوز پس از یک بار همانندسازی DNA شامل دو تقسیم هسته‌ای است که تعداد مجموعه‌های کروموزومی را نصف می‌کند.',detail:'در میوز علاوه بر کاهش تعداد مجموعه‌های کروموزومی، نوترکیبی و جدایی مستقل کروموزوم‌ها به تنوع ژنتیکی کمک می‌کنند.',example:'در انسان، سلول‌های دارای ۴۶ کروموزوم در مسیر تولید گامت با میوز، سلول‌های هاپلوئید با ۲۳ کروموزوم ایجاد می‌کنند.'},
];
function answerPublic({question,history,classify,norm,resolvePrior}){
 const packed=require('./public-knowledge-pack').answerPack({question,history,classify,norm,resolvePrior});if(packed)return packed;
 const {prior,priorAnswer}=resolvePrior(history),intent=classify(question,prior),query=intent.topicQuery;
 // Explicitly avoid claiming a general card answers a novel scenario. Only
 // recognized topic + ordinary request words, or these checked exact questions.
 const clean=s=>s.replace(/(?:^| )(?:لطفا|یک|یه|مثال|مثالی|بزن|بده|بگو|چیه|چیست|چطور|چگونه|چرا|تعریف|کن|توضیح|دهید|ده|ساده|مختصر|کوتاه|است|هست|در|از|و|بین|فرق|تفاوت|مقایسه|چه|می|شود|میشود|یعنی|درباره)(?= |$)/gu,' ').replace(/\s+/g,' ').trim();
 const vertical=/^(?:آیا |ایا )?(?:در (?:بالاترین نقطه|اوج) پرتاب عمودی(?: رو به بالا)? (?:شتاب|شتاب جسم) (?:صفر است|چقدر است|چیست)|(?:شتاب|شتاب جسم) (?:در بالاترین نقطه|در اوج) پرتاب عمودی(?: رو به بالا)? (?:صفر است|چقدر است|چیست))$/u.test(query);
 const apexWhy=/^(?:چرا )(?:(?:در اوج|در بالاترین نقطه) (?:حرکت پرتابی|پرتاب عمودی|پرتابه) شتاب(?: جسم)? صفر (?:است|نیست)|شتاب(?: جسم)? (?:در اوج|در بالاترین نقطه) (?:حرکت پرتابی|پرتاب عمودی|پرتابه) صفر (?:است|نیست))$/u.test(query);
 const metal=/^چرا (?:فلز|فلزها|فلز ها|فلزات) گرما را بهتر از چوب منتقل (?:می کنند|میکنند|می کند|میکند)(?: در دو جمله)?$/u.test(query);
 const matched=cards.filter(c=>metal?c.id==='conduction':c.topics.some(t=>(' '+query+' ').includes(' '+norm(t)+' ')));
 if(matched.length!==1)return null;
 const card=matched[0];
 const residual=clean(card.topics.reduce((v,t)=>v.replace(new RegExp('(^| )'+norm(t)+'(?= |$)','gu'),' '),query));
 const scenario=card.id==='projectile'&&(/^(?:آیا |ایا )?(?:در اوج|در بالاترین نقطه) (?:حرکت پرتابی|پرتاب عمودی|پرتابه) (?:شتاب|سرعت|سرعت عمودی|مؤلفه عمودی سرعت|مولفه عمودی سرعت) (?:صفر است|چقدر است|چیست)$/u.test(query)||/^(?:آیا |ایا )?(?:شتاب|سرعت|سرعت عمودی|مؤلفه عمودی سرعت|مولفه عمودی سرعت) (?:در اوج|در بالاترین نقطه)(?: حرکت پرتابی| پرتاب عمودی| پرتابه)? (?:صفر است|چقدر است|چیست)$/u.test(query))||card.id==='heat-capacity'&&/^(?:آیا |ایا )?گرمای ویژه به جرم(?: نمونه)? وابسته (?:است|هست)$/u.test(query);
 if(residual&&!scenario&&!vertical&&!metal&&!apexWhy)return null;
 // Only reviewed Persian text. Explicitly avoid English request and mixed
 // language queries beyond technical notation to preserve language correctness.
 if(require('./chat-input').responseLanguage(question)!=='Persian')return null;
 let answer;
 if(vertical&&!intent.follow)answer='در بالاترین نقطهٔ پرتاب عمودی سرعتِ جسم لحظه‌ای صفر می‌شود، اما شتاب آن صفر نیست. با صرف‌نظر از مقاومت هوا، شتاب همچنان رو به پایین و تقریباً برابر g است.';
 else if(apexWhy&&!intent.follow)answer='در اوج پرتابه فقط مؤلفهٔ عمودی سرعت لحظه‌ای صفر می‌شود. بدون مقاومت هوا و در نزدیکی سطح زمین، گرانش همچنان برقرار است و شتاب تقریباً برابر g و رو به پایین است.';
 else if(metal&&!intent.follow)answer='در فلزها الکترون‌های آزاد به انتقال سریع‌تر انرژی گرمایی کمک می‌کنند، علاوه بر انتقال انرژی میان ذرات شبکه. چوب الکترون‌های آزاد مشابه فلز ندارد و معمولاً رسانندگی گرمایی بسیار کمتری دارد.';
 else if(scenario&&!intent.follow)answer=card.detail;
 else if(intent.follow){const choices=intent.example?[card.example]:[card.detail,card.example,card.rule];answer=choices.find(v=>!norm(priorAnswer).includes(norm(v)));}
 else answer=intent.example?card.example:card.rule;
 if(!answer)return null;
 return {answer,basis:'sources',mode:'local-grounded',verification:'reviewed-public-reference',reason:'local_public_reference',sources:[{id:'public-reference:'+card.id,title:card.title,url:card.url,excerpt:answer}],needsTeacher:false,routing:{servedModel:'local-reference-engine',providerCalls:0}};
}
module.exports={answerPublic};

