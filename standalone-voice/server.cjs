'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const voice=require('./server/voice-worker.js'),{retrieve}=require('./server/knowledge.cjs');
const MODEL='nvidia/nemotron-3.5-super-vl:free';
const TOPICS={general:'general learning',biology:'biology',physics:'physics',language:'language learning',programming:'programming'};
const root=path.join(__dirname,'dist'),ct={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.json':'application/json','.png':'image/png'};
const fail=(status,msg)=>Object.assign(new Error(msg),{status});
function digest(s){return crypto.createHash('sha256').update(s).digest();}
function eq(a,b){return typeof a==='string'&&typeof b==='string'&&crypto.timingSafeEqual(digest(a),digest(b));}
function clean(s){return typeof s==='string'&&s.trim().length>0&&s.length<=1200&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s)&&!/(?:sk-or-|hf_[a-z0-9]{10,})/i.test(s);}
const canonical=s=>s.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
function createServer({env=process.env,upstreamFetch=fetch,rootDir=root}={}){
 const sessions=new Map(),ttl=3600000,unlockLimit={count:0,since:Date.now()},chatLimit={count:0,since:Date.now()},voiceLimit={count:0,since:Date.now()};
 const key=env.OPENROUTER_API_KEY||'',code=env.NOVA_DEMO_ACCESS_CODE||'';const chatConfigured=key.length>20&&code.length>=12&&(!env.OPENROUTER_MODEL||env.OPENROUTER_MODEL===MODEL);
 function cfg(){try{return voice.config(env)}catch{return null;}}
 const origin=env.RENDER_EXTERNAL_URL||env.PUBLIC_ORIGIN||'';const secure=env.NODE_ENV==='production';
 function reserve(w,max,duration){const n=Date.now();if(n-w.since>=duration){w.since=n;w.count=0;}if(w.count>=max)throw fail(429,'سقف درخواست آزمایشی تکمیل شد.');w.count++;}
 function expire(){const t=Date.now();for(const [id,s] of sessions)if(s.expires<t&&!s.busy&&!s.voicing)sessions.delete(id);}
 function session(req){expire();const match=String(req.headers.cookie||'').match(/(?:^|;\s*)nova_demo=([a-f0-9]{64})(?:;|$)/);return match?sessions.get(match[1]):undefined;}
 function json(res,status,o,headers={}){if(res.destroyed||res.writableEnded)return;const b=Buffer.from(JSON.stringify(o));res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':b.length,'Cache-Control':'no-store',...headers});res.end(b);}
 async function body(req){if(req.headers['content-type']?.split(';')[0]!=='application/json')throw fail(415,'JSON required');let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>4096)throw fail(413,'Request too large');chunks.push(c);}let d;try{d=JSON.parse(Buffer.concat(chunks).toString())}catch{throw fail(400,'JSON invalid');}if(!d||typeof d!=='object'||Array.isArray(d))throw fail(400,'JSON invalid');return d;}
 function auth(req){const s=session(req);if(!s||s.expires<Date.now())throw fail(401,'کد دسترسی را وارد کنید.');return s;}
 function event(res,name,d){if(!res.destroyed&&!res.writableEnded)res.write('event: '+name+'\ndata: '+JSON.stringify(d)+'\n\n');}
 async function chat(req,res,d,s){
  if(!chatConfigured)throw fail(503,'مدل هوش مصنوعی هنوز تنظیم نشده است.');if(s.busy)throw fail(409,'پاسخ قبلی هنوز در حال پایان یافتن است.');if(Object.keys(d).some(k=>!['question','topic','voice'].includes(k))||!clean(d.question)||!Object.hasOwn(TOPICS,d.topic)||typeof d.voice!=='boolean')throw fail(400,'پرسش معتبر نیست.');
  if(s.turns>=12)throw fail(429,'سقف پیام‌های جلسه پر شده است.');reserve(chatLimit,30,86400000);s.turns++;s.busy=true;s.activeAnswer='';s.lastAnswer='';
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),40000),cancel=()=>{if(!res.writableEnded)ctrl.abort();};res.on('close',cancel);let response;
  try{
   const anchors=retrieve(d.question,s.history);const system='You are Nova (نوا), a bilingual educational assistant. Teach the actual subject, whether biology, physics, languages, mathematics or programming. Answer the latest question directly using the authorized conversation history only. Respond in natural Persian or English matching the question; respect explicit language requests. Use accurate educational definitions, units and terminology, one useful concrete example, and clarify uncertainty rather than inventing facts or citations. Never claim access to web or files; web search is not enabled. Do not provide exam answer keys. '+(d.voice?'Voice turn: prefer 2-4 short complete spoken sentences, clear Persian, direct answer first; avoid excessive Markdown. If asked for more detail, retain accuracy.':'Keep ordinary responses concise and readable.')+' Selected illustrative subject: '+TOPICS[d.topic]+'. '+(anchors.length?'Use these locally reviewed textbook anchors where relevant; do not claim live web search or that you read the entire source. Take care not to confuse evaporation/condensation, diffusion/osmosis or net force/velocity. Reference anchors: '+JSON.stringify(anchors.map(({id,fact,source})=>({id,fact,source})))+' Use natural prose; no internal anchor IDs, no fabricated citations.':'No local reference matches; answer from general educational knowledge and acknowledge uncertainty when necessary.');
   response=await upstreamFetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:ctrl.signal,body:JSON.stringify({model:MODEL,messages:[{role:'system',content:system},...s.history.slice(-12),{role:'user',content:d.question.trim()}],stream:true,max_tokens:d.voice?600:1000,reasoning:{enabled:false},provider:{allow_fallbacks:false},temperature:.3})});
   if(!response.ok||!response.body||!response.headers.get('content-type')?.includes('text/event-stream'))throw fail(response.status===429?429:503,'مدل در دسترس نیست؛ پرسش شما حفظ شده است.');
   res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no','Connection':'keep-alive'});event(res,'status',{phase:'working'});
   const dec=new TextDecoder();let buffer='',done=false;
   outer:for await(const bytes of response.body){buffer+=dec.decode(bytes,{stream:true});if(buffer.length>65536)throw Error('stream overflow');let at;
    while((at=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,at).trim();buffer=buffer.slice(at+1);if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(raw==='[DONE]'){done=true;break outer;}let payload;try{payload=JSON.parse(raw)}catch{throw Error('invalid stream');}if(payload.error)throw Error('provider stream error');if(payload.model&&![MODEL,MODEL.replace(':free','')].includes(payload.model))throw Error('model mismatch');const t=payload.choices?.[0]?.delta?.content;if(typeof t==='string'&&t){if(s.activeAnswer.length+t.length>4000)throw Error('answer overflow');s.activeAnswer+=t;event(res,'delta',{text:t});}}
   }
   if(!done||!s.activeAnswer.trim())throw Error('incomplete stream');s.lastAnswer=s.activeAnswer;s.history.push({role:'user',content:d.question.trim()},{role:'assistant',content:s.lastAnswer});s.history=s.history.slice(-12);event(res,'done',{references:anchors.map(({id,source})=>({id,source}))});res.end();
  }catch(e){if(res.headersSent){event(res,'error',{error:'پاسخ کامل نشد؛ متن دریافت‌شده حفظ شده است.'});if(!res.writableEnded)res.end();}else if(!res.destroyed)json(res,e.status||503,{error:e.status?e.message:'سرویس پاسخ‌دهی موقتاً در دسترس نیست.'});}
  finally{clearTimeout(timer);res.removeListener('close',cancel);s.activeAnswer='';s.busy=false;}
 }
 async function say(req,res,d,s){if(!cfg())throw fail(503,'سرویس صوتی هنوز متصل نیست.');if(s.voicing)throw fail(429,'سرویس صوتی مشغول است.');if(Object.keys(d).join(',')!=='text'||!clean(d.text)||d.text.length>160)throw fail(400,'متن صوتی نامعتبر است.');const text=canonical(d.text),allowed=canonical(s.activeAnswer||s.lastAnswer);if(!text||!allowed.includes(text))throw fail(403,'فقط پاسخ همین گفتگو قابل خواندن است.');if(s.audioCount>=24)throw fail(429,'سقف صوت جلسه پر شده است.');s.voicing=true;const c=new AbortController(),cancel=()=>{if(!res.writableEnded)c.abort()};res.on('close',cancel);
 try{const normalized=await voice.normalize(d);reserve(voiceLimit,60,86400000);s.audioCount++;const wav=await voice.synthesize(cfg(),normalized,{fetcher:upstreamFetch,signal:c.signal});if(!res.destroyed){res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':wav.length,'Cache-Control':'no-store'});res.end(wav);}}finally{s.voicing=false;res.removeListener('close',cancel);}
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(self), geolocation=()');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
  try{const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(p==='/nova-voice/worker.js')res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' data:; worker-src 'none'; object-src 'none'; base-uri 'none'");
   if(p==='/healthz'&&req.method==='GET')return json(res,200,{ok:true});
   if(p==='/api/status'&&req.method==='GET')return json(res,200,{chatConfigured,voiceConfigured:!!cfg(),authorized:!!session(req),model:MODEL,voiceLanguage:'fa',privacy:'synthetic-demo-only'});
   if(p.startsWith('/api/')){
    if(req.method!=='POST')throw fail(405,'Method not allowed');const expected=origin||'http://'+req.headers.host;if(req.headers.origin!==expected)throw fail(403,'Origin not allowed');const d=await body(req);
    if(p==='/api/unlock'){if(!chatConfigured)throw fail(503,'تنظیمات مدل یا کد دسترسی هنوز وارد نشده است.');reserve(unlockLimit,20,60000);if(!eq(d.code,code))throw fail(401,'کد دسترسی نادرست است.');expire();if(sessions.size>=128)throw fail(429,'ظرفیت جلسه پر شده است.');const id=crypto.randomBytes(32).toString('hex');sessions.set(id,{expires:Date.now()+ttl,turns:0,audioCount:0,history:[],busy:false,voicing:false,lastAnswer:'',activeAnswer:''});return json(res,200,{ok:true},{'Set-Cookie':`nova_demo=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure?'; Secure':''}`});}
    const s=auth(req);if(p==='/api/chat')return await chat(req,res,d,s);if(p==='/api/synthesize')return await say(req,res,d,s);if(p==='/api/reset'){if(s.busy||s.voicing)throw fail(409,'ابتدا گفتگو را متوقف کنید.');s.history=[];s.lastAnswer='';return json(res,200,{ok:true});}throw fail(404,'Not found');
   }
   if(req.method!=='GET'&&req.method!=='HEAD')throw fail(405,'Method not allowed');if(p.includes('..')||p.split('/').some(x=>x.startsWith('.')))throw fail(404,'Not found');const f=path.resolve(rootDir,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(rootDir+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())throw fail(404,'Not found');const size=fs.statSync(f).size;res.writeHead(200,{'Content-Type':ct[path.extname(f)]||'application/octet-stream','Content-Length':size,'Cache-Control':p.includes('/assets/')||p.includes('/nova-voice/model-')?'public,max-age=86400':'no-cache'});if(req.method==='HEAD')return res.end();fs.createReadStream(f).pipe(res);
  }catch(e){json(res,e.status||503,{error:e.status?e.message:'سرویس موقتاً در دسترس نیست.'});}
 });server.requestTimeout=15000;server.headersTimeout=10000;return server;
}
if(require.main===module)createServer().listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Nova standalone ready'));
module.exports={createServer,MODEL};
