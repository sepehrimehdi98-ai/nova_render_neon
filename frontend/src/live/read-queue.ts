// Keep the existing read concurrency bound while removing cancelled waiters.
// A cancelled view must not consume a later read slot or publish a stale result.
export function abortError(){return new DOMException('Request cancelled','AbortError')}
function check(signal?:AbortSignal|null){if(signal?.aborted)throw abortError()}
type Waiter={resume:()=>void};
export function createReadQueue(limit=3){
 if(!Number.isInteger(limit)||limit<1)throw new Error('Invalid read concurrency');
 let active=0;const waiting:Waiter[]=[];
 function acquire(signal?:AbortSignal|null):Promise<void>{
  if(signal?.aborted)return Promise.reject(abortError());
  if(active<limit){active++;return Promise.resolve()}
  return new Promise((resolve,reject)=>{
   const cancel=()=>{
    const i=waiting.indexOf(waiter);if(i<0)return;
    waiting.splice(i,1);signal?.removeEventListener('abort',cancel);reject(abortError());
   };
   const waiter:Waiter={resume:()=>{signal?.removeEventListener('abort',cancel);resolve()}};
   waiting.push(waiter);
   signal?.addEventListener('abort',cancel,{once:true});
   if(signal?.aborted)cancel();
  });
 }
 function release(){const next=waiting.shift();if(next)next.resume();else active--}
 return async function run<T>(task:()=>Promise<T>,signal?:AbortSignal|null){
  await acquire(signal);
  try{check(signal);return await task()}finally{release()}
 };
}
// One scope per mounted course/thread/job effect. The after-read check covers
// even a transport that ignores abort, so cancelled results cannot be rendered.
export function createReadScope(){
 const controller=new AbortController(),signal=controller.signal;
 return {signal,close:()=>controller.abort(),read:async<T>(task:(signal:AbortSignal)=>Promise<T>)=>{
  check(signal);const value=await task(signal);check(signal);return value;
 }};
}
