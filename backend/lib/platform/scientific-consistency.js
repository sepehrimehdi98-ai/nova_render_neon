'use strict';
// Targeted checks for observed educational misconceptions. These are supplemental
// to the independent review, not a claim that arbitrary science is proven correct.
const {normalize}=require('./retrieval-terms');
function scientificIssue(question,answer){
 const q=normalize(question),a=normalize(String(answer||'')).replace(/\*\*/g,'');
 if(/اسمز|اسموز|osmosis/i.test(q)){
  if(/(?:جزیئات|جزئیات) آب/u.test(a))return 'Use the correct term مولکول‌های آب, not جزئیات آب.';
  if(/رقیق/u.test(a)&&/غلیظ/u.test(a)&&(!/فشار/u.test(a)||!/(?:حل شونده|حل شده|ماده حل|مواد حل|ماده محلول).{0,100}(?:غیرقابل عبور|غیر قابل عبور|عبور نمی|نتواند عبور|نفوذناپذیر|نفوذ ناپذیر)|(?:غیرقابل عبور|غیر قابل عبور|نفوذناپذیر|نفوذ ناپذیر).{0,60}(?:حل شونده|حل شده|ماده محلول)/u.test(a)))return 'For dilute-to-concentrated osmosis, explicitly qualify equal pressure and an impermeant solute; otherwise describe direction as lower water potential.';
 }
 if(/انتقال فعال|active transport/i.test(q)&&/انتقال فعال[^.؛\n]{0,180}(?:مستقیما|مستقیم)\s*atp[^.؛\n]{0,20}(?:مصرف|استفاده|نیاز)/iu.test(a)&&!/(?:اولیه|ثانویه|غیرمستقیم|غیر مستقیم)/u.test(a))return 'Distinguish primary active transport (direct ATP) from secondary active transport (energy from another electrochemical gradient); not all active transport directly consumes ATP.';
 if(/کلسیم|calcium|سیناپس|synapse/i.test(q)&&/سیم[‌ -]?پرونده|به[‌ -]?شکن|sinnaptotagmin|complexe[‌ -]?ها/iu.test(a))return 'Use standard terms: calcium triggers synaptic-vesicle fusion and neurotransmitter release. Avoid malformed protein names and invented cellular structures; use the approved source as written.';
 if(/آسمان.{0,30}آبی|blue sky|sky blue/i.test(q)&&/به دلیل (?:وجود )?(?:رطوبت|مایعات)|because of (?:humidity|moisture)/iu.test(a))return 'The blue sky is primarily due to wavelength-dependent Rayleigh scattering of sunlight by atmospheric molecules, not humidity.';
 if(/اتن هیدروژن کربنات/u.test(a))return 'Avoid malformed scientific terminology; use a clear verified example from the supplied course source.';
 return null;
}
module.exports={scientificIssue};
