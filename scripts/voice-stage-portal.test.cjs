'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{once}=require('node:events');
const {startPortal}=require('./portal-server.cjs');
async function listen(s){if(!s.listening)await once(s,'listening');return 'http://127.0.0.1:'+s.address().port}
async function close(s){s.closeAllConnections();await new Promise(r=>s.close(r));}
test('exact POST staging timeout through both real local portals, original 30s default all else',async()=>{
 const original=http.request,records=[];const prior=process.env.NOVA_VOICE_PORTAL_STAGE;
 const upstream=http.createServer((req,res)=>{req.resume();res.writeHead(200);res.end(req.url)});upstream.listen(0,'127.0.0.1');const url=await listen(upstream);
 const servers=[];try{
 http.request=function(u,opt,...args){if(u instanceof URL&&u.origin===url)records.push({path:u.pathname,method:opt.method,timeout:opt.timeout});return original.call(this,u,opt,...args)};
 for(const role of ['student','teacher','admin']){
 process.env.NOVA_VOICE_PORTAL_STAGE='true';const s=startPortal({role,port:0,upstream:url});servers.push(s);const p=await listen(s);
 for(const [suffix,method] of [['voice/synthesize','POST'],['voice/synthesize','GET'],['voice/synthesize-extra','POST'],['health','GET']]){
 const r=await fetch(p+'/api/platform/'+suffix,{method});assert.equal(r.status,200);await r.text();
 }
 const wrong=await fetch(p+'/api/platform/portal/'+(role==='student'?'teacher':'student')+'/voice/synthesize',{method:'POST'});assert.equal(wrong.status,403);
 if(role!=='admin'){const explicit=await fetch(p+'/api/platform/portal/'+role+'/voice/synthesize',{method:'POST'});await explicit.text();}
 process.env.NOVA_VOICE_PORTAL_STAGE='false';const disabled=startPortal({role,port:0,upstream:url});servers.push(disabled);const dp=await listen(disabled);const normal=await fetch(dp+'/api/platform/voice/synthesize',{method:'POST'});await normal.text();
 }
 assert.deepEqual(records.map(x=>x.timeout),[75000,30000,30000,30000,75000,30000,75000,30000,30000,30000,75000,30000,30000,30000,30000,30000,30000]);
 }finally{http.request=original;if(prior===undefined)delete process.env.NOVA_VOICE_PORTAL_STAGE;else process.env.NOVA_VOICE_PORTAL_STAGE=prior;for(const s of servers)await close(s);await close(upstream);}
});
test('downstream disconnect after complete request destroys unfinished upstream response',async()=>{
 let began,closed;const begun=new Promise(r=>began=r),closing=new Promise(r=>closed=r);
 const up=http.createServer((req,res)=>{req.resume();req.on('end',()=>{began();res.on('close',closed);})});up.listen(0,'127.0.0.1');const url=await listen(up);
 const s=startPortal({role:'student',port:0,upstream:url});const p=await listen(s);const client=http.request(p+'/api/platform/voice/synthesize',{method:'POST'});client.on('error',()=>{});client.end('{}');
 try{await Promise.race([begun,new Promise((_,j)=>setTimeout(()=>j(Error('No upstream request')),2000))]);client.destroy();await Promise.race([closing,new Promise((_,j)=>setTimeout(()=>j(Error('Upstream not closed')),2000))]);}finally{client.destroy();await close(s);await close(up);}
});

test('microphone is self only in stage student and all teacher; worker CSP exception exact path and allowed roles',async()=>{
 const old=process.env.NODE_ENV,flag=process.env.NOVA_VOICE_PORTAL_STAGE;process.env.NODE_ENV='production';
 try{for(const role of ['student','teacher','admin'])for(const enabled of [false,true]){
 process.env.NOVA_VOICE_PORTAL_STAGE=String(enabled);
 const s=startPortal({role,port:0,upstream:'https://mock.example.test',root:process.env.NOVA_TEST_SOURCE+'/frontend/public'});
 try{
 const u=await listen(s),allow=role==='teacher'||role==='student'&&enabled;
 for(const path of ['/nova-voice/worker.js','/nova-voice/runtime.js','/other.js']){
 const r=await fetch(u+path);assert.match(r.headers.get('permissions-policy'),allow?/microphone=\(self\)/:/microphone=\(\)/);assert.equal(r.headers.get('content-security-policy').includes("'unsafe-eval'"),allow&&path==='/nova-voice/worker.js');await r.body?.cancel();
 }
 }finally{await close(s)}
 }}finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;if(flag===undefined)delete process.env.NOVA_VOICE_PORTAL_STAGE;else process.env.NOVA_VOICE_PORTAL_STAGE=flag}
});
