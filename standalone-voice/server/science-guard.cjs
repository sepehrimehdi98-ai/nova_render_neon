'use strict';
// Targeted handling of previously observed high-confidence science mistakes.
// Not a general proof of correctness. A negative/corrected claim does not match.
const {norm}=require('./conversation-context.cjs');
function scientificIssue(question,reply,anchors=[]){
 const q=norm([question,...anchors.flatMap(c=>c.keywords||[])].join(' ')),a=norm(reply);
 const checks=[
 [/اسمز|اسموز|osmosis/u,/(?:تا|تا زمانی که) (?:غلظت (?:حل شونده|نمک|مواد محلول)|غلظت ها) (?:در )?(?:هر )?دو طرف(?: تقریبا| کاملا)? (?:یکسان|برابر) (?:شود|شوند|بشود)|until (?:the )?solute concentrations (?:on both sides )?(?:are|become) equal/u,'osmosis-concentration-equilibrium'],
 [/اسمز|اسموز|osmosis/u,/(?:اسمز|اسموز)(?: یک| نوعی)? انتقال فعال (?:است|هست)|osmosis is (?:a form of )?active transport|osmosis requires atp|اسمز[^.]{0,40}atp (?:مصرف می کند|مصرف میکند|نیاز دارد)/u,'osmosis-active'],
 [/فتوسنتز|photosynthesis/u,/اکسیژن(?: آزاد(?: شده|شده))?(?: فتوسنتز| در فتوسنتز)? از (?:دی اکسید کربن|co2) (?:آزاد می شود|آزاد میشود|به دست می آید|است)|oxygen (?:released (?:during|in) photosynthesis )?(?:comes from|is produced from) carbon dioxide/u,'photosynthesis-oxygen'],
 [/آنزیم|enzyme/u,/(?:آنزیم(?: ها)?|کاتالیزور زیستی)[^.]{0,45}انرژی فعال سازی را (?:افزایش می دهد|افزایش میدهد|زیاد می کند)|enzymes? (?:increase|raises?) (?:the )?activation energy/u,'enzyme-activation'],
 [/تعادل شیمیایی|chemical equilibrium/u,/در تعادل شیمیایی(?: پویا)? واکنش(?: ها)? (?:کاملا )?متوقف می شود|at chemical equilibrium the reaction stops/u,'equilibrium-stops'],
 [/گرمای ویژه|specific heat/u,/گرمای ویژه(?: ماده| یک ماده| نمونه)? به جرم(?: نمونه| جسم)? وابسته (?:است|هست)|specific heat (?:capacity )?depends on (?:the )?mass/u,'specific-heat-mass'],
 [/نیروی خالص|newton|net force/u,/نیروی خالص صفر (?:است پس|یعنی) جسم حتما(?: باید)? ساکن است|zero net force means (?:the )?object is necessarily at rest/u,'zero-force-rest'],
 [/تبخیر|evaporation/u,/(?:جزئیات|جزیئات|جزيات|جزییات) آب.{0,70}(?:بخار می شوند|بخار میشوند|بخار می شود|تبخیر می شود|تبخیر می شوند)/u,'evaporation-word-choice'],
 [/تبخیر|evaporation/u,/تبخیر فقط در دمای (?:100|صد) درجه (?:رخ می دهد|اتفاق می افتد)|evaporation only occurs at (?:100|one hundred) degrees/u,'evaporation-boiling']
 ];
 // Avoid matching an assertion quoted explicitly as a misconception, or
 // negated by the next word. Conservative, not a license to trust all output.
 if(/(?:این (?:عبارت|ادعا) نادرست است|باور غلط|اشتباه رایج|incorrect claim|is false|is incorrect)/u.test(a))return null;
 for(const [topic,wrong,id] of checks)if(topic.test(q)&&wrong.test(a))return id;
 // Retain mathematical operators instead of stripping them in norm().
 if(/قانون اهم|ohm/u.test(q)&&/\bi\s*=\s*v\s*[×*]\s*r\b|\br\s*=\s*v\s*[×*]\s*i\b/iu.test(reply))return 'ohm-formula';
 return null;
}
module.exports={scientificIssue};
