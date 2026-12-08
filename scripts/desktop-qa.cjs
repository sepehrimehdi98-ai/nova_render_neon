'use strict';
// Authenticated desktop layout smoke test. All records live only in SQLite memory.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(path.join(process.env.NOVA_BROWSER_TOOLS||'/tmp/nova-league-browser/node_modules','playwright-core'));
const {openStore}=require('../backend/lib/platform/store');
const {start}=require('../backend/product-server');
const {startPortal}=require('./portal-server.cjs');
const {sampleCourses}=require('../backend/test/fixtures/course-league-data');

const pages={
 admin:['/','/?page=students','/?page=courses','/?page=create-course','/?page=tickets','/?page=recovery','/?page=progress','/?page=media','/?page=records','/?page=events','/?page=health','/?page=settings'],
 teacher:['/','/?page=lessons','/?page=exams','/?page=events','/?page=progress','/?page=tickets','/?page=planner','/?page=assistant'],
 student:['/','/lessons','/exams','/progress','/planner','/assistant','/profile']
};
const sizes=[[1024,768],[1280,720],[1440,900],[1920,1080]];
const layouts=[],errors=[],serverErrors=[];
(async()=>{
 const store=await openStore({filename:':memory:',url:''});
 const app=await start({port:0,demo:true,store});
 const servers=[],portals={},prior=process.env.APP_ORIGINS;
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.NOVA_CHROMIUM_PATH||'/tmp/nova-league-chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const role of Object.keys(pages)){
   const server=startPortal({role,root:path.resolve(__dirname,'../portals',role,'dist'),port:0,upstream:'http://127.0.0.1:'+app.server.address().port});
   servers.push(server);
   if(!server.listening)await new Promise(r=>server.once('listening',r));
   const url='http://127.0.0.1:'+server.address().port;
   process.env.APP_ORIGINS=[process.env.APP_ORIGINS,url].filter(Boolean).join(',');
   const context=await browser.newContext();
   const request=async(route,data,status=200)=>{
    const response=await context.request.fetch(url+'/api/platform/portal/'+role+route,{method:data===undefined?'GET':'POST',data,headers:{Origin:url}});
    assert.equal(response.status(),status,role+' '+route);
    return response.json();
   };
   await request('/login',{demoRole:role});
   portals[role]={url,context,request};
  }
  const fixture=await sampleCourses((role,...args)=>portals[role].request(...args),store);
  const accounts=await Promise.all(Object.entries(portals).map(async([role,p])=>[role,(await p.request('/me')).user.id]));
  await store.tx(async q=>{
   for(const [role,id] of accounts)await q.run('UPDATE nova_users SET name=? WHERE id=?',['نام و نام‌خانوادگی بلند برای آزمودن سربرگ نووا روی نمایشگر لپ‌تاپ',id]);
   await q.run('UPDATE nova_courses SET title=? WHERE id=?',['برنامه‌نویسی پایتون مقدماتی و پروژه‌های عملی نیم‌سال اول برای یادگیری گام‌به‌گام',fixture.python]);
  });
  const lesson=await store.tx(q=>q.one("SELECT id FROM nova_lessons WHERE course_id=? AND status='published' LIMIT 1",[fixture.python]));
  pages.student.push('/lessons/view?id='+lesson.id);
  pages.teacher.push('/?page=progress&progressStudent='+fixture.student.id,'/?page=lessons&newLesson=1');
  await Promise.all(Object.entries(pages).map(async([role,routes])=>{
   const {context,url}=portals[role],page=await context.newPage();
   page.on('pageerror',e=>errors.push({role,url:page.url(),message:e.message}));
   page.on('response',r=>{if(r.url().startsWith(url+'/api/')&&r.status()>=500)serverErrors.push({role,route:new URL(r.url()).pathname,status:r.status()})});
   for(const route of routes){
    const target=new URL(route,url);target.searchParams.set('course',fixture.python);
    await page.setViewportSize({width:1440,height:900});
    await page.goto(String(target),{waitUntil:'domcontentloaded'});await page.locator('.platform-shell').waitFor({timeout:8000});
    await page.waitForLoadState('networkidle',{timeout:1600}).catch(()=>{});
    await page.evaluate(()=>document.fonts.ready);
    for(const [width,height] of sizes){
     await page.setViewportSize({width,height});
     const m=await page.evaluate(()=>{
      const ui=document.documentElement;
      const outside=[...document.querySelectorAll('button,a,input,select,textarea')].flatMap(e=>{
       const b=e.getBoundingClientRect();
       if(!b.width||!b.height||getComputedStyle(e).visibility==='hidden'||(b.left>=-2&&b.right<=innerWidth+2))return [];
       for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)&&p.getBoundingClientRect().width>0)return [];
       return [(e.getAttribute('aria-label')||e.textContent||e.tagName).trim().slice(0,40)];
      }).slice(0,8);
      const header=document.querySelector('.platform-header>nav');
      const report=document.querySelector('.teacher-student-page .progress-results-table');
      return {overflow:ui.scrollWidth-innerWidth,outside,headerClipped:!!header&&(header.clientWidth>0&&header.scrollWidth>header.clientWidth+2),reportOverflow:report?Math.max(0,Math.round(report.getBoundingClientRect().width-report.parentElement.clientWidth)):0};
     });
     layouts.push({role,route:route.replace(/id=[^&]+|progressStudent=[^&]+/,'fixture'),width,height,...m});
    }
   }
   await page.close();
  }));
  const failures=layouts.filter(x=>x.overflow>2||x.outside.length||x.headerClipped||x.reportOverflow>2);
  console.log(JSON.stringify({scans:layouts.length,roles:Object.fromEntries(Object.entries(pages).map(([role,routes])=>[role,routes.length])),sizes,failures,errors,serverErrors},null,2));
  assert.deepEqual(errors,[],'no uncaught browser errors');
  assert.deepEqual(serverErrors,[],'no API 5xx responses while opening screens');
  assert.deepEqual(failures,[],'desktop controls and document fit viewport');
 }finally{
  if(browser)await browser.close();
  for(const server of servers)await new Promise(r=>server.close(r));
  await new Promise(r=>app.server.close(r));await store.close();
  if(prior===undefined)delete process.env.APP_ORIGINS;else process.env.APP_ORIGINS=prior;
 }
})().catch(err=>{console.error(err);process.exitCode=1});
