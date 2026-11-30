'use strict';
function needsCitation(question,evidence=[]){
 if(!evidence.length)return false;
 // Restrict the old broad "from the" rule to an actual source request, clause by clause.
 const clauses=String(question||'').split(/[.!?؟؛;\n]|\bbut\b|\binstead\b|اما|بلکه/iu);
 return clauses.some(clause=>{
  if(/\b(?:it|this|that)\s+is\s+not\b.{0,100}\b(?:from|based on)\b|\b(?:do not|don't|don’t)\s+(?:use|cite|rely on|base .{0,30} on|answer from)\b|\bnot\s+(?:from|based on|according to)|\bwithout\s+(?:using|citing|relying)|(?:فایل|سند|درس).*(?:استفاده نکن|تکیه نکن)|نه\s+(?:از|بر اساس)/i.test(clause))return false;
  return /according (?:only )?to\s+(?:(?:this|the|these|my|selected|uploaded|attached)\s+)*(?:lesson|file|document|source|reference|material|text)|(?:from|based on|using|use|cite|summari[sz]e)\s+(?:(?:only|this|the|these|my|selected|uploaded|attached)\s+)*(?:lesson|file|document|source|reference|material|text)|(?:selected|uploaded|attached|this)\s+(?:file|document)|(?:بر اساس|براساس|مطابق|طبق)\s+[^.!?؟؛;\n]{0,40}(?:درس|سند|فایل|منبع|متن)|این\s+(?:سند|فایل)|(?:فایل|سند)\s+پیوست/i.test(clause);
 });
}
function readableAnswer(answer,evidence,language='English'){
 const replacements=evidence.filter(e=>typeof e.id==='string').sort((a,b)=>b.id.length-a.id.length).map((e,index)=>{
  const page=e.page||(/^page:(\d+)$/.exec(e.id)||[])[1];
  const title=e.title?String(e.title).slice(0,100):language==='Persian'?'منبع '+(index+1):'reference '+(index+1);
  const unit=language==='Persian'?({page:'صفحه',section:'بخش'}[e.unit]||e.unit||'بخش'):({'صفحه':'page','بخش':'section'}[e.unit]||e.unit||'section');
  return [e.id,page?(e.title?title+'، ':'')+unit+' '+page:title];
 });
 // Only exact evidence IDs are rewritten. Leave fenced/inline code and URLs untouched.
 return String(answer||'').split(/(```[\s\S]*?```|`[^`]*`|https?:\/\/\S+)/g).map((part,i)=>i%2?part:replacements.reduce((s,[id,label])=>s.replace(new RegExp('(?<![\\p{L}\\p{N}_:/-])'+id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}_:/-])','gu'),()=>label),part)).join('');
}
module.exports={needsCitation,readableAnswer};
