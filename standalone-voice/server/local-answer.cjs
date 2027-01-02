'use strict';
// Reviewed, independently worded educational statements. A local answer is
// used only when a specific supported intent can be resolved without guessing.
const {cards}=require('./knowledge.cjs');
const {norm,contextFor,temperatureFollowup,wetClothesQuestion}=require('./conversation-context.cjs');
const {quantities}=require('./spoken-number.cjs');
const entry=(id,aliases,fa,en,faExamples,enExamples)=>({id,aliases,fa,en,examples:{fa:faExamples,en:enExamples}});
const concepts=[
 entry('phase-change',['تبخیر','evaporation'],'تبخیر، تبدیل مایع به بخار از سطح آن است.','Evaporation is the conversion of a liquid to vapor at its surface.',['آب لباس خیس در هوا تبخیر می‌شود و لباس خشک می‌شود.','آب در یک بشقاب باز، به‌تدریج تبخیر می‌شود.'],['Wet clothes dry as water evaporates.','Water in an open dish gradually evaporates.']),
 entry('phase-change',['میعان','چگالش','condensation'],'میعان، تبدیل بخار به مایع و آزاد شدن گرماست.','Condensation converts vapor to liquid and releases heat.',['بخار آب روی شیشهٔ سرد به قطره‌های آب تبدیل می‌شود.','روی لیوان سرد، بخار آب هوا به قطره تبدیل می‌شود.'],['Water vapor forms droplets on a cold window.','Water vapor condenses on a cold glass.']),
 entry('phase-change',['جوشیدن','جوشش','نقطه جوش','boiling'],'جوشیدن هنگامی رخ می‌دهد که فشار بخار مایع با فشار محیط برابر شود.','Boiling occurs when a liquid’s vapor pressure equals the surrounding pressure.',['آب در فشار معمول هوا در حدود صد درجهٔ سلسیوس می‌جوشد.','در ارتفاعات، فشار هوا کمتر است و آب در دمای پایین‌تری می‌جوشد.'],['Water boils near 100°C at standard atmospheric pressure.','At higher elevations, water boils at a lower temperature.']),
 entry('osmosis-diffusion',['اسمز','اسموز','osmosis'],'در اسمز، آب از غشای نیمه‌تراوا به سمت پتانسیل آب کمتر حرکت می‌کند.','Osmosis is net water movement across a selectively permeable membrane toward lower water potential.',['در فشار برابر، آب از غشا به طرف محلول نمک غلیظ‌تر می‌رود.','در فشار برابر و با غشای نفوذناپذیر به حل‌شونده، آب به محیط غلیظ‌تر می‌رود.'],['With equal pressure and a salt-impermeable membrane, water initially moves toward the salt solution.','At equal pressure, water can enter a cell with a higher concentration of impermeant solutes.']),
 entry('osmosis-diffusion',['انتشار','diffusion'],'در انتشار، ذرات به‌طور خالص از غلظت بیشتر به کمتر جابه‌جا می‌شوند.','Diffusion is net particle movement down a concentration gradient.',['اکسیژن از کیسه‌های هوایی ریه به خون دارای اکسیژن کمتر انتشار می‌یابد.','رنگ خوراکی در آب پخش می‌شود تا غلظت یکنواخت‌تر شود.'],['Oxygen diffuses from alveoli into blood down its concentration gradient.','Food coloring spreads through water.']),
 entry('active-transport',['انتقال فعال','active transport'],'انتقال فعال برای جابه‌جایی مواد برخلاف گرادیان الکتروشیمیایی به انرژی نیاز دارد.','Active transport uses energy to move substances against an electrochemical gradient.',['پمپ سدیم و پتاسیم با مصرف انرژی، سه سدیم خارج و دو پتاسیم وارد می‌کند.','در انتقال فعال ثانویه، انرژی یک گرادیان برای جابه‌جایی مادهٔ دیگر استفاده می‌شود.'],['The sodium-potassium pump uses ATP to move three sodium ions out and two potassium ions in.','Secondary active transport couples movement to an existing gradient.']),
 entry('neuron',['نورون','یاخته عصبی','neuron'],'نورون یاخته‌ای تخصص‌یافته برای دریافت و انتقال پیام عصبی است.','A neuron is a specialized cell that receives and transmits signals.',['نورون حسی پیام لمس را به دستگاه عصبی می‌رساند.','نورون حرکتی پیام انقباض را به ماهیچه می‌رساند.'],['A sensory neuron carries information about touch.','A motor neuron signals a muscle.']),
 entry('neuron',['سیناپس','synapse'],'سیناپس محل ارتباط نورون با یاختهٔ دیگر و انتقال پیام عصبی است.','A synapse is a junction through which a neuron communicates with another cell.',['در سیناپس شیمیایی، ناقل عصبی آزاد می‌شود و به گیرندهٔ یاختهٔ بعدی متصل می‌شود.','در سیناپس الکتریکی، جریان یون‌ها مستقیماً از اتصال شکاف‌دار عبور می‌کند.'],['At a chemical synapse, released neurotransmitters bind to receptors on the next cell.','At an electrical synapse, ions pass through gap junctions.']),
 entry('enzyme',['آنزیم','enzyme'],'آنزیم با کاهش انرژی فعال‌سازی، سرعت واکنش را افزایش می‌دهد.','An enzyme speeds a reaction by lowering its activation energy.',['آمیلاز تجزیهٔ نشاسته را آسان‌تر می‌کند.','کاتالاز به تجزیهٔ هیدروژن پراکسید سرعت می‌دهد.'],['Amylase catalyzes starch breakdown.','Catalase speeds hydrogen peroxide breakdown.']),
 entry('photosynthesis',['فتوسنتز','نورساخت','photosynthesis'],'فتوسنتز انرژی نور را در مواد آلی ذخیره می‌کند.','Photosynthesis stores light energy in organic molecules.',['گیاه با کمک نور، از آب و دی‌اکسید کربن مواد آلی می‌سازد.','در فتوسنتز اکسیژن‌زا، اکسیژن آزادشده از آب منشأ می‌گیرد.'],['Plants use light energy to produce organic molecules from water and carbon dioxide.','In oxygenic photosynthesis, released oxygen originates from water.']),
 entry('respiration',['تنفس سلولی','تنفس یاخته ای','cellular respiration'],'در تنفس سلولی، انرژی مواد غذایی برای ساخت مولکول‌های حامل انرژی استفاده می‌شود.','Cellular respiration transfers energy from nutrients to molecules such as ATP.',['گلیکولیز در سیتوزول رخ می‌دهد و گلوکز را تجزیه می‌کند.','در تنفس هوازی، اکسیژن پذیرندهٔ نهایی الکترون است.'],['Glycolysis breaks down glucose in the cytosol.','Oxygen is the final electron acceptor in aerobic respiration.']),
 entry('ohm',['قانون اهم','مدار اهمی','ohm law','ohm s law'],'در شرایط ثابت، جریان در مقاومت اهمی برابر ولتاژ تقسیم بر مقاومت است.','For an ohmic resistor at constant conditions, current equals voltage divided by resistance.',['اگر ولتاژ دوازده ولت و مقاومت چهار اهم باشد، جریان سه آمپر است.','اگر ولتاژ شش ولت و مقاومت دو اهم باشد، جریان سه آمپر است.'],['12 volts across 4 ohms gives 3 amperes.','6 volts across 2 ohms gives 3 amperes.']),
 entry('force-motion',['قانون دوم نیوتن','نیروی خالص','newton s second law','net force'],'طبق قانون دوم نیوتن، شتاب برابر نیروی خالص تقسیم بر جرم است.','Newton’s second law states that acceleration equals net force divided by mass.',['نیروی خالص شش نیوتن بر جسم دو کیلوگرمی، شتاب سه متر بر مجذور ثانیه ایجاد می‌کند.','نیروی خالص دوازده نیوتن بر جرم سه کیلوگرم، شتاب چهار متر بر مجذور ثانیه ایجاد می‌کند.'],['A net force of 6 N on a 2 kg mass produces 3 m/s².','A net force of 12 N on a 3 kg mass produces 4 m/s².']),
 entry('heat-capacity',['گرمای ویژه','specific heat'],'گرمای ویژه، انرژی لازم برای افزایش دمای یک واحد جرم ماده به اندازهٔ یک درجه است.','Specific heat is the energy needed to raise the temperature of a unit mass by one degree.',['آب و فلز با دریافت گرمای برابر و جرم یکسان، ممکن است تغییر دمای متفاوتی داشته باشند.','برای جرم بیشتر از یک ماده، گرمای لازم بیشتر است؛ گرمای ویژه عوض نمی‌شود.'],['Equal masses of water and metal may warm by different amounts for the same energy input.','A larger mass requires more total heat, but its specific heat remains the same.']),
 entry('equilibrium',['تعادل شیمیایی','تعادل پویا','chemical equilibrium','dynamic equilibrium'],'در تعادل پویا، سرعت واکنش رفت و برگشت برابر است و واکنش‌ها ادامه دارند.','At dynamic equilibrium, forward and reverse reaction rates are equal and both reactions continue.',['در ظرف بسته، تبخیر و میعان می‌توانند با سرعت برابر ادامه یابند.','برابر شدن سرعت‌ها به معنای برابر شدن غلظت واکنش‌دهنده‌ها و فرآورده‌ها نیست.'],['Evaporation and condensation may continue at equal rates in a closed container.','Equal rates do not require equal reactant and product concentrations.']),
 entry('redox',['اکسایش','oxidation'],'اکسایش یعنی از دست دادن الکترون یا افزایش عدد اکسایش.','Oxidation is loss of electrons or an increase in oxidation number.',['اتم روی با از دست دادن دو الکترون به یون روی تبدیل می‌شود.','اتم آهن در تشکیل یون آهن مثبت، الکترون از دست می‌دهد.'],['A zinc atom loses two electrons to form a zinc ion.','Iron loses electrons when forming a positive iron ion.']),
 entry('redox',['کاهش عدد اکسایش','کاهش شیمیایی','reduction'],'کاهش یعنی گرفتن الکترون یا کاهش عدد اکسایش.','Reduction is gain of electrons or a decrease in oxidation number.',['یون مس با گرفتن دو الکترون به اتم مس تبدیل می‌شود.','یون آهن سه مثبت با گرفتن الکترون می‌تواند به آهن دو مثبت تبدیل شود.'],['A copper(II) ion gains two electrons to form copper metal.','An iron(III) ion can gain an electron to become iron(II).']),
 entry('logarithm',['لگاریتم','logarithm'],'لگاریتم در پایهٔ معین، توانی است که پایه را به عدد مورد نظر می‌رساند.','A logarithm is the exponent to which the base must be raised to obtain a number.',['چون دو به توان پنج برابر سی و دو است، لگاریتم سی و دو در پایهٔ دو برابر پنج است.','چون ده به توان دو برابر صد است، لگاریتم صد در پایهٔ ده برابر دو است.'],['Since 2 to the fifth power is 32, log base 2 of 32 is 5.','Since 10 squared is 100, log base 10 of 100 is 2.']),
 entry('linear-function',['شیب خط','شیب تابع خطی','slope'],'شیب خط برابر تغییر مقدار عمودی تقسیم بر تغییر مقدار افقی است.','The slope of a line is its vertical change divided by its horizontal change.',['اگر تغییر عمودی شش و تغییر افقی سه باشد، شیب دو است.','خط افقی شیب صفر دارد؛ شیب خط عمودی تعریف نشده است.'],['A rise of 6 and run of 3 gives slope 2.','A horizontal line has zero slope; a vertical line has undefined slope.'])
];
const match=(text,word)=>(' '+text+' ').includes(' '+norm(word)+' ');
function matches(q){
 if(wetClothesQuestion(q))return [concepts.find(c=>c.aliases[0]==='تبخیر')];
 // A shorter alias inside a longer named concept is not a second subject:
 // «کاهش عدد اکسایش» must not trigger the standalone «اکسایش» definition.
 // Preserve independently occurring concepts and reject ambiguous multi-topic queries.
 const hay=' '+q+' ',hits=[];
 for(const c of concepts)for(const alias of c.aliases){const word=norm(alias),needle=' '+word+' ';for(let at=hay.indexOf(needle);at>=0;at=hay.indexOf(needle,at+1))hits.push({c,start:at,end:at+needle.length});}
 return [...new Set(hits.filter(h=>!hits.some(other=>other.c!==h.c&&other.start<=h.start&&other.end>=h.end&&(other.start<h.start||other.end>h.end))).map(h=>h.c))];
}
const ex=/(?:^| )(?:مثال|نمونه|example)(?: |$)/u;
const def=/(?:^| )(?:چیست|چیه|یعنی|تعریف|توضیح|what is|define|explain)(?: |$)/iu;
const complicated=/(?:^| )(?:چرا|چگونه|چطور|آیا|ایا|آیا|اگر|تفاوت|فرق|مقایسه|چه زمانی|چه موقع|چقدر|چند|محاسبه|اثبات|فرمول|رابطه|مقدار|سرعت|قیمت|امروز|جدیدترین|خبر|پیش بینی|why|how|when|compare|difference|calculate|prove|what if|how much|current|latest|price)(?: |$)/iu;
const unsafe=/(?:^| )(?:دوز|درمان|بیماری|دارو|تشخیص بالینی|سرمایه گذاری|خرید|فروش|اخبار|هواشناسی|موقعیت|سیاسی|medical|disease|drug|diagnose|stock|weather|news)(?: |$)/iu;
function result(text,concept){const card=cards.find(x=>x.id===concept.id);if(!card||!text)return null;return {text,reference:{id:card.id,source:card.source},concept:concept.aliases[0]};}
function routeExample(c,history,lang){
 const examples=c.examples[lang],previous=history.filter(m=>m.role==='assistant').map(m=>norm(m.content));
 // The two reviewed evaporation examples use distinct objects, so reject
 // paraphrases involving an already-used object (bowl/dish/container or clothes).
 const tags=c.aliases[0]==='تبخیر'?(lang==='fa'?[/لباس|پارچه/u,/بشقاب|کاسه|ظرف|لیوان/u]:[/cloth|clothes|laundry/u,/dish|bowl|container|glass/u]):null;
 return examples.find((v,i)=>!previous.some(p=>p.includes(norm(v))||(tags?.[i]?.test(p))))||null;
}
const fNum=n=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:4,useGrouping:false}).format(n);
function calculate(question,q,lang,voice=false){
 if(lang!=='fa'||/منفی|کمتر از|بیشتر از|تقریبی|حدود|حداقل|حداکثر|موازی|سری|شاخه|معادل|ترکیبی|اصطکاک|سطح شیب|جهت|وزن/u.test(q)||/[-−]/u.test(question))return null;
 const find=a=>concepts.find(c=>c.aliases[0]===a);
 const finish=(n,unit,c,numerator,denominator)=>{if(!Number.isFinite(n)||n<0||n>1e8)return null;const rounded=Math.round(n*1e4)/1e4;const label=unit==='آمپر'?'جریان':'شتاب';const amount=(Math.abs(n-rounded)>1e-10?'حدود ':'')+fNum(rounded)+' '+unit;return result(voice?('با تقسیم '+fNum(numerator)+' بر '+fNum(denominator)+'، '+label+' '+amount+' است.'):('پاسخ '+amount+' است؛ '+fNum(numerator)+' تقسیم بر '+fNum(denominator)+'.'),c);};
 if(/جریان/u.test(q)&&/چند|محاسبه|چقدر|چیه/u.test(q)&&/ولت/u.test(q)&&/اهم/u.test(q)){
  const parsed=quantities(question,{volts:'ولت',ohms:'اهم'});if(parsed&&parsed.ohms>0)return finish(parsed.volts/parsed.ohms,'آمپر',find('قانون اهم'),parsed.volts,parsed.ohms);
 }
 if(/نیروی خالص|قانون دوم نیوتن/u.test(q)&&/شتاب/u.test(q)&&/چند|محاسبه|چقدر|چیه/u.test(q)&&/نیوت(?:و)?ن/u.test(q)&&/کیلوگرم/u.test(q)){
  const parsed=quantities(question,{force:'نیوت(?:و)?ن',mass:'کیلوگرم'});if(parsed&&parsed.mass>0)return finish(parsed.force/parsed.mass,'متر بر مجذور ثانیه',find('قانون دوم نیوتن'),parsed.force,parsed.mass);
 }
 // Only a narrow explicit conceptual follow-up; don't assume an unknown
 // previous numerical force or direction from the conversation.
 if(/شتاب/u.test(q)&&/نیرو(?:ی خالص)? (?:ثابت (?:بماند|باشد)|بدون تغییر بماند)/u.test(q)&&/جرم (?:دو برابر|نصف) (?:شود|بشود)/u.test(q)&&!/نیرو(?:ی خالص)? (?:دو برابر|نصف)|اصطکاک| جهت |نیست|نمی|نشود|نشده|عدم|دو برابر یا نصف|نصف یا دو برابر/u.test(q)){
  const c=find('قانون دوم نیوتن');return result(/جرم دو برابر/u.test(q)?'با ثابت ماندن نیروی خالص، اگر جرم دو برابر شود، شتاب نصف می‌شود.':'با ثابت ماندن نیروی خالص، اگر جرم نصف شود، شتاب دو برابر می‌شود.',c);
 }
 const log=q.match(/(?:^| )لگاریتم ([0-9]+) (?:در )?پایه ([0-9]+)(?: |$)/u);
 if(log&&[...q.matchAll(/\d+/g)].length===2){const x=Number(log[1]),b=Number(log[2]);if(b>=2&&b<=100&&x>=1&&x<=1e9){const e=Math.round(Math.log(x)/Math.log(b));if(b**e===x)return result('پاسخ '+fNum(e)+' است؛ '+fNum(b)+' به توان '+fNum(e)+' برابر '+fNum(x)+' است.',find('لگاریتم'));}}
 return null;
}
function localAnswer(question,history=[],voice=false){
 const q=norm(question),ctx=contextFor(question,history,voice),lang=ctx.lang==='English'?'en':'fa';
 if(!q||q.length>360||unsafe.test(q))return null;
 const numeric=calculate(question,q,lang,voice);if(numeric)return numeric;
 const explicit=matches(q),prior=ctx.prior?matches(norm(ctx.prior)):[];
 // Resolve only exact single concepts; don't answer one of several different topics.
 if(explicit.length>1){
  const pair=explicit.map(c=>c.aliases[0]).sort().join('|');
  if(/فرق|تفاوت|difference|compare/u.test(q)&&pair===['تبخیر','میعان'].sort().join('|'))return result(lang==='fa'?'تبخیر مایع را به بخار و میعان بخار را به مایع تبدیل می‌کند.':'Evaporation changes liquid into vapor; condensation changes vapor into liquid.',explicit[0]);
  return null;
 }
 const c=explicit[0]||((ctx.kind!=='new'&&prior.length===1)?prior[0]:null);
 if(!c)return null;
 // Preserve the live demo conversation when the remote model is unavailable.
 // The reviewed phase-change card supports this exact cause and comparison.
 if(lang==='fa'&&c.aliases[0]==='تبخیر'){
  if(wetClothesQuestion(question))return result(c.examples.fa[0],c);
  const thermal=temperatureFollowup(question);
  if(thermal)return result(thermal.warmer?'با گرم‌تر شدن هوا، اگر شرایط دیگر ثابت باشد، تبخیر آب معمولاً سریع‌تر می‌شود.':'با سردتر شدن هوا، اگر شرایط دیگر ثابت باشد، تبخیر آب معمولاً کندتر می‌شود.',c);
 }
 // Only narrow, exact scientific follow-up claims. Arbitrary why/how questions go online.
 if(c.aliases[0]==='اسمز'&&/(?:^| )(?:آیا|ایا|مصرف|نیاز|ATP|atp|انرژی|فعال|does|require|energy)(?: |$)/iu.test(q)&&/(?:^| )(?:انرژی|فعال|atp|energy)(?: |$)/iu.test(q)&&!/[0-9]/.test(q))
  return result(lang==='fa'?'اسمز غیرفعال است و مستقیماً انرژی یا ATP مصرف نمی‌کند.':'Osmosis is passive and does not directly consume ATP.',c);
 if(c.aliases[0]==='اسمز'&&/تعادل/u.test(q)&&/غلظت|پتانسیل/u.test(q))return result(lang==='fa'?'در تعادل اسمزی پتانسیل آب برابر می‌شود، نه لزوماً غلظت حل‌شونده.':'At osmotic equilibrium, water potential is equal, not necessarily solute concentration.',c);
 if(c.aliases[0]==='گرمای ویژه'&&/جرم|mass/iu.test(q))return result(lang==='fa'?'گرمای ویژه به جرم نمونه وابسته نیست؛ ظرفیت گرمایی کل به جرم وابسته است.':'Specific heat does not depend on sample mass; total heat capacity does.',c);
 if(c.aliases[0]==='تعادل شیمیایی'&&/غلظت|سرعت|rate|concentration/iu.test(q)&&!/محاسبه|عدد|\d/u.test(q))return result(lang==='fa'?'در تعادل شیمیایی، سرعت رفت و برگشت برابر است؛ غلظت‌ها لزوماً برابر نیستند.':'At chemical equilibrium forward and reverse rates are equal; concentrations need not be equal.',c);
 if(c.aliases[0]==='قانون دوم نیوتن'&&/نیروی خالص صفر|net force is zero/iu.test(q))return result(lang==='fa'?'نیروی خالص صفر یعنی شتاب صفر، نه الزاماً سرعت صفر.':'Zero net force means zero acceleration, not necessarily zero velocity.',c);
 // Do not hand a generic fact to a request for a calculation, current facts, or an unsupported causal answer.
 if(/[0-9]/.test(q)||complicated.test(q))return null;
 if(ex.test(q)){if(!explicit.length&&ctx.kind==='new')return null;return result(routeExample(c,history,lang),c);}
 const exactTerm=c.aliases.some(a=>q===norm(a));
 const simpleFollow=ctx.kind==='bare'&&/توضیح|ساده|بیشتر|ادامه|continue|نفهمیدم|متوجه نشدم|یعنی چه|یعنی چی|به انگلیسی|به فارسی|explain|what do you mean|say it in/u.test(q);
 if(simpleFollow&&!/به انگلیسی|به فارسی|say it in/u.test(q)){return result(routeExample(c,history,lang),c);}
 if(exactTerm||def.test(q)||simpleFollow){const answer=voice&&lang==='fa'&&c.aliases[0]==='سیناپس'?'سیناپس محل ارتباط یک نورون با سلول دیگر است. پیام عصبی در این محل منتقل می‌شود.':c[lang];return result(answer,c);}
 return null;
}
module.exports={localAnswer,concepts};

