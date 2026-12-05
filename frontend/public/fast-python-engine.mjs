// A real lightweight Python implementation for introductory examples.
// This is explicitly labelled MicroPython; CPython remains a separate option.
export async function createFastExecutor(loadMicroPython,options={}){
 let text='',inputs=[];const decoder=new TextDecoder();
 const write=bytes=>{const part=typeof bytes==='string'?bytes:decoder.decode(bytes,{stream:true});if(text.length+part.length>24000)throw Error('Output limit exceeded');text+=part};
 const mp=await loadMicroPython({...options,linebuffer:false,stdout:write,stderr:write});
 mp.registerJsModule('nova_input',{next:()=>inputs.length?inputs.shift():null});
 const bootstrap="import nova_input\ndef __nova_input(prompt=''):\n if prompt: print(prompt,end='')\n value=nova_input.next()\n if value is None: raise EOFError('No more input')\n return str(value)\n__nova_scope={'__name__':'__main__','input':__nova_input}\nexec(__nova_code,__nova_scope)";
 return {run(code,stdin=''){text='';inputs=String(stdin).split('\n');mp.globals.set('__nova_code',String(code));try{mp.runPython(bootstrap)}catch(error){text+='\n'+String(error)}finally{for(const key of ['__nova_scope','__nova_code'])try{mp.globals.delete(key)}catch{}}return text.trimEnd()}};
}
