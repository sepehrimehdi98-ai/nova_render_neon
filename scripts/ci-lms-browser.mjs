import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {watchPage} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {openStore}=require('../backend/lib/platform/store'),{start}=require('../backend/product-server'),{startPortal}=require('./portal-server.cjs');
const diagnostics=[],results=[],portals=[];let app,browser,page,contextLabel='startup';
await mkdir('ci-diagnostics/lms-screens',{recursive:true});
try{
 const store=await openStore({filename:':memory:',url:''});
 app=await start({port:0,demo:true,store});
 const base='http://127.0.0.1:'+app.server.address().port;
 browser=await chromium.launch({args:['--no-sandbox']});
 for(const role of ['student','teacher','admin']){
  const portal=startPortal({role,root:path.resolve('portals',role,'dist'),port:0,upstream:base});
  portals.push(portal);await new Promise(r=>portal.once('listening',r));
  const url='http://127.0.0.1:'+portal.address().port;
  process.env.APP_ORIGINS=[process.env.APP_ORIGINS,url].filter(Boolean).join(',');
  const context=await browser.newContext({viewport:{width:1440,height:960}});
  const login=await context.request.post(url+'/api/platform/portal/'+role+'/login',{data:{demoRole:role},headers:{Origin:url}});
  assert.equal(login.status(),200,role+' synthetic login');
  const me=await context.request.get(url+'/api/platform/portal/'+role+'/me');assert.equal(me.status(),200);assert.equal((await me.json()).user.role,role);
  page=await context.newPage();contextLabel=role+' dashboard';const guard=watchPage(page,contextLabel,diagnostics);
  await guard.run(()=>page.goto(url+'/'));await guard.run(()=>page.locator('.platform-'+role).waitFor({timeout:15000}));
  for(const [device,width,height] of [['desktop',1440,960],['mobile',390,844]]){
   await page.setViewportSize({width,height});await guard.run(()=>page.waitForTimeout(300));guard.assertClean();
   assert.ok(await page.locator('.platform-'+role).isVisible());
   const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(size.scroll<=size.width+1,role+' '+device+' overflow '+JSON.stringify(size));
   await page.screenshot({path:'ci-diagnostics/lms-screens/'+role+'-'+device+'.png',fullPage:true});
   results.push({role,device,width,height,overflow:false});
  }
  guard.assertClean();guard.close();await context.close();page=undefined;
 }
 assert.equal(results.length,6);await writeFile('ci-diagnostics/lms-browser.json',JSON.stringify({result:'pass',results,errors:diagnostics},null,2));
 console.log('Six role/viewport real built portal dashboard checks passed (local synthetic store).');
}catch(e){
 await writeFile('ci-diagnostics/lms-browser.json',JSON.stringify({result:'failed',context:contextLabel,error:String(e).slice(0,1000),results,errors:diagnostics},null,2));
 if(page&&!page.isClosed())await page.screenshot({path:'ci-diagnostics/lms-screens/failure.png',timeout:3000}).catch(()=>{});
 throw e;
}finally{await browser?.close();for(const p of portals)await new Promise(r=>p.close(r));await app?.close();}
