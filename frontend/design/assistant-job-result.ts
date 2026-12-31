import type {Row} from '../src/live/api';
type ChatRow={role:'user'|'bot';jobId?:string;text:string;result?:Row};
export function verifiedJobAnswer(job:Row|undefined,jobId:string,threadId:string){
 if(!job||job.id!==jobId||job.status!=='completed')return null;
 try{
  const input=typeof job.input_json==='string'?JSON.parse(job.input_json):job.input_json;
  const result=typeof job.result_json==='string'?JSON.parse(job.result_json):job.result_json;
  // Only the already authorized, completed job for this exact private thread.
  // Never render unvalidated tokens, failed jobs or a stale response.
  if(input?.threadId!==threadId||typeof input.question!=='string'||typeof result?.answer!=='string'||!result.answer.trim()||result.error||result.verification==='withheld')return null;
  return {question:input.question,result};
 }catch{return null;}
}
export function mergePolledAnswer<T extends ChatRow>(messages:T[],jobId:string,question:string,result:Row,format:(result:Row,question:string)=>string):T[]{
 const next=messages.filter(m=>!(m.jobId===jobId&&m.role==='bot'));
 const userIndex=next.findIndex(m=>m.jobId===jobId&&m.role==='user');
 const bot={role:'bot',jobId,text:format(result,question),result} as T;
 if(userIndex<0)return [...next,{role:'user',jobId,text:question} as T,bot];
 return [...next.slice(0,userIndex+1),bot,...next.slice(userIndex+1)];
}
