/** Fail fast on browser runtime faults; never turn a crash into a generic wait timeout. */
export function watchPage(page,context,diagnostics=[]){
 let failure,reject;
 const fault=new Promise((_,r)=>reject=r);
 // A page may fail between awaited operations. Keep rejection handled until
 // the next guarded operation, while retaining the original failure.
 void fault.catch(()=>{});
 const onError=e=>{
  const message=String(e).slice(0,500);diagnostics.push({context,type:'pageerror',message});
  if(!failure){failure=Error(context+': '+message);reject(failure);}
 };
 page.on('pageerror',onError);
 return {
  async run(work){if(failure)throw failure;return Promise.race([Promise.resolve().then(work),fault]);},
  assertClean(){if(failure)throw failure;},
  close(){page.off('pageerror',onError);}
 };
}
