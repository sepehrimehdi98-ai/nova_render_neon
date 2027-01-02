/** Hold only *new* audio while the recognizer has a sustained speech candidate.
 * No guess from partial words, no auto interruption of existing playback.
 * Every waiter follows its existing turn's abort signal and outer deadline. */
export class VoiceInputGate {
 private active=false;
 private wakeups=new Set<()=>void>();
 update(active:boolean){if(this.active===active)return;this.active=active;if(!active)for(const wake of [...this.wakeups])wake();}
 async wait(signal:AbortSignal){
  const check=()=>{if(signal.aborted)throw new DOMException('Cancelled','AbortError');};
  check();
  while(this.active){
   await new Promise<void>((resolve,reject)=>{
    const cleanup=()=>{this.wakeups.delete(wake);signal.removeEventListener('abort',cancel);};
    const wake=()=>{cleanup();resolve();};
    const cancel=()=>{cleanup();reject(new DOMException('Cancelled','AbortError'));};
    this.wakeups.add(wake);signal.addEventListener('abort',cancel,{once:true});
    if(signal.aborted)cancel();else if(!this.active)wake();
   });
   check();
  }
 }
}
