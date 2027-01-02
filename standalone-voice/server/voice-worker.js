'use strict';
const {createHash}=require('node:crypto');
const MAX=2880044;
const err=(status,message,voiceCode='voice_unavailable')=>Object.assign(new Error(message),{status,voiceCode});
const KNOWN={
 pronunciation_unverified:'تلفظ این بخش تأیید نشد؛ متن پاسخ حفظ شده است.',
 voice_timeout:'آماده‌سازی صدا بیش از حد طول کشید؛ متن پاسخ حفظ شده است.',
 stage_expired:'زمان آزمایش صوت به پایان رسیده است.',
 voice_unconfigured:'سرویس صوتی هنوز متصل نیست.',
 voice_busy:'سرویس صوتی مشغول است؛ متن پاسخ حفظ شده است.',
 voice_budget_exhausted:'سقف مجاز تولید صدا تکمیل شد؛ متن پاسخ در دسترس است.',
 voice_budget_unavailable:'کنترل مصرف صدا موقتاً در دسترس نیست؛ متن پاسخ حفظ شده است.',
 invalid_text:'این بخش برای خواندن صوتی مناسب نیست.',
 voice_unavailable:'خواندن صوتی موقتاً در دسترس نیست.',
 invalid_audio:'پاسخ صوتی معتبر نیست.'
};
// Read only a small, known structured error, never pass provider text or credentials through.
async function upstreamError(response){
 if(response.status===401||response.status===403)return err(503,'اتصال امن سرویس صوتی برقرار نیست.','voice_auth');
 let code=response.status===429?'voice_busy':'voice_unavailable';
 if(response.headers.get('content-type')?.split(';')[0]==='application/json'&&response.body){
  try{const chunks=[];let total=0;for await(const chunk of response.body){total+=chunk.byteLength;if(total>2048)break;chunks.push(Buffer.from(chunk));}
   if(total<=2048){const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(typeof v.error==='string'&&Object.hasOwn(KNOWN,v.error))code=v.error;}
  }catch{}
 }
 return err(code==='voice_busy'||code==='voice_budget_exhausted'?429:503,KNOWN[code],code);
}
function config(env=process.env){
 if(env.NOVA_VOICE_ENABLED!=='true')return null;
 const base=env.NOVA_VOICE_ORIGIN||'',key=env.NOVA_VOICE_SHARED_SECRET||'';
 let u;try{u=new URL(base)}catch{throw err(503,'سرویس صوتی آماده نیست.');}
 if(u.protocol!=='https:'||u.origin!==base||u.username||u.password||u.port||!u.hostname.includes('.')||/^(?:localhost|\d+\.\d+\.\d+\.\d+)$/.test(u.hostname)||!/^[A-Za-z0-9_-]{32,128}$/.test(key))throw err(503,'سرویس صوتی آماده نیست.');
 const provider=env.NOVA_VOICE_PROVIDER||'portable';
 if(!['portable','modal-stage'].includes(provider))throw err(503,'سرویس صوتی آماده نیست.');
 let modalHeaders={},timeout=12000,healthTimeout=3000;
 if(provider==='modal-stage'){
  const proxyKey=env.NOVA_MODAL_PROXY_KEY||'',proxySecret=env.NOVA_MODAL_PROXY_SECRET||'';
  if(!u.hostname.endsWith('.modal.run')||!/^[A-Za-z0-9_-]{8,256}$/.test(proxyKey)||!/^[A-Za-z0-9_-]{16,256}$/.test(proxySecret))throw err(503,'سرویس صوتی آماده نیست.');
  modalHeaders={'Modal-Key':proxyKey,'Modal-Secret':proxySecret};timeout=70000;healthTimeout=9000;
 }
 return {url:u.origin+'/synthesize',key,modalHeaders,timeout,healthTimeout,...(provider==='modal-stage'||env.NOVA_VOICE_HEALTH_REQUIRED==='true'?{healthUrl:u.origin+'/healthz'}:{})};
}
// Readiness is an authenticated CPU-only health request, never synthesis or GPU warmup.
async function ready(cfg,{fetcher=fetch,signal,timeout=cfg?.healthTimeout??3000}={}){
 if(!cfg)return {ready:false,code:'voice_unconfigured'};
 if(!cfg.healthUrl)return {ready:true,code:'configured_unprobed'};
 const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,Math.min(cfg.healthTimeout===9000?9000:3000,Math.max(1,timeout)));
 signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 try{
  const r=await fetcher(cfg.healthUrl,{method:'GET',redirect:'error',headers:{authorization:'Bearer '+cfg.key,accept:'application/json',...(cfg.modalHeaders||{})},signal:c.signal});
  if(r.status===401||r.status===403)return {ready:false,code:'voice_auth'};
  if(!r.ok){const failure=await upstreamError(r);return {ready:false,code:failure.voiceCode};}
  if(r.headers.get('content-type')?.split(';')[0]!=='application/json'||!r.body)return {ready:false,code:'voice_unavailable'};
  const chunks=[];let total=0;for await(const chunk of r.body){total+=chunk.byteLength;if(total>1024){c.abort();return {ready:false,code:'voice_unavailable'};}chunks.push(Buffer.from(chunk));}
  const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(d.ready===true&&d.voice==='chatterbox-persian')return {ready:true,code:'ready'};
  return {ready:false,code:typeof d.code==='string'&&Object.hasOwn(KNOWN,d.code)?d.code:'voice_unavailable'};
 }catch{return {ready:false,code:c.signal.aborted?'voice_timeout':'voice_unavailable'};}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function verifyWav(buf){
 if(!Buffer.isBuffer(buf)||buf.length<4844||buf.length>MAX||buf.toString('ascii',0,4)!=='RIFF'||buf.readUInt32LE(4)!==buf.length-8||buf.toString('ascii',8,12)!=='WAVE')throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');
 let off=12,fmt=false,data=false;while(off+8<=buf.length){let name=buf.toString('ascii',off,off+4),size=buf.readUInt32LE(off+4),start=off+8,end=start+size;if(end>buf.length)throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');if(name==='fmt '){if(fmt||size<16||buf.readUInt16LE(start)!==1||buf.readUInt16LE(start+2)!==1||buf.readUInt32LE(start+4)!==24000||buf.readUInt16LE(start+12)!==2||buf.readUInt32LE(start+8)!==48000||buf.readUInt16LE(start+14)!==16)throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');fmt=true;}else if(name==='data'){if(data||size<4800||size%2)throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');if(!buf.subarray(start,end).some(x=>x!==0))throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');data=true;}off=end+(size%2);}
 if(!fmt||!data||off!==buf.length)throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');return buf;
}
async function synthesize(cfg,text,{fetcher=fetch,signal}={}){
 if(!cfg)throw err(503,'خواندن صوتی در دسترس نیست.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),cfg.timeout||12000),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 try{
 const response=await fetcher(cfg.url,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+cfg.key,'content-type':'application/json',accept:'audio/wav',...(cfg.modalHeaders||{})},body:JSON.stringify({text}),signal:controller.signal});
 if(!response.ok)throw await upstreamError(response);if(response.headers.get('content-type')?.split(';')[0]!=='audio/wav'||!response.body)throw err(503,KNOWN.invalid_audio,'invalid_audio');
 const length=response.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX))throw err(503,'پاسخ صوتی معتبر نیست.','invalid_audio');
 const chunks=[];let total=0;for await(const chunk of response.body){total+=chunk.byteLength;if(total>MAX){controller.abort();throw err(503,'پاسخ صوتی بیش از حد بزرگ است.');}chunks.push(Buffer.from(chunk));}return verifyWav(Buffer.concat(chunks,total));
 }catch(e){if(signal?.aborted)throw err(409,'پخش صوتی متوقف شد.','voice_cancelled');if(controller.signal.aborted&&e.voiceCode!=='invalid_audio')throw err(503,KNOWN.voice_timeout,'voice_timeout');if(e.status===429||e.status===503)throw e;throw err(503,KNOWN.voice_unavailable,'voice_unavailable');}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function normalize(data){
 if(!data||Object.keys(data).length!==1||typeof data.text!=='string'||data.text.length>160||!/[آ-ی]/.test(data.text)||/https?:\/\/|sk-or-|hf_[a-z0-9]{10,}|[\u0000-\u001f]/i.test(data.text))throw err(400,'متن صوتی معتبر نیست.');
 const {speechText}=await import('./voice-speech-text.mjs');let text;try{text=speechText(data.text)}catch{throw err(400,'متن صوتی معتبر نیست.');}
 // The speech model needs a clear terminal boundary. A clause ending in
 // comma/colon is otherwise prone to continuing beyond the authorized words.
 // This affects punctuation only and leaves the visible approved answer untouched.
 text=text.replace(/[،,؛;:]+$/u,'.');
 if(text.length>160)throw err(400,'متن را به جمله‌های کوتاه‌تر تقسیم کنید.');return text;
}
module.exports={config,synthesize,normalize,verifyWav,ready};
async function authorizeAndReserve(q,actor,portalRole){
 if(!actor)throw err(401,'ابتدا وارد شوید.');
 if(!['student','teacher'].includes(portalRole)||actor.role!==portalRole)throw err(403,'دسترسی مجاز نیست.');
 // Acquire rows in fixed order; Postgres row locks make quotas atomic across instances.
 const now=Date.now();
 for(const [name,max,window] of [['voice:global',60,86400000],['voice:user:'+actor.id,8,60000]]){
  const key=createHash('sha256').update(name).digest('hex');
  await q.run('INSERT INTO nova_throttles(key_hash,failures,window_at) VALUES(?,0,?) ON CONFLICT DO NOTHING',[key,now]);
  const row=await q.one('SELECT failures,window_at FROM nova_throttles WHERE key_hash=?'+(q.postgres?' FOR UPDATE':''),[key]);
  if(!row)throw err(503,'سرویس صوتی آماده نیست.');
  const fresh=now-Number(row.window_at)>=window;
  if(!fresh&&Number(row.failures)>=max)throw err(429,'سقف استفاده از صوت پر شده است.');
  await q.run('UPDATE nova_throttles SET failures=?,window_at=? WHERE key_hash=?',[fresh?1:Number(row.failures)+1,fresh?now:Number(row.window_at),key]);
 }
}
module.exports.authorizeAndReserve=authorizeAndReserve;
