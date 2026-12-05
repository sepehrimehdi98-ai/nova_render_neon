type PythonWorker=Pick<Worker,'postMessage'|'terminate'|'onmessage'|'onerror'>;
type Job={id:number;code:string;stdin:string;phase:(message?:string)=>void;resolve:(output:string)=>void;reject:(error:Error)=>void};
// One WebAssembly runtime per page. Each worker execution creates its own globals.
export function createPythonRuntime(factory:()=>PythonWorker,limits={loading:120000,execution:45000}){
 let worker:PythonWorker|null=null,active:Job|null=null,nextId=0,timer:ReturnType<typeof setTimeout>|null=null;
 const queue:Job[]=[];
 function clearTimer(){if(timer)clearTimeout(timer);timer=null}
 function discard(){worker?.terminate();worker=null;clearTimer()}
 function complete(output?:string,error?:Error){const job=active;active=null;clearTimer();if(job){if(error)job.reject(error);else job.resolve(output||'(بدون خروجی)')}pump()}
 function fail(message:string){discard();complete(undefined,new Error(message))}
 function getWorker(){
  if(worker)return worker;
  const instance=factory();worker=instance;
  instance.onmessage=e=>{
   if(instance!==worker)return;
   if(e.data.phase==='loading'){active?.phase(String(e.data.message));return}
   if(e.data.phase==='load-error'){fail(String(e.data.message));return}
   if(!active||e.data.id!==active.id)return;
   if(e.data.phase==='ready'){clearTimer();active.phase();timer=setTimeout(()=>fail('زمان اجرای کد تمام شد.'),limits.execution);return}
   if(e.data.phase==='result')complete(e.data.output);
  };
  instance.onerror=()=>{if(instance===worker)fail('اجرای پایتون ممکن نشد. دوباره تلاش کنید.')};
  return instance;
 }
 function pump(){if(active||!queue.length)return;active=queue.shift()!;try{timer=setTimeout(()=>fail('بارگذاری پایتون طول کشید؛ اتصال را بررسی و دوباره تلاش کنید.'),limits.loading);getWorker().postMessage({id:active.id,code:active.code,stdin:active.stdin})}catch{fail('بارگذاری پایتون ممکن نشد. دوباره تلاش کنید.')}}
 function warm(){if(worker)return;try{getWorker().postMessage({type:'warm'})}catch{discard()}}
 function run(code:string,stdin:string,phase:(message?:string)=>void=()=>{}){
  const id=++nextId;
  const result=new Promise<string>((resolve,reject)=>{queue.push({id,code,stdin,phase,resolve,reject});pump()});
  return {result,cancel:()=>{const error=Object.assign(new Error('اجرا متوقف شد.'),{name:'AbortError'});if(active?.id===id){discard();complete(undefined,error)}else{const index=queue.findIndex(j=>j.id===id);if(index>=0)queue.splice(index,1)[0].reject(error)}}};
 }
 return {warm,run,dispose:()=>{discard();const pending=active?[active,...queue]:[...queue];active=null;queue.length=0;for(const job of pending)job.reject(Object.assign(new Error('اجرا متوقف شد.'),{name:'AbortError'}))}};
}
export const pythonRuntime=createPythonRuntime(()=>new Worker('/python-worker.js?v=parallel-5'));

export const fastPythonRuntime=createPythonRuntime(()=>new Worker('/python-fast-worker.js?v=1'));
