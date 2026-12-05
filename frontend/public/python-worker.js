let total=0,lines=[],runtime;
const PYTHON_BASE='/python/0.29.3/';
const PYTHON_FILES=['pyodide.js','pyodide.asm.js','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json'];
function output(s){const text=String(s);total+=text.length;if(total>24000)throw Error('Output limit exceeded');lines.push(text)}
function progress(message){postMessage({phase:'loading',message})}
async function cacheRuntime(){
 if(typeof fetch!=='function')return;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),60000);let received=0,lastUpdate=0;
 try{await Promise.all(PYTHON_FILES.map(async file=>{
  const response=await fetch(PYTHON_BASE+file,{cache:'force-cache',credentials:'same-origin',signal:controller.signal});if(!response.ok)throw Error('فایل محیط پایتون دریافت نشد: '+response.status);
  if(response.body?.getReader){const reader=response.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;received+=value.byteLength;const now=Date.now();if(now-lastUpdate>250){lastUpdate=now;progress('در حال دریافت پایتون… '+(received/1048576).toFixed(1)+' مگابایت آماده شد.')}}}
  else received+=(await response.arrayBuffer()).byteLength;
 }));}catch(error){controller.abort();throw error}finally{clearTimeout(timeout)}
}
function load(){if(!runtime)runtime=(async()=>{
 progress('در حال دریافت فایل‌های پایتون…');await cacheRuntime();progress('فایل‌ها آماده‌اند؛ راه‌اندازی پایتون…');importScripts(PYTHON_BASE+'pyodide.js');const py=await loadPyodide({indexURL:PYTHON_BASE});progress('پایتون آماده است.');return py;
})().catch(error=>{runtime=null;postMessage({phase:'load-error',message:error.name==='AbortError'?'دریافت پایتون به‌موقع تمام نشد؛ اتصال اینترنت را بررسی و دوباره اجرا کنید.':'آماده‌سازی پایتون ممکن نشد. '+String(error.message||error)});throw error});return runtime}
onmessage=async e=>{if(e.data.type==='warm'){try{await load();postMessage({phase:'warm'})}catch{}return}const id=e.data.id;let namespace;total=0;lines=[];try{const py=await load();postMessage({id,phase:'ready'});const inputs=String(e.data.stdin||'').split('\n');let i=0;py.setStdin({stdin:()=>inputs[i++]??null});py.setStdout({batched:output});py.setStderr({batched:output});namespace=py.globals.get('dict')();await py.runPythonAsync(e.data.code,{globals:namespace});postMessage({id,phase:'result',output:lines.join('\n')})}catch(error){postMessage({id,phase:'result',output:lines.join('\n')+'\n'+String(error)})}finally{namespace?.destroy()}};
