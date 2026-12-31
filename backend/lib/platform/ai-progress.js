'use strict';
// High-level observable execution state only. Never include a model's private
// reasoning, question text, retrieved material, prompt or hidden answer draft.
const phases=new Set(['context','retrieving','reading_links','searching','generating','validating','retrying','fallback','saving']);
function progressTracker(store,id,lease,{clock=Date.now}={}){
 const started=clock(),history=[{phase:'context',elapsedMs:0}];let last='context',pending=null,inflight=false,closed=false;
 function flush(){if(closed||inflight||!pending)return;const next=pending;pending=null;inflight=true;
  // Do not block generation on UI telemetry. The lease guard prevents stale writes
  // after completion, cancellation or another worker acquiring the job.
  void store.tx(q=>q.run("UPDATE nova_ai_jobs SET result_json=? WHERE id=? AND lease_id=? AND status='running'",[JSON.stringify({phase:next,phaseAt:new Date(clock()).toISOString()}),id,lease])).catch(()=>{}).finally(()=>{inflight=false;flush()});
 }
 function mark(phase){if(closed||!phases.has(phase)||last===phase)return;last=phase;history.push({phase,elapsedMs:Math.max(0,clock()-started)});pending=phase;flush();}
 function finish(){closed=true;pending=null;return history.slice(0,40);}
 return {mark,finish};
}
function observeClient(client,progress){
 const view=Object.create(client);
 view.json=async function(instruction,...args){const checking=/^(?:Independently|Check source)/.test(instruction);progress.mark(checking?'validating':'generating');const result=await client.json(instruction,...args);progress.mark('validating');return result;};
 if(typeof client.repairJson==='function')view.repairJson=async function(...args){progress.mark('retrying');const result=await client.repairJson(...args);progress.mark('validating');return result;};
 if(typeof client.search==='function')view.search=async function(...args){progress.mark('searching');try{return await client.search(...args)}finally{progress.mark('retrieving')}};
 return view;
}
module.exports={phases,progressTracker,observeClient};
