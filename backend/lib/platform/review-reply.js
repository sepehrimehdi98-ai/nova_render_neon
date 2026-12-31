'use strict';
function validReview(value){return value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.accepted==='boolean'&&(value.feedback===undefined||typeof value.feedback==='string'&&value.feedback.length<=4000);}
async function reviewReply(client,instruction,input){
 for(let attempt=0;attempt<2;attempt++){
  const generate=attempt&&client.repairJson?client.repairJson.bind(client):client.json.bind(client);
  try{
   const value=await generate(instruction,attempt?{...input,reviewValidationError:'Return accepted as a JSON boolean and feedback as a short English string. Do not answer the question or rewrite the draft.'}:input);
   if(validReview(value)){if(value.accepted===true)client.rememberValidated?.(instruction,input,value);return {...value,feedback:value.feedback||''};}
  }catch(error){if(error.message!=='INVALID_AI_RESPONSE')throw error;}
 }
 throw Error('INVALID_REVIEW');
}
module.exports={reviewReply};
