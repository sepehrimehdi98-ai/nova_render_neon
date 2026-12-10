const assert=require('node:assert/strict');
const {test}=require('node:test');
const {once}=require('node:events');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const http=require('node:http');
const {startPortal}=require('./portal-server.cjs');

const wait=async server=>{await once(server,'listening');return 'http://127.0.0.1:'+server.address().port;};
const close=server=>new Promise(resolve=>server.close(resolve));

test('role routes return 404 only for unknown document locations',async()=>{
 const root=await mkdtemp(join(tmpdir(),'nova-portal-error-'));
 await writeFile(join(root,'index.html'),'<html>loaded by the 404 view</html>');
 const samples={
  student:[['/',200],['/login/',200],['/lessons/view?id=sample',200],['/progress?reportPreview=1',200],['/exams?exam=sample',200],['/lessons/no-such-page',404]],
  teacher:[['/?page=exams&course=sample',200],['/?page=lessons&newLesson=1',200],['/?page=progress',200],['/?page=unknown',404]],
  admin:[['/?page=create-course&draft=sample',200],['/?page=records',200],['/?page=health',200],['/?page=no-such-page',404]]
 };
 try {
  for(const [role,cases] of Object.entries(samples)){
   const portal=startPortal({role,root,port:0});const url=await wait(portal);
   try {
    for(const [path,status] of cases){
     const result=await fetch(url+path);assert.equal(result.status,status,role+' '+path);
     assert.match(await result.text(),/loaded by the 404 view/);
     if(status===404)assert.equal(result.headers.get('cache-control'),'no-store');
    }
    const asset=await fetch(url+'/missing.js');assert.equal(asset.status,404);
    assert.doesNotMatch(await asset.text(),/<html>/);
   }finally{await close(portal);}
  }
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the gateway returns an actual 504 only for a timed-out entry request; 503/403 pass through',async()=>{
 const upstream=http.createServer((req,res)=>{
  req.resume();
  if(req.url.endsWith('/me')||req.url.endsWith('/login'))return;
  const status=req.url.endsWith('/unavailable')?503:403;
  res.writeHead(status,{'Content-Type':'application/json'});res.end('{}');
 });
 upstream.listen(0,'127.0.0.1');
 const service=await wait(upstream);
 const portal=startPortal({role:'student',port:0,upstream:service,authTimeoutMs:120});
 const url=await wait(portal);
 try {
  for(const [path,opts] of [['me',undefined],['login',{method:'POST',body:'{}'}]]){
   const response=await fetch(url+'/api/platform/'+path,opts);
   assert.equal(response.status,504);assert.equal(response.headers.get('cache-control'),'no-store');
   assert.match((await response.json()).error,/به‌موقع/);
  }
  for(const [path,status] of [['unavailable',503],['forbidden',403]])assert.equal((await fetch(url+'/api/platform/'+path)).status,status);
 } finally {await close(portal);await close(upstream);}
});
