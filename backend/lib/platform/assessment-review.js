'use strict';
function assessmentReview(questions,answers,{passScore=70,releaseKey=true}={}){
 let correct=0,wrong=0,unanswered=0,earned=0,total=0;
 const items=questions.map((q,index)=>{const selected=Number.isInteger(answers[index])?answers[index]:null,points=Number(q.points||1),ok=selected===q.correct;total+=points;if(selected===null)unanswered++;else if(ok){correct++;earned+=points}else wrong++;
  return {index,prompt:q.prompt,options:q.options,code:q.code||'',imageUrl:q.imageUrl||'',selected,status:selected===null?'unanswered':ok?'correct':'wrong',points,earnedPoints:ok?points:0,...(releaseKey?{correct:q.correct,explanation:q.explanation||''}:{})};
 });
 const percentage=total?Math.round(earned/total*100):0;
 return {total:questions.length,correct,wrong,unanswered,earnedPoints:earned,totalPoints:total,percentage,scoreOutOf20:Math.round(percentage/5*100)/100,passed:percentage>=passScore,keyReleased:releaseKey,items};
}
module.exports={assessmentReview};
