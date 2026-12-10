/* Starts three production-built portals against an isolated transport fixture. */
const assert=require('node:assert/strict');
const http=require('node:http');
const {once}=require('node:events');
const {join}=require('node:path');
const {startPortal}=require('./portal-server.cjs');
const pw=require(process.env.NOVA_BROWSER_TOOLS?join(process.env.NOVA_BROWSER_TOOLS,'playwright-core'):'playwright-core');
const root=join(__dirname,'..');
const profiles={student:'/profile',teacher:'/?page=lessons',admin:'/?page=health'};
const errorPage=(page,name)=>page.locator('.nova-status[data-portal-error="'+name+'"]');
const roleLabel=page=>page.locator('.platform-header');
const user=role=>({id:'local-'+role,name:'حساب آزمایشی',role,active:true,username:'local-account'});
function json(res,status,body){res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));}
async function run(){
 const upstream=http.createServer((req,res)=>{
  const match=new URL(req.url,'http://local').pathname.match(/^\/api\/platform\/portal\/(student|teacher|admin)(.*)$/);
  if(!match){json(res,404,{});return;}
  const [,role,route]=match;
  const f=fixture[role];
  if(route==='/login'){
   f.loginCalls++;req.resume();
   if(f.login===504){res.writeHead(504,{'content-type':'text/html'});res.end('<h1>Gateway timeout</h1>');return;}
   if(f.login===200){json(res,200,{user:user(role)});return;}
   if(f.login===403)json(res,403,{error:'دسترسی رد شد',code:f.originDenied?'ORIGIN_DENIED':'PORTAL_ACCESS_DENIED'});
   else json(res,f.login,{error:'امکان ورود نیست'});
   return;
  }
  if(route==='/me'){
   f.meCalls++;
   if(f.me===401){json(res,401,{error:'ابتدا وارد شوید.',code:f.generic401?'OTHER':'SESSION_REQUIRED'});return;}
   if(f.me!==200){json(res,f.me,{error:'سرویس پاسخ نمی‌دهد'});return;}
   json(res,200,{user:user(role)});return;
  }
  if(route==='/logout'){req.resume();json(res,200,{ok:true});return;}
  json(res,200,{user:user(role),courses:[],lessons:[],summary:{pendingReviews:0,draftLessons:0},users:[],notes:[],stats:{},tickets:[],media:[],audit:[],avatar:1});
 });
 const fixture=Object.fromEntries(Object.keys(profiles).map(role=>[role,{login:401,me:401,loginCalls:0,meCalls:0}]));
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const ports=[];let browser;let count=0;
 try{
  browser=await pw.chromium.launch({executablePath:process.env.NOVA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const [role,normal] of Object.entries(profiles)){
   const portal=startPortal({role,root:join(root,'portals',role,'dist'),port:0,upstream:'http://127.0.0.1:'+upstream.address().port});ports.push(portal);await once(portal,'listening');
   const url='http://127.0.0.1:'+portal.address().port;
   for(const width of [320,1440]){
    const context=await browser.newContext({viewport:{width,height:900}});
    const page=await context.newPage();page.setDefaultTimeout(7500);page.on('pageerror',error=>console.error('Portal browser error:',role,error.message));
    const f=fixture[role];Object.assign(f,{login:401,me:401,loginCalls:0,meCalls:0,originDenied:false,generic401:false});
    async function full(code){
     const view=errorPage(page,code);await view.waitFor();
     assert.equal(await view.locator('h1').evaluate(e=>e===document.activeElement),true);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
     count++;
    }
    async function form(){await page.locator('form input[type=password]').first().waitFor();assert.equal(await page.locator('.nova-status').count(),0);count++;}
    async function submit(){
     await page.locator('form input[autocomplete=username]').first().fill('local-account');
     await page.locator('form input[type=password]').first().fill('local-password');
     await page.locator('form').first().getByRole('button',{name:/ورود به/}).click();
    }
    await page.goto(url+'/login');await form();assert.equal(f.meCalls,0);
    await submit();await page.getByRole('alert').filter({hasText:'امکان ورود نیست'}).waitFor();await form();
    f.login=403;f.originDenied=true;await submit();await page.getByRole('alert').filter({hasText:'دسترسی رد شد'}).waitFor();await form();
    f.originDenied=false;await submit();await full('403');
    await page.getByRole('link',{name:'بازگشت به ورود',exact:true}).click();await form();
    f.login=504;await submit();await full('504');
    let loginBefore=f.loginCalls;
    await page.getByRole('button',{name:'تلاش دوباره',exact:true}).click();await form();assert.equal(f.loginCalls,loginBefore,'retry never resends credentials');
    f.login=429;await submit();await page.getByRole('alert').filter({hasText:'امکان ورود نیست'}).waitFor();await form();
    await page.route('**/login',route=>route.request().method()==='POST'?route.abort('internetdisconnected'):route.continue());
    await submit();await page.getByRole('alert').filter({hasText:'ارتباط با سرور برقرار نشد'}).waitFor();await form();
    await page.unroute('**/login');
    f.me=503;
    const before404=f.meCalls,missing=await page.goto(url+'/not-a-nova-page');
    assert.equal(missing.status(),404);
    await full('404');assert.equal(f.meCalls,before404,'missing route does not check auth');
    await page.goto(url+normal);await full('503');
    f.me=504;await page.getByRole('button',{name:'تلاش دوباره',exact:true}).click();await full('504');
    f.me=401;await page.getByRole('button',{name:'تلاش دوباره',exact:true}).click();await form();
    // A prior successful sign-in /me verification sets the private tab hint.
    f.login=200;f.me=200;await page.goto(url+'/login');await submit();await roleLabel(page).waitFor().catch(async e=>{console.error(role,width,page.url(),f,await page.locator('body').innerText());throw e});
    assert.equal(await page.evaluate(role=>sessionStorage.getItem('nova:had-session:'+role),role),'1');
    count++;
    if(role!=='admin'){
     const exam=role==='student'?'/exams':'/?page=exams';
     f.me=503;await page.goto(url+exam);await page.locator('.nova-entry-inline [role=alert]').waitFor();assert.equal(await page.locator('.nova-status').count(),0);count++;
     f.me=401;await page.goto(url+exam);await form();
    }
    f.me=401;f.generic401=true;await page.goto(url+normal);await form();
    f.generic401=false;await page.goto(url+normal);await full('session');
    await page.getByRole('link',{name:'ورود دوباره',exact:true}).click();await form();
    assert.equal(await page.evaluate(role=>sessionStorage.getItem('nova:had-session:'+role),role),null);
    f.login=200;f.me=200;await submit();await roleLabel(page).waitFor().catch(async e=>{console.error(role,width,page.url(),f,await page.locator('body').innerText());throw e});
    await page.getByRole('button',{name:'خروج از حساب',exact:true}).click();await form();
    f.me=401;await page.goto(url+normal);await form();
    await context.close();
   }
  }
  console.log(count+' browser checks passed across three portals and two viewport widths.');
 }finally{if(browser)await browser.close();await Promise.all(ports.map(p=>new Promise(r=>p.close(r))));await new Promise(r=>upstream.close(r));}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
