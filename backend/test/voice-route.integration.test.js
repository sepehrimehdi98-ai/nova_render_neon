'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {start}=require('../product-server'),{openStore}=require('../lib/platform/store');
function wav(){const b=Buffer.alloc(4844);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4800,40);return b;}
test('real Nova authenticated HTTP route with disposable SQLite and simulated GPU',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port;
 const keys=['NOVA_VOICE_ENABLED','NOVA_VOICE_PROVIDER','NOVA_VOICE_ORIGIN','NOVA_VOICE_SHARED_SECRET'],saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 let calls=0;const actual=global.fetch,cookie={};global.fetch=async(url,opt)=>{
  if(String(url)==='https://voice.example.com/synthesize'){calls++;assert.deepEqual(JSON.parse(opt.body),{text:'سلام نووا.'});assert.equal(opt.headers.authorization,'Bearer '+'x'.repeat(48));assert.equal(opt.redirect,'error');assert.ok(!opt.headers.cookie);return new Response(wav(),{headers:{'Content-Type':'audio/wav'}});}
  return actual(url,opt);
 };
 async function request(role,path,data,expected,extra={}){const r=await actual(base+'/api/platform/portal/'+role+path,{method:data===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003','content-type':'application/json',cookie:cookie[role]||'',...extra},body:data===undefined?undefined:JSON.stringify(data)});assert.equal(r.status,expected,await r.clone().text());if(path==='/login')cookie[role]=r.headers.get('set-cookie').split(';')[0];return r;}
 try{
  process.env.NOVA_VOICE_ENABLED='true';process.env.NOVA_VOICE_PROVIDER='portable';process.env.NOVA_VOICE_ORIGIN='https://voice.example.com';process.env.NOVA_VOICE_SHARED_SECRET='x'.repeat(48);
  await request('student','/voice/synthesize',{text:'سلام نووا.'},401);assert.equal(calls,0);
  for(const role of ['student','teacher','admin'])await request(role,'/login',{demoRole:role},200);
  const status=await (await request('student','/voice/status',undefined,200)).json();assert.deepEqual(status,{configured:true,mode:'conversation-candidate',workerReadiness:'not_checked'});assert.equal(calls,0);
  await request('admin','/voice/synthesize',{text:'سلام نووا.'},403);await request('student','/voice/synthesize',{text:'سلام نووا.'},403,{origin:'https://evil.example'});await request('student','/voice/synthesize',{text:'سلام نووا.',url:'https://evil.example'},400);assert.equal(calls,0);
  const resp=await request('student','/voice/synthesize',{text:'سلام نووا.'},200);assert.equal(resp.headers.get('content-type'),'audio/wav');assert.equal(resp.headers.get('cache-control'),'no-store');assert.equal(Buffer.from(await resp.arrayBuffer()).toString('ascii',0,4),'RIFF');
  for(let i=0;i<7;i++)await request('student','/voice/synthesize',{text:'سلام نووا.'},200);await request('student','/voice/synthesize',{text:'سلام نووا.'},429);await request('teacher','/voice/synthesize',{text:'سلام نووا.'},200);assert.equal(calls,9);
  process.env.NOVA_VOICE_ENABLED='false';assert.equal((await (await request('teacher','/voice/status',undefined,200)).json()).configured,false);await request('teacher','/voice/synthesize',{text:'سلام نووا.'},503);assert.equal(calls,9);
 }finally{global.fetch=actual;for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}await app.close();}
});
