'use strict';
const {queryTerms,lexicalScore,bestExcerpt}=require('./retrieval-terms');
// Input must already be authorized and chronological. Keep original text, never invented summaries.
function selectHistory(turns,question,{maxTurns=8,maxChars=10000,recentTurns=4}={}){
 const terms=queryTerms(question),rows=turns.slice(-24).map((turn,index)=>{const userText=turn.question||(turn.role==='user'?turn.body:'')||'';return {turn,index,score:lexicalScore((turn.question||turn.body||'')+' '+(turn.answer||''),terms)+(/\bremember\b|\bI(?:'m| am|’m) (?:a |an )?(?:beginner|advanced)|به خاطر بسپار|من مبتدی|من تازه.?کار/i.test(userText)?1:0)};});
 const recent=rows.slice(-recentTurns),older=rows.slice(0,-recentTurns).filter(r=>r.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,Math.max(0,maxTurns-recent.length));
 const chosen=[...older,...recent].sort((a,b)=>a.index-b.index);let left=maxChars;const selected=[];
 // Reserve space for the most recent turns first, then restore chronology.
 for(const {turn,index} of [...chosen].reverse()){
  if(left<100)break;const copy={};
  if(turn.role)copy.role=turn.role;
  for(const key of ['question','body','answer'])if(typeof turn[key]==='string'){
   const limit=Math.min(key==='answer'?1600:1200,left-40);if(limit<1)continue;
   copy[key]=bestExcerpt(turn[key],question,limit);left-=copy[key].length+20;
  }
  selected.push({index,copy});
 }
 return selected.sort((a,b)=>a.index-b.index).map(r=>r.copy);
}
module.exports={selectHistory};
