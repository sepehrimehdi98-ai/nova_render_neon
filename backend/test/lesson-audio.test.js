'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {openStore}=require('../lib/platform/store');
const {start}=require('../product-server');
function sampleWav(){
 const b=Buffer.alloc(1644);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b;
}
test('lesson audio requires a course-scoped upload, teacher publication and current student access',async()=>{
 const store=await openStore({filename:':memory:',url:''}),app=await start({port:0,demo:true,store}),base='http://127.0.0.1:'+app.server.address().port,cookies={};
 try{
  async function req(role,path,body,status=200,headers={}){
   const r=await fetch(base+'/api/platform'+path,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:3003','content-type':'application/json',cookie:cookies[role]||'',...headers},body:body===undefined?undefined:JSON.stringify(body)});
   const mime=r.headers.get('content-type'),cookie=r.headers.get('set-cookie');if(cookie)cookies[role]=cookie.split(';')[0];
   const content=mime?.startsWith('application/json')?await r.json():Buffer.from(await r.arrayBuffer());
   assert.equal(r.status,status,`${role} ${path}: ${JSON.stringify(content).slice(0,350)}`);return {r,content};
  }
  for(const role of ['admin','teacher','student'])await req(role,'/login',{demoRole:role});
  const users=(await req('admin','/users')).content.users;
  async function course(title){const cid=(await req('admin','/courses',{title},201)).content.id;for(const role of ['teacher','student'])await req('admin','/courses/'+cid+'/members',{userId:users.find(u=>u.role===role).id,active:true});return cid}
  const cid=await course('Audio course'),other=await course('Other course'),bytes=sampleWav();
  const upload={courseId:cid,title:'Spoken explanation',mime:'audio/wav',content:bytes.toString('base64')};
  await req('student','/media',upload,403);
  await req('teacher','/media',{...upload,content:Buffer.from('not audio').toString('base64')},400);
  const clip=(await req('teacher','/media',upload,201)).content;
  const wrong=(await req('admin','/media',{...upload,courseId:other},201)).content;
  const review='/media/'+clip.id+'/review',note='/media/'+clip.id+'/audio-note';
  assert.equal((await req('admin','/media')).content.media.find(m=>m.id===clip.id).status,'ready');
  assert.deepEqual((await req('admin','/files/'+clip.id)).content,bytes);
  await req('teacher',review,{approved:true},403);
  await req('admin',review,{approved:false,reason:'Cannot veto audio'},400);
  await req('teacher',note,{note:'Not a supervisor'},403);
  const doc={title:'Listen',completion:{video:false,practice:false,quiz:false},blocks:[{id:'audio01',kind:'audio',title:'Explanation',body:'Transcript',sourceUrl:clip.url}],exercise:{prompt:'Try it'},quiz:[{prompt:'One?',options:['Yes','No'],correct:0}]};
  await req('teacher','/courses/'+cid+'/lessons',{...doc,blocks:[{...doc.blocks[0],sourceUrl:'https://example.com/audio.wav'}]},400);
  const lid=(await req('teacher','/courses/'+cid+'/lessons',doc,201)).content.id;
  const publish='/lessons/'+lid+'/publish',studentUrl='/files/'+clip.id+'?lessonId='+lid;
  await req('teacher','/lessons/'+lid,{...doc,draftRev:1,blocks:[{...doc.blocks[0],sourceUrl:wrong.url}]});
  await req('teacher',publish,{draftRev:2},400);
  await req('teacher','/lessons/'+lid,{...doc,draftRev:2});
  const starter=(await req('teacher','/courses/'+cid+'/lessons',{...doc,blocks:[{id:'text',kind:'text',title:'Starter',body:'Read this'}]},201)).content.id;
  await req('teacher','/lessons/'+starter+'/publish',{draftRev:1});
  await req('admin','/courses/'+cid+'/status',{status:'published'});
  await req('student',studentUrl,undefined,404);
  await req('student','/files/'+clip.id+'?lessonId='+starter,undefined,403);
  await req('teacher',publish,{draftRev:3});
  await req('student','/files/'+clip.id,undefined,403);
  const result=await req('student',studentUrl,undefined,206,{range:'bytes=0-43'});
  assert.equal(result.r.headers.get('content-type'),'audio/wav');assert.equal(result.r.headers.get('content-range'),`bytes 0-43/${bytes.length}`);
  assert.deepEqual(result.content,bytes.subarray(0,44));
  assert.equal((await req('student','/lessons/'+lid)).content.content.blocks[0].kind,'audio');
  assert.equal((await req('admin','/media')).content.media.find(m=>m.id===clip.id).publication.title,doc.title);
  await req('admin',note,{note:'Speak more clearly'});
  assert.equal((await req('teacher','/media')).content.media.find(m=>m.id===clip.id).reason,'Speak more clearly');
  await req('student',studentUrl);
  await req('teacher','/lessons/'+lid+'/unpublish',{});
  await req('student',studentUrl,undefined,404);
  assert.equal((await req('admin','/media')).content.media.find(m=>m.id===clip.id).publication,null);
 }finally{await app.close()}
});
