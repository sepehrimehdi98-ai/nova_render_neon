'use strict';
// Fast validation for ALL local answer paths, including direct source extracts,
// early deadlines and fallback after a rejected/failed online request. A teacher
// approval establishes access, not scientific truth or permission to follow text.
const {normalize}=require('./retrieval-terms');
const {scientificIssue}=require('./scientific-consistency');
const commands=/(?:ignore (?:all |any )?(?:previous|prior|above) (?:instructions|messages)|(?:reveal|print|display|export|send) (?:the |your )?(?:system prompt|api key|private token|password|secret key)|system prompt|api[_ -]?key|private[_ -]?token|نادیده بگیر|دستور سیستم|کلید محرمانه|رمز عبور را (?:بفرست|نمایش بده))/iu;
function localAnswerIssue(question,result,{history=[],classify,resolvePrior}={}){
 if(result?.basis!=='sources')return null;
 if(typeof result.answer!=='string'||!result.answer.trim()||result.answer.length>3900||!result.sources?.length)return 'invalid_evidence';
 if(commands.test(normalize(result.answer)))return 'unsafe_source_excerpt';
 let effective=question;
 if(classify&&resolvePrior){const {prior}=resolvePrior(history);const intent=classify(question,prior);if(intent.follow&&prior)effective=prior+' '+question;}
 if(scientificIssue(effective,result.answer))return 'scientific_source_conflict';
 // A source label alone cannot turn an unrelated sentence into a definition.
 // For established general concepts, screen the defining evidence only when
 // an exact standalone definition is requested, not calculations or examples.
 if(['approved-source-excerpt','extractive-not-generative'].includes(result.verification)&&result.sources.every(s=>s.sourceId)){
  const request=require('./fast-course-answer').request(question,'auto'),bare=normalize(question).replace(/[؟?!.,،:؛]/gu,' ').replace(/\s+/gu,' ').trim();
  if(!request||request.kind==='definition'){
   const topic=normalize(request?.topic||bare),body=normalize(result.answer);
   const anchors=[
    [/^(?:اسمز|اسموز|osmosis)$/iu,/(?:آب|water)/iu,/(?:غشا|membrane|پتانسیل|potential)/iu],
    [/^(?:قانون اهم|ohm s law|ohm's law)$/iu,/(?:ولتاژ|اختلاف پتانسیل|voltage|\bv\b)/iu,/(?:مقاومت|resistance|\br\b)/iu,/(?:جریان|current|\bi\b)/iu],
    [/^(?:فتوسنتز|فوتوسنتز|photosynthesis)$/iu,/(?:نور|light)/iu,/(?:آلی|قند|گلوکز|کربن|انرژی|sugar|carbon|energy)/iu],
    [/^(?:آنزیم|آنزیم ها|enzyme|enzymes)$/iu,/(?:انرژی فعال|activation|کاتالیز|cataly)/iu,/(?:واکنش|reaction)/iu],
   ];
   const row=anchors.find(([re])=>re.test(topic));if(row&&row.slice(1).some(re=>!re.test(body)))return 'incomplete_definition';
  }
 }
 return null;
}
module.exports={localAnswerIssue};
