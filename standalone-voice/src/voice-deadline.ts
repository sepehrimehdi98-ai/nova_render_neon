export class VoiceDeadlineError extends Error {constructor(message:string){super(message);this.name='VoiceDeadlineError';}}
export function bounded<T>(work:Promise<T>,signal:AbortSignal,ms:number,message:string,onTimeout?:()=>void):Promise<T>{
 return new Promise((resolve,reject)=>{
  let done=false;let timer:ReturnType<typeof setTimeout>;
  const finish=(error?:unknown,value?:T)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);error?reject(error):resolve(value as T);};
  const cancel=()=>finish(new DOMException('Cancelled','AbortError'));
  timer=setTimeout(()=>{if(done)return;finish(new VoiceDeadlineError(message));try{onTimeout?.();}catch{}},Math.max(1,ms));
  signal.addEventListener('abort',cancel,{once:true});work.then(v=>finish(undefined,v),e=>finish(e||Error(message)));if(signal.aborted)cancel();
 });
}
export function linked(parent:AbortSignal){const controller=new AbortController();const abort=()=>controller.abort();parent.addEventListener('abort',abort,{once:true});if(parent.aborted)abort();return {controller,close:()=>parent.removeEventListener('abort',abort)};}
